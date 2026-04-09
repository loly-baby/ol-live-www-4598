import 'dotenv/config';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Worker } from 'bullmq';
import { AssetKind, JobStatus, JobType, ProjectStatus } from '@prisma/client';
import { prisma } from './lib/prisma';
import { getRedis } from './lib/redis';
import { JOB_QUEUE, enqueueJob } from './lib/queue';
import { buildObjectKey, downloadObjectToTemp, ensureLocalTmpDir, uploadBufferToObject, uploadFileToObject } from './lib/storage';
import { analyzeTranscriptChunk, chunkTranscriptSegments, synthesizeTranscriptAnalysis, transcribeAudio } from './lib/openai';
import { extractAudio, exportClip, ffprobe, generateThumbnail, guessVideoMime, writeClipSrt } from './lib/ffmpeg';

async function updateJob(dbJobId: string, data: any) {
  return prisma.job.update({ where: { id: dbJobId }, data });
}

async function processIngest(projectId: string) {
  const project = await prisma.project.findUnique({ where: { id: projectId }, include: { assets: true } });
  if (!project) throw new Error(`Project ${projectId} not found`);
  const source = project.assets.find((item) => item.kind === AssetKind.SOURCE_VIDEO);
  if (!source) throw new Error('Source video missing');

  const localInput = await downloadObjectToTemp(source.objectKey, source.originalName || 'source.mp4');
  const media = await ffprobe(localInput);

  const thumbLocal = path.join(process.cwd(), 'storage', 'tmp', `${projectId}-thumb.jpg`);
  await generateThumbnail(localInput, thumbLocal, Math.min(3, Math.max(0, (media.durationSec || 0) / 5)));
  const thumbStat = await fs.stat(thumbLocal);
  const thumbKey = buildObjectKey(projectId, 'thumb', 'thumbnail.jpg');
  await uploadFileToObject(thumbLocal, thumbKey, 'image/jpeg');

  await prisma.$transaction([
    prisma.asset.update({
      where: { id: source.id },
      data: {
        durationSec: media.durationSec,
        width: media.width || undefined,
        height: media.height || undefined,
        metadataJson: JSON.stringify(media),
      },
    }),
    prisma.asset.create({
      data: {
        projectId,
        kind: AssetKind.THUMBNAIL,
        title: 'Project thumbnail',
        objectKey: thumbKey,
        mimeType: 'image/jpeg',
        byteSize: Number(thumbStat.size),
        width: 960,
        height: media.height || undefined,
      },
    }),
    prisma.project.update({
      where: { id: projectId },
      data: {
        durationSec: media.durationSec,
        status: ProjectStatus.READY_FOR_TRANSCRIBE,
        errorMessage: null,
      },
    }),
  ]);

  await enqueueJob(JobType.TRANSCRIBE, { projectId }, projectId);
  return { projectId, durationSec: media.durationSec };
}

