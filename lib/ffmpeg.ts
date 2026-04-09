import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import path from 'node:path';

const execFileAsync = promisify(execFile);

function binary(name: string) {
  return process.platform === 'win32' ? `${name}.exe` : name;
}

export async function ffprobe(filePath: string) {
  const { stdout } = await execFileAsync(binary('ffprobe'), [
    '-v', 'error',
    '-show_streams',
    '-show_format',
    '-of', 'json',
    filePath,
  ]);
  const data = JSON.parse(stdout) as any;
  const videoStream = (data.streams || []).find((s: any) => s.codec_type === 'video');
  return {
    durationSec: Number(data.format?.duration || videoStream?.duration || 0),
    width: Number(videoStream?.width || 0) || null,
    height: Number(videoStream?.height || 0) || null,
    format: data.format?.format_name || null,
  };
}

export async function generateThumbnail(input: string, output: string, seekSec = 3) {
  await execFileAsync(binary('ffmpeg'), ['-y', '-ss', String(seekSec), '-i', input, '-frames:v', '1', '-vf', 'scale=960:-1', output]);
}

export async function extractAudio(input: string, output: string) {
  await execFileAsync(binary('ffmpeg'), [
    '-y', '-i', input, '-vn', '-ac', '1', '-ar', '16000', '-c:a', 'mp3', output,
  ]);
}

function aspectFilter(kind: 'original' | 'vertical' | 'square') {
  if (kind === 'vertical') return 'scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2:black';
  if (kind === 'square') return 'scale=1080:1080:force_original_aspect_ratio=decrease,pad=1080:1080:(ow-iw)/2:(oh-ih)/2:black';
  return 'scale=1280:-2';
}

function escapeSubtitlePath(filePath: string) {
  return filePath
    .replace(/\\/g, '/')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'")
    .replace(/,/g, '\\,')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]');
}

export async function exportClip(
  input: string,
  output: string,
  startSec: number,
  endSec: number,
  kind: 'original' | 'vertical' | 'square',
  subtitlePath?: string,
) {
  const duration = Math.max(0.5, endSec - startSec);
  const args = ['-y', '-ss', String(startSec), '-i', input, '-t', String(duration)];

  let filter = aspectFilter(kind);
  if (subtitlePath) {
    const escaped = escapeSubtitlePath(subtitlePath);
    filter += `,subtitles='${escaped}':force_style='FontName=Arial,Fontsize=20,PrimaryColour=&Hffffff&,OutlineColour=&H000000&,BorderStyle=3,Outline=1,Shadow=0,MarginV=36'`;
  }

  args.push('-vf', filter, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '23', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', output);
  await execFileAsync(binary('ffmpeg'), args);
}

function srtTime(seconds: number) {
  const totalMs = Math.max(0, Math.round(seconds * 1000));
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const sec = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const min = totalMin % 60;
  const hour = Math.floor(totalMin / 60);
  return `${String(hour).padStart(2, '0')}:${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
}

export async function writeClipSrt(
  output: string,
  segments: Array<{ startSec: number; endSec: number; text: string }>,
  clipStartSec: number,
  clipEndSec: number,
) {
  const rows: string[] = [];
  let idx = 1;
  for (const segment of segments) {
    if (segment.endSec <= clipStartSec || segment.startSec >= clipEndSec) continue;
    const start = Math.max(0, segment.startSec - clipStartSec);
    const end = Math.min(clipEndSec - clipStartSec, segment.endSec - clipStartSec);
    const text = segment.text.trim();
    if (!text) continue;
    rows.push(String(idx++));
    rows.push(`${srtTime(start)} --> ${srtTime(Math.max(start + 0.2, end))}`);
    rows.push(text);
    rows.push('');
  }
  await fs.writeFile(output, rows.join('\n'), 'utf8');
}

export function guessVideoMime(filePath: string) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.mp4') return 'video/mp4';
  if (ext === '.mov') return 'video/quicktime';
  if (ext === '.mkv') return 'video/x-matroska';
  if (ext === '.webm') return 'video/webm';
  if (ext === '.json') return 'application/json';
  if (ext === '.srt') return 'application/x-subrip';
  return 'application/octet-stream';
}
