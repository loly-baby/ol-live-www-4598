import fs from 'node:fs/promises';
import path from 'node:path';
import OpenAI, { toFile } from 'openai';
import { z } from 'zod';

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });

const chunkSchema = z.object({
  summary: z.string(),
  themes: z.array(z.string()).default([]),
  candidateMoments: z.array(z.object({
    title: z.string(),
    hook: z.string(),
    rationale: z.string(),
    confidence: z.number().min(0).max(1),
    startSec: z.number().nonnegative(),
    endSec: z.number().positive(),
  })).default([]),
});

const finalSchema = z.object({
  summary: z.string(),
  themes: z.array(z.string()).default([]),
  clips: z.array(z.object({
    title: z.string(),
    rationale: z.string(),
    hook: z.string(),
    confidence: z.number().min(0).max(1),
    startSec: z.number().nonnegative(),
    endSec: z.number().positive(),
    packaging: z.array(z.object({
      platform: z.string(),
      aspectRatio: z.string(),
      title: z.string(),
      description: z.string(),
      hashtags: z.array(z.string()),
    })).default([]),
  })).default([]),
});

export type ChunkAnalysis = z.infer<typeof chunkSchema>;
export type FinalAnalysis = z.infer<typeof finalSchema>;

export async function transcribeAudio(audioPath: string) {
  if (!process.env.OPENAI_API_KEY) throw new Error('OPENAI_API_KEY is missing.');
  const buffer = await fs.readFile(audioPath);
  const file = await toFile(buffer, path.basename(audioPath));
  const transcription = await openai.audio.transcriptions.create({
    file,
    model: process.env.OPENAI_ASR_MODEL || 'whisper-1',
    response_format: 'verbose_json',
    timestamp_granularities: ['segment'],
  } as any);
  return transcription as any;
}

export function chunkTranscriptSegments(
  segments: Array<{ startSec: number; endSec: number; text: string }>,
  maxChars = 9000,
  overlapSegments = 2,
) {
  const chunks: Array<{ idx: number; startSec: number; endSec: number; content: string; segments: typeof segments }> = [];
  let current: typeof segments = [];
  let currentChars = 0;
  let idx = 0;

  const pushCurrent = () => {
    if (!current.length) return;
    chunks.push({
      idx: idx++,
      startSec: current[0].startSec,
      endSec: current[current.length - 1].endSec,
      content: current.map((s) => `[${s.startSec.toFixed(1)}-${s.endSec.toFixed(1)}] ${s.text}`).join('\n'),
      segments: [...current],
    });
    current = current.slice(Math.max(0, current.length - overlapSegments));
    currentChars = current.reduce((acc, item) => acc + item.text.length + 32, 0);
  };

  for (const segment of segments) {
    const weight = segment.text.length + 32;
    if (current.length && currentChars + weight > maxChars) pushCurrent();
    current.push(segment);
    currentChars += weight;
  }
  pushCurrent();
  return chunks;
}

async function createStructuredJson(messages: Array<{ role: 'system' | 'user'; content: string }>, jsonSchema: any) {
  const completion = await openai.chat.completions.create({
    model: process.env.OPENAI_LLM_MODEL || 'gpt-4o-mini',
    temperature: 0.3,
    response_format: {
      type: 'json_schema',
      json_schema: jsonSchema,
    } as any,
    messages,
  });
  const content = completion.choices[0]?.message?.content;
  if (!content) throw new Error('LLM returned empty content.');
  return JSON.parse(content);
}

export async function analyzeTranscriptChunk(projectTitle: string, chunk: { idx: number; startSec: number; endSec: number; content: string }) {
  const schema = {
    name: 'clipops_chunk_analysis',
    strict: true,
    schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        summary: { type: 'string' },
        themes: { type: 'array', items: { type: 'string' } },
        candidateMoments: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              title: { type: 'string' },
              hook: { type: 'string' },
              rationale: { type: 'string' },
              confidence: { type: 'number' },
              startSec: { type: 'number' },
              endSec: { type: 'number' }
            },
            required: ['title', 'hook', 'rationale', 'confidence', 'startSec', 'endSec']
          }
        }
      },
      required: ['summary', 'themes', 'candidateMoments']
    }
  };

  const raw = await createStructuredJson([
    {
      role: 'system',
      content: 'You analyze transcript chunks for short-form repurposing. Prefer moments with strong opinion, practical steps, conflict, novelty, or emotional peak. Use only timestamps present in the transcript chunk.',
    },
    {
      role: 'user',
      content: [
        `Project title: ${projectTitle}`,
        `Chunk index: ${chunk.idx}`,
        `Chunk range: ${chunk.startSec.toFixed(1)} - ${chunk.endSec.toFixed(1)} seconds`,
        'Return a summary, themes, and 1-4 candidate moments for this chunk.',
        'Transcript chunk:',
        chunk.content,
      ].join('\n\n'),
    },
  ], schema);

  return chunkSchema.parse(raw);
}

export async function synthesizeTranscriptAnalysis(
  projectTitle: string,
  chunkAnalyses: Array<{ idx: number; startSec: number; endSec: number; summary: string; themes: string[]; candidateMoments: Array<any> }>,
) {
  const schema = {
    name: 'clipops_final_analysis',
    strict: true,
    schema: {
      type: 'object',
      additionalProperties: false,
      properties: {
        summary: { type: 'string' },
        themes: { type: 'array', items: { type: 'string' } },
        clips: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            properties: {
              title: { type: 'string' },
              rationale: { type: 'string' },
              hook: { type: 'string' },
              confidence: { type: 'number' },
              startSec: { type: 'number' },
              endSec: { type: 'number' },
              packaging: {
                type: 'array',
                items: {
                  type: 'object',
                  additionalProperties: false,
                  properties: {
                    platform: { type: 'string' },
                    aspectRatio: { type: 'string' },
                    title: { type: 'string' },
                    description: { type: 'string' },
                    hashtags: { type: 'array', items: { type: 'string' } },
                  },
                  required: ['platform', 'aspectRatio', 'title', 'description', 'hashtags']
                }
              }
            },
            required: ['title', 'rationale', 'hook', 'confidence', 'startSec', 'endSec', 'packaging']
          }
        }
      },
      required: ['summary', 'themes', 'clips']
    }
  };

  const chunkDigest = chunkAnalyses.map((chunk) => ({
    idx: chunk.idx,
    range: `${chunk.startSec.toFixed(1)}-${chunk.endSec.toFixed(1)}`,
    summary: chunk.summary,
    themes: chunk.themes,
    candidateMoments: chunk.candidateMoments,
  }));

  const raw = await createStructuredJson([
    {
      role: 'system',
      content: 'You are a senior short-form content strategist. Merge chunk analyses into the best global plan. Deduplicate overlapping moments. Return 3-6 clips, each between 20 and 90 seconds, with packaging for YouTube Shorts 9:16, Bilibili 16:9, and WeChat Video Channels 9:16.',
    },
    {
      role: 'user',
      content: [
        `Project title: ${projectTitle}`,
        'Chunk analyses and candidate moments:',
        JSON.stringify(chunkDigest, null, 2),
      ].join('\n\n'),
    },
  ], schema);

  return finalSchema.parse(raw);
}