async function processTranscribe(projectId: string) {
  const project = await prisma.project.findUnique({ where: { id: projectId }, include: { assets: true } });
  if (!project) throw new Error(`Project ${projectId} not found`);
  const source = project.assets.find((item) => item.kind === AssetKind.SOURCE_VIDEO);
  if (!source) throw new Error('Source video missing');

  await prisma.project.update({ where: { id: projectId }, data: { status: ProjectStatus.TRANSCRIBING, errorMessage: null } });

  const localInput = await downloadObjectToTemp(source.objectKey, source.originalName || 'source.mp4');
  const audioLocal = path.join(process.cwd(), 'storage', 'tmp', `${projectId}-audio.mp3`);
  await extractAudio(localInput, audioLocal);
  const audioStat = await fs.stat(audioLocal);
  const audioKey = buildObjectKey(projectId, 'audio', 'source-audio.mp3');
  await uploadFileToObject(audioLocal, audioKey, 'audio/mpeg');
  await prisma.asset.create({
    data: {
      projectId,
      kind: AssetKind.SOURCE_AUDIO,
      title: 'Extracted mono audio',
      objectKey: audioKey,
      mimeType: 'audio/mpeg',
      byteSize: Number(audioStat.size),
    },
  });

  const transcription = await transcribeAudio(audioLocal);
  const text = String(transcription.text || '');
  const language = transcription.language ? String(transcription.language) : null;
  const segments = Array.isArray(transcription.segments)
    ? transcription.segments.map((segment: any, idx: number) => ({
        projectId,
        idx,
        startSec: Number(segment.start ?? 0),
        endSec: Number(segment.end ?? 0),
        text: String(segment.text ?? '').trim(),
      })).filter((segment) => segment.text)
    : [];

  const transcriptKey = buildObjectKey(projectId, 'transcript', 'transcript.json');
  const transcriptBuffer = Buffer.from(JSON.stringify(transcription, null, 2), 'utf8');
  await uploadBufferToObject(transcriptBuffer, transcriptKey, 'application/json');

  const transcriptSrtLocal = path.join(process.cwd(), 'storage', 'tmp', `${projectId}-full-transcript.srt`);
  await writeClipSrt(transcriptSrtLocal, segments, 0, project.durationSec || segments[segments.length - 1]?.endSec || 0);
  const srtStat = await fs.stat(transcriptSrtLocal);
  const transcriptSrtKey = buildObjectKey(projectId, 'transcript', 'transcript.srt');
  await uploadFileToObject(transcriptSrtLocal, transcriptSrtKey, 'application/x-subrip');

  await prisma.$transaction(async (tx) => {
    await tx.transcriptSegment.deleteMany({ where: { projectId } });
    await tx.transcriptChunk.deleteMany({ where: { projectId } });
    await tx.project.update({
      where: { id: projectId },
      data: {
        transcriptText: text,
        language,
        status: ProjectStatus.ANALYZING,
      },
    });
    await tx.asset.create({
      data: {
        projectId,
        kind: AssetKind.TRANSCRIPT_JSON,
        title: 'Transcript JSON',
        objectKey: transcriptKey,
        mimeType: 'application/json',
        byteSize: transcriptBuffer.length,
      },
    });
    await tx.asset.create({
      data: {
        projectId,
        kind: AssetKind.TRANSCRIPT_SRT,
        title: 'Full transcript SRT',
        objectKey: transcriptSrtKey,
        mimeType: 'application/x-subrip',
        byteSize: Number(srtStat.size),
      },
    });
    if (segments.length) await tx.transcriptSegment.createMany({ data: segments });
  });

  await enqueueJob(JobType.ANALYZE, { projectId }, projectId);
  return { projectId, segments: segments.length };
}

async function processAnalyze(projectId: string) {
  const project = await prisma.project.findUnique({ where: { id: projectId }, include: { transcriptSegments: { orderBy: { idx: 'asc' } } } });
  if (!project) throw new Error(`Project ${projectId} not found`);
  if (!project.transcriptSegments.length) throw new Error('Cannot analyze empty transcript');

  const chunks = chunkTranscriptSegments(project.transcriptSegments);
  const chunkAnalyses: Array<any> = [];

  for (const chunk of chunks) {
    const analysis = await analyzeTranscriptChunk(project.title, chunk);
    chunkAnalyses.push({ ...chunk, ...analysis });
  }

  const finalAnalysis = await synthesizeTranscriptAnalysis(project.title, chunkAnalyses.map((chunk) => ({
    idx: chunk.idx,
    startSec: chunk.startSec,
    endSec: chunk.endSec,
    summary: chunk.summary,
    themes: chunk.themes,
    candidateMoments: chunk.candidateMoments,
  })));

  const packagingKey = buildObjectKey(projectId, 'analysis', 'analysis.json');
  const packagingBuffer = Buffer.from(JSON.stringify({ chunks: chunkAnalyses, final: finalAnalysis }, null, 2), 'utf8');
  await uploadBufferToObject(packagingBuffer, packagingKey, 'application/json');

  await prisma.$transaction(async (tx) => {
    await tx.clipSuggestion.deleteMany({ where: { projectId } });
    await tx.packagingVariant.deleteMany({ where: { projectId } });
    await tx.transcriptChunk.deleteMany({ where: { projectId } });

    await tx.project.update({
      where: { id: projectId },
      data: {
        summary: finalAnalysis.summary,
        status: ProjectStatus.READY,
        errorMessage: null,
      },
    });

    if (chunkAnalyses.length) {
      await tx.transcriptChunk.createMany({
        data: chunkAnalyses.map((chunk) => ({
          projectId,
          idx: chunk.idx,
          startSec: chunk.startSec,
          endSec: chunk.endSec,
          content: chunk.content,
          summary: chunk.summary,
          themesJson: JSON.stringify(chunk.themes || []),
        })),
      });
    }

    for (const [idx, clip] of finalAnalysis.clips.entries()) {
      const createdClip = await tx.clipSuggestion.create({
        data: {
          projectId,
          idx,
          title: clip.title,
          rationale: clip.rationale,
          hook: clip.hook,
          confidence: clip.confidence,
          startSec: clip.startSec,
          endSec: clip.endSec,
        },
      });

      if (clip.packaging?.length) {
        await tx.packagingVariant.createMany({
          data: clip.packaging.map((variant: any) => ({
            projectId,
            clipSuggestionId: createdClip.id,
            platform: variant.platform,
            aspectRatio: variant.aspectRatio,
            title: variant.title,
            description: variant.description,
            hashtagsJson: JSON.stringify(variant.hashtags || []),
          })),
        });
      }
    }

    await tx.asset.create({
      data: {
        projectId,
        kind: AssetKind.PACKAGING_JSON,
        title: 'Chunked AI analysis JSON',
        objectKey: packagingKey,
        mimeType: 'application/json',
        byteSize: packagingBuffer.length,
      },
    });
  });

  return { projectId, chunks: chunks.length, clips: finalAnalysis.clips.length };
}

async function processExportClip(projectId: string, clipSuggestionId: string) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: {
      assets: true,
      clipSuggestions: { include: { packagingVariants: true } },
      transcriptSegments: { orderBy: { idx: 'asc' } },
    },
  });
  if (!project) throw new Error(`Project ${projectId} not found`);
  const source = project.assets.find((item) => item.kind === AssetKind.SOURCE_VIDEO);
  if (!source) throw new Error('Source video missing');
  const clip = project.clipSuggestions.find((item) => item.id === clipSuggestionId);
  if (!clip) throw new Error(`Clip suggestion ${clipSuggestionId} not found`);

  const localInput = await downloadObjectToTemp(source.objectKey, source.originalName || 'source.mp4');
  const clipSrtLocal = path.join(process.cwd(), 'storage', 'tmp', `${projectId}-${clipSuggestionId}.srt`);
  await writeClipSrt(clipSrtLocal, project.transcriptSegments, clip.startSec, clip.endSec);
  const clipSrtStat = await fs.stat(clipSrtLocal);
  const clipSrtKey = buildObjectKey(projectId, 'clips', `${clipSuggestionId}.srt`);
  await uploadFileToObject(clipSrtLocal, clipSrtKey, 'application/x-subrip');

  const clipBase = clip.title.replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/-+/g, '-');
  const variants = [
    { kind: AssetKind.CLIP_ORIGINAL, label: 'original', subtitleKind: AssetKind.CLIP_ORIGINAL_SUBTITLED },
    { kind: AssetKind.CLIP_VERTICAL, label: 'vertical', subtitleKind: AssetKind.CLIP_VERTICAL_SUBTITLED },
    { kind: AssetKind.CLIP_SQUARE, label: 'square', subtitleKind: AssetKind.CLIP_SQUARE_SUBTITLED },
  ] as const;

  await prisma.asset.deleteMany({
    where: {
      projectId,
      kind: { in: [AssetKind.CLIP_SRT, AssetKind.CLIP_ORIGINAL, AssetKind.CLIP_VERTICAL, AssetKind.CLIP_SQUARE, AssetKind.CLIP_ORIGINAL_SUBTITLED, AssetKind.CLIP_VERTICAL_SUBTITLED, AssetKind.CLIP_SQUARE_SUBTITLED] },
      metadataJson: { contains: clipSuggestionId },
    },
  });

  await prisma.asset.create({
    data: {
      projectId,
      kind: AssetKind.CLIP_SRT,
      title: `${clip.title} subtitles`,
      objectKey: clipSrtKey,
      mimeType: 'application/x-subrip',
      byteSize: Number(clipSrtStat.size),
      metadataJson: JSON.stringify({ clipSuggestionId: clip.id }),
    },
  });

  for (const variant of variants) {
    const plainLocal = path.join(process.cwd(), 'storage', 'tmp', `${projectId}-${clipSuggestionId}-${variant.label}.mp4`);
    await exportClip(localInput, plainLocal, clip.startSec, clip.endSec, variant.label as any);
    const plainMedia = await ffprobe(plainLocal);
    const plainStat = await fs.stat(plainLocal);
    const plainKey = buildObjectKey(projectId, 'clips', `${clipBase}-${variant.label}.mp4`);
    await uploadFileToObject(plainLocal, plainKey, guessVideoMime(plainLocal));

    await prisma.asset.create({
      data: {
        projectId,
        kind: variant.kind,
        title: `${clip.title} (${variant.label})`,
        objectKey: plainKey,
        mimeType: guessVideoMime(plainLocal),
        byteSize: Number(plainStat.size),
        width: plainMedia.width || undefined,
        height: plainMedia.height || undefined,
        durationSec: plainMedia.durationSec,
        metadataJson: JSON.stringify({ clipSuggestionId: clip.id, variant: variant.label, subtitled: false }),
      },
    });

    const subtitledLocal = path.join(process.cwd(), 'storage', 'tmp', `${projectId}-${clipSuggestionId}-${variant.label}-sub.mp4`);
    await exportClip(localInput, subtitledLocal, clip.startSec, clip.endSec, variant.label as any, clipSrtLocal);
    const subMedia = await ffprobe(subtitledLocal);
    const subStat = await fs.stat(subtitledLocal);
    const subKey = buildObjectKey(projectId, 'clips', `${clipBase}-${variant.label}-subtitled.mp4`);
    await uploadFileToObject(subtitledLocal, subKey, guessVideoMime(subtitledLocal));

    await prisma.asset.create({
      data: {
        projectId,
        kind: variant.subtitleKind,
        title: `${clip.title} (${variant.label} + subtitles)`,
        objectKey: subKey,
        mimeType: guessVideoMime(subtitledLocal),
        byteSize: Number(subStat.size),
        width: subMedia.width || undefined,
        height: subMedia.height || undefined,
        durationSec: subMedia.durationSec,
        metadataJson: JSON.stringify({ clipSuggestionId: clip.id, variant: variant.label, subtitled: true }),
      },
    });
  }

  return { projectId, clipSuggestionId, exportedVariants: 6 };
}

async function handleDbJob(dbJobId: string) {
  const dbJob = await prisma.job.findUnique({ where: { id: dbJobId } });
  if (!dbJob) throw new Error(`Job ${dbJobId} missing in database`);
  const payload = JSON.parse(dbJob.payloadJson || '{}');

  await updateJob(dbJobId, {
    status: JobStatus.RUNNING,
    startedAt: new Date(),
    attempts: { increment: 1 },
  });

  try {
    let result: any;
    switch (dbJob.type) {
      case JobType.INGEST:
        result = await processIngest(String(payload.projectId));
        break;
      case JobType.TRANSCRIBE:
        result = await processTranscribe(String(payload.projectId));
        break;
      case JobType.ANALYZE:
        result = await processAnalyze(String(payload.projectId));
        break;
      case JobType.EXPORT_CLIP:
        result = await processExportClip(String(payload.projectId), String(payload.clipSuggestionId));
        break;
      default:
        throw new Error(`Unsupported job type ${dbJob.type}`);
    }

    await updateJob(dbJobId, {
      status: JobStatus.COMPLETED,
      completedAt: new Date(),
      resultJson: JSON.stringify(result),
      errorText: null,
    });

    return result;
  } catch (error: any) {
    const projectId = dbJob.projectId;
    await updateJob(dbJobId, {
      status: JobStatus.FAILED,
      completedAt: new Date(),
      errorText: error?.message || String(error),
    });
    if (projectId) {
      await prisma.project.update({
        where: { id: projectId },
        data: {
          status: ProjectStatus.FAILED,
          errorMessage: error?.message || String(error),
        },
      });
    }
    throw error;
  }
}

async function main() {
  await ensureLocalTmpDir();
  const worker = new Worker(JOB_QUEUE, async (job) => handleDbJob(String(job.data.dbJobId)), {
    connection: getRedis(),
    concurrency: Number(process.env.WORKER_CONCURRENCY || 2),
  });

  worker.on('ready', () => {
    console.log(`[worker] ready; concurrency=${process.env.WORKER_CONCURRENCY || 2}`);
  });

  worker.on('completed', (job) => {
    console.log(`[worker] completed ${job.name} (${job.id})`);
  });

  worker.on('failed', (job, error) => {
    console.error(`[worker] failed ${job?.name} (${job?.id})`, error);
  });

  const shutdown = async () => {
    await worker.close();
    await prisma.$disconnect();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((error) => {
  console.error('[worker] fatal', error);
  process.exit(1);
});
