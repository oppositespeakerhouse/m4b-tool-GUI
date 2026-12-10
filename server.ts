import { ZipArchive } from 'archiver';
import { spawn } from 'child_process';
import crypto from 'crypto';
import express, { Request, Response } from 'express';
import fs from 'fs';
import http from 'http';
import multer from 'multer';
import os from 'os';
import path from 'path';
import type {
  AudioTrack,
  ChapterItem,
  ChaptersOptions,
  JobRecord,
  MergeOptions,
  MetadataFields,
  QualityCheckItem,
  QualityCheckReport,
  ServerCapabilities,
  SplitOptions,
} from './src/types/m4b.ts';

const DEFAULT_PORT = process.env.PORT !== undefined ? Number(process.env.PORT) : 3000;
const DEFAULT_HOST = process.env.HOST || '0.0.0.0';
const FFMPEG_BIN = process.env.FFMPEG_PATH || 'ffmpeg';
const FFPROBE_BIN = process.env.FFPROBE_PATH || 'ffprobe';
const WORKSPACE_ROOT = path.resolve(os.tmpdir(), 'm4b-tool-studio');
const DEMO_COVER_SOURCE =
  process.env.DEMO_COVER_PATH ||
  path.resolve(process.cwd(), 'src/assets/images/demo_audiobook_cover_1796691764326.jpg');

fs.mkdirSync(WORKSPACE_ROOT, { recursive: true });

const ID_REGEX = /^[a-zA-Z0-9_-]{4,64}$/;
const ALLOWED_AUDIO_EXTS = new Set([
  '.mp3',
  '.m4a',
  '.m4b',
  '.aac',
  '.flac',
  '.ogg',
  '.opus',
  '.wav',
]);
const ALLOWED_IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp']);

const ALLOWED_MERGE_CODECS = new Set(['aac', 'libfdk_aac', 'copy']);
const ALLOWED_SPLIT_CODECS = new Set(['copy', 'aac', 'libmp3lame', 'flac']);
const ALLOWED_BITRATES = new Set(['32k', '48k', '64k', '96k', '128k', '192k', '256k']);
const ALLOWED_SAMPLE_RATES = new Set(['', '22050', '44100', '48000']);
const ALLOWED_CHANNELS = new Set(['', '1', '2']);
const ALLOWED_PROFILES = new Set(['', 'aac_lc', 'aac_he', 'aac_he_v2']);

function assertValidId(id: string): string {
  if (!ID_REGEX.test(id)) {
    throw new Error('Invalid identifier');
  }
  return id;
}

function resolveSafePath(base: string, ...segments: string[]): string {
  const resolvedBase = path.resolve(base);
  const resolved = path.resolve(resolvedBase, ...segments);
  if (resolved !== resolvedBase && !resolved.startsWith(resolvedBase + path.sep)) {
    throw new Error('Path traversal blocked');
  }
  return resolved;
}

function sanitizeBaseFilename(name: string, fallback = 'file'): string {
  const base = path.basename(name).replace(/[\x00-\x1f<>:"/\\|?*]+/g, '_').trim();
  if (!base || base === '.' || base === '..') return fallback;
  return base.slice(0, 140);
}

const BLOCKED_SYSTEM_PREFIXES = [
  '/etc',
  '/bin',
  '/sbin',
  '/usr',
  '/boot',
  '/sys',
  '/proc',
  '/dev',
  '/lib',
  '/lib64',
];

function validateMasterOutputDir(rawDir: string): string {
  const trimmed = String(rawDir || '').trim();
  if (!trimmed || trimmed.includes('\0')) {
    throw new Error('Master output folder path is empty or invalid.');
  }
  if (!path.isAbsolute(trimmed)) {
    throw new Error('Master output folder must be an absolute directory path.');
  }
  const resolved = path.resolve(trimmed);
  const parsed = path.parse(resolved);
  if (resolved === parsed.root) {
    throw new Error('Cannot use a filesystem or drive root directly as the master output folder.');
  }
  const normalizedLower = resolved.replace(/\\+/g, '/').toLowerCase();
  for (const blocked of BLOCKED_SYSTEM_PREFIXES) {
    if (normalizedLower === blocked || normalizedLower.startsWith(blocked + '/')) {
      throw new Error(`System folder "${resolved}" is not allowed as a master output folder.`);
    }
  }
  if (/^[a-z]:\/(windows|program files|program files \(x86\)|programdata)(\/|$)/i.test(normalizedLower)) {
    throw new Error(`System folder "${resolved}" is not allowed as a master output folder.`);
  }
  fs.mkdirSync(resolved, { recursive: true });
  fs.accessSync(resolved, fs.constants.W_OK);
  return resolved;
}

function resolveMasterRelativeSegments(relativePath: string, fallbackLeaf: string): string[] {
  const rawSegments = String(relativePath || '')
    .split(/[/\\]+/)
    .map((s) => s.trim())
    .filter((s) => s && s !== '.' && s !== '..' && !/^[a-zA-Z]:$/.test(s));
  const safeSegments = rawSegments.map((s) => sanitizeBaseFilename(s, 'item'));
  if (safeSegments.length === 0) {
    return [sanitizeBaseFilename(fallbackLeaf, 'audiobook.m4b')];
  }
  return safeSegments;
}

function saveFileToMasterDir(
  masterDir: string,
  relativeOutputFile: string,
  sourcePath: string,
  fallbackLeaf: string
): string {
  const validatedMaster = validateMasterOutputDir(masterDir);
  const safeSegments = resolveMasterRelativeSegments(relativeOutputFile, fallbackLeaf);
  const targetPath = resolveSafePath(validatedMaster, ...safeSegments);
  fs.mkdirSync(path.dirname(targetPath), { recursive: true });
  fs.copyFileSync(sourcePath, targetPath);
  return targetPath;
}

function saveSplitFilesToMasterDir(
  masterDir: string,
  subfolderSegments: string[],
  produced: { name: string; path: string }[]
): string {
  const validatedMaster = validateMasterOutputDir(masterDir);
  const safeFolderSegs = subfolderSegments
    .map((s) => sanitizeBaseFilename(s, 'Audiobook'))
    .filter(Boolean);
  const targetDir =
    safeFolderSegs.length > 0
      ? resolveSafePath(validatedMaster, ...safeFolderSegs)
      : validatedMaster;
  fs.mkdirSync(targetDir, { recursive: true });
  for (const item of produced) {
    const dest = resolveSafePath(targetDir, sanitizeBaseFilename(item.name, 'chapter.m4a'));
    fs.copyFileSync(item.path, dest);
  }
  return targetDir;
}

function getWorkspaceDirs(workspaceId: string) {
  const safeId = assertValidId(workspaceId);
  const root = resolveSafePath(WORKSPACE_ROOT, safeId);
  const tracksDir = resolveSafePath(root, 'tracks');
  const coverDir = resolveSafePath(root, 'cover');
  const jobsDir = resolveSafePath(root, 'jobs');
  fs.mkdirSync(tracksDir, { recursive: true });
  fs.mkdirSync(coverDir, { recursive: true });
  fs.mkdirSync(jobsDir, { recursive: true });
  return { root, tracksDir, coverDir, jobsDir };
}

function resolveExecutable(cmd: string): string {
  if (cmd === 'ffmpeg') return FFMPEG_BIN;
  if (cmd === 'ffprobe') return FFPROBE_BIN;
  return cmd;
}

function runCommand(
  cmd: string,
  args: string[],
  onStderrLine?: (line: string) => void
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(resolveExecutable(cmd), args, { shell: false });
    let stdout = '';
    let stderr = '';
    let lineBuf = '';

    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });

    child.stderr.on('data', (chunk: Buffer) => {
      const text = chunk.toString('utf8');
      stderr += text;
      if (onStderrLine) {
        lineBuf += text;
        const parts = lineBuf.split(/[\r\n]+/);
        lineBuf = parts.pop() || '';
        for (const p of parts) {
          const trimmed = p.trim();
          if (trimmed) onStderrLine(trimmed);
        }
      }
    });

    child.on('error', (err) => reject(err));
    child.on('close', (code) => {
      if (onStderrLine && lineBuf.trim()) {
        onStderrLine(lineBuf.trim());
      }
      resolve({ code: code ?? 1, stdout, stderr });
    });
  });
}

async function probeAudioFile(
  filePath: string,
  originalName: string,
  id: string,
  coverOutDir?: string
): Promise<{ track: AudioTrack; extractedCoverFileName?: string }> {
  const stats = fs.statSync(filePath);
  const result = await runCommand('ffprobe', [
    '-v',
    'quiet',
    '-print_format',
    'json',
    '-show_format',
    '-show_streams',
    '-show_chapters',
    filePath,
  ]);

  let parsed: any = {};
  if (result.code === 0 && result.stdout) {
    try {
      parsed = JSON.parse(result.stdout);
    } catch {
      parsed = {};
    }
  }

  const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
  const audioStream = streams.find((s: any) => s.codec_type === 'audio') || streams[0];
  const picStream = streams.find(
    (s: any) =>
      s.disposition?.attached_pic === 1 ||
      (s.codec_type === 'video' && ['mjpeg', 'png', 'bmp', 'webp'].includes(String(s.codec_name || '').toLowerCase()))
  );
  const format = parsed.format || {};

  // Case-insensitive tag lookup across stream + format tags (handles ID3, Vorbis, and MP4 atoms)
  const tagMap = new Map<string, string>();
  for (const sourceTags of [audioStream?.tags, format.tags]) {
    if (sourceTags && typeof sourceTags === 'object') {
      for (const [k, v] of Object.entries(sourceTags)) {
        if (v !== undefined && v !== null && String(v).trim() !== '') {
          tagMap.set(k.toLowerCase(), String(v).trim());
        }
      }
    }
  }

  const pickTag = (...keys: string[]): string | undefined => {
    for (const k of keys) {
      const val = tagMap.get(k);
      if (val) return val;
    }
    return undefined;
  };

  const rawDate = pickTag('date', 'year', 'tyer', 'tdrc');
  const yearMatch = rawDate?.match(/\b(1[0-9]{3}|20[0-9]{2})\b/);
  const parsedYear = yearMatch ? yearMatch[1] : rawDate;

  const durationSec = Number(format.duration || audioStream?.duration || 0) || 0;
  const rawBitrate = Number(format.bit_rate || audioStream?.bit_rate || 0) || 0;
  const bitrateKbps = rawBitrate > 0 ? Math.round(rawBitrate / 1000) : 0;
  const sampleRate = Number(audioStream?.sample_rate || 44100) || 44100;
  const channels = Number(audioStream?.channels || 2) || 2;
  const codec = String(audioStream?.codec_name || path.extname(originalName).replace('.', '') || 'audio');

  const embeddedChapters: ChapterItem[] = Array.isArray(parsed.chapters)
    ? parsed.chapters.map((ch: any, idx: number) => ({
        id: `emb-${idx + 1}-${crypto.randomBytes(3).toString('hex')}`,
        startSec: Number(ch.start_time || 0) || 0,
        endSec: Number(ch.end_time || 0) || 0,
        title: String(ch.tags?.title || ch.tags?.TITLE || `Chapter ${idx + 1}`),
      }))
    : [];

  let extractedCoverFileName: string | undefined;
  if (picStream && coverOutDir) {
    const candidateName = `cover-extracted-${Date.now()}-${crypto.randomBytes(3).toString('hex')}.jpg`;
    const candidatePath = resolveSafePath(coverOutDir, candidateName);
    const extractRes = await runCommand('ffmpeg', [
      '-y',
      '-i',
      filePath,
      '-an',
      '-v:0',
      '-frames:v',
      '1',
      '-c:v',
      'mjpeg',
      candidatePath,
    ]);
    if (extractRes.code === 0 && fs.existsSync(candidatePath) && fs.statSync(candidatePath).size > 0) {
      extractedCoverFileName = candidateName;
    }
  }

  const cleanBaseTitle = originalName.replace(/\.[^.]+$/, '').replace(/^\d+[\s._-]+/, '');
  const tagTitle = pickTag('title');
  const chapterTitle = tagTitle || cleanBaseTitle || originalName;

  return {
    track: {
      id,
      originalName,
      storedName: path.basename(filePath),
      sizeBytes: stats.size,
      durationSec,
      codec,
      bitrateKbps,
      sampleRate,
      channels,
      chapterTitle,
      tags: {
        title: tagTitle,
        artist: pickTag('artist', 'author'),
        album: pickTag('album'),
        albumArtist: pickTag('album_artist', 'albumartist', 'album artist', 'tpe2'),
        writer: pickTag('composer', 'writer', 'narrator', 'nrt', 'tcom', 'performer'),
        genre: pickTag('genre'),
        year: parsedYear,
        series: pickTag('show', 'series', 'tvsh'),
        seriesPart: pickTag('episode_id', 'series_part', 'part'),
        comment: pickTag('comment', 'description', 'synopsis'),
      },
      embeddedChapters,
    },
    extractedCoverFileName,
  };
}

function escapeFfmetadata(val: string): string {
  return String(val || '')
    .replace(/\\/g, '\\\\')
    .replace(/=/g, '\\=')
    .replace(/;/g, '\\;')
    .replace(/#/g, '\\#')
    .replace(/\r?\n/g, '\\\n');
}

function resolveServerCreditTags(metadata: MetadataFields): {
  artist: string;
  albumArtist: string;
  writer: string;
} {
  if (metadata.tagMapping === 'plex') {
    return {
      artist: metadata.narrator || metadata.artist || '',
      albumArtist: metadata.author || metadata.albumArtist || '',
      writer: metadata.author || metadata.writer || '',
    };
  }
  if (metadata.tagMapping === 'manual') {
    return {
      artist: metadata.artist || '',
      albumArtist: metadata.albumArtist || '',
      writer: metadata.writer || '',
    };
  }
  return {
    artist: metadata.author || metadata.artist || '',
    albumArtist: metadata.author || metadata.albumArtist || '',
    writer: metadata.narrator || metadata.writer || '',
  };
}

function buildFfmetadataContent(metadata: MetadataFields, chapters: ChapterItem[]): string {
  const credits = resolveServerCreditTags(metadata);
  const effectiveAlbum =
    metadata.tagMapping === 'manual'
      ? metadata.album || metadata.name
      : metadata.name || metadata.album;
  const lines: string[] = [';FFMETADATA1'];
  if (metadata.name) lines.push(`title=${escapeFfmetadata(metadata.name)}`);
  if (credits.artist) lines.push(`artist=${escapeFfmetadata(credits.artist)}`);
  if (effectiveAlbum) lines.push(`album=${escapeFfmetadata(effectiveAlbum)}`);
  if (credits.albumArtist) lines.push(`album_artist=${escapeFfmetadata(credits.albumArtist)}`);
  if (credits.writer) lines.push(`composer=${escapeFfmetadata(credits.writer)}`);
  if (metadata.genre) lines.push(`genre=${escapeFfmetadata(metadata.genre)}`);
  if (metadata.year) lines.push(`date=${escapeFfmetadata(metadata.year)}`);
  if (metadata.comment) lines.push(`comment=${escapeFfmetadata(metadata.comment)}`);
  if (metadata.series) {
    lines.push(`show=${escapeFfmetadata(metadata.series)}`);
    if (metadata.seriesPart) {
      lines.push(`episode_id=${escapeFfmetadata(metadata.seriesPart)}`);
    }
  }

  for (const ch of chapters) {
    const startMs = Math.max(0, Math.round(ch.startSec * 1000));
    const endMs = Math.max(startMs + 100, Math.round(ch.endSec * 1000));
    lines.push('');
    lines.push('[CHAPTER]');
    lines.push('TIMEBASE=1/1000');
    lines.push(`START=${startMs}`);
    lines.push(`END=${endMs}`);
    lines.push(`title=${escapeFfmetadata(ch.title || 'Chapter')}`);
  }
  lines.push('');
  return lines.join('\n');
}

async function detectSilenceIntervals(
  filePath: string,
  minSilenceSec = 1.25
): Promise<{ start: number; end: number; mid: number; duration: number }[]> {
  const safeMin = Math.max(0.25, Math.min(10, Number(minSilenceSec) || 1.25));
  const res = await runCommand('ffmpeg', [
    '-hide_banner',
    '-i',
    filePath,
    '-af',
    `silencedetect=noise=-35dB:d=${safeMin.toFixed(2)}`,
    '-f',
    'null',
    '-',
  ]);
  const intervals: { start: number; end: number; mid: number; duration: number }[] = [];
  let pendingStart: number | null = null;
  for (const line of res.stderr.split(/[\r\n]+/)) {
    const startMatch = line.match(/silence_start:\s*([0-9.]+)/);
    if (startMatch) {
      pendingStart = Number(startMatch[1]);
      continue;
    }
    const endMatch = line.match(/silence_end:\s*([0-9.]+)\s*\|\s*silence_duration:\s*([0-9.]+)/);
    if (endMatch) {
      const end = Number(endMatch[1]);
      const duration = Number(endMatch[2]);
      const start = pendingStart !== null ? pendingStart : Math.max(0, end - duration);
      intervals.push({
        start,
        end,
        mid: (start + end) / 2,
        duration,
      });
      pendingStart = null;
    }
  }
  return intervals;
}

async function verifyOutputArtifact(params: {
  filePath: string;
  expectedDurationSec?: number;
  expectedChapterCount?: number;
  expectCover?: boolean;
  expectedTitle?: string;
}): Promise<QualityCheckReport> {
  const { filePath, expectedDurationSec, expectedChapterCount, expectCover, expectedTitle } = params;
  const checks: QualityCheckItem[] = [];

  const [probeRes, decodeRes] = await Promise.all([
    runCommand('ffprobe', [
      '-v',
      'quiet',
      '-print_format',
      'json',
      '-show_format',
      '-show_streams',
      '-show_chapters',
      filePath,
    ]),
    runCommand('ffmpeg', ['-v', 'error', '-i', filePath, '-f', 'null', '-']),
  ]);

  let parsed: any = {};
  if (probeRes.code === 0 && probeRes.stdout) {
    try {
      parsed = JSON.parse(probeRes.stdout);
    } catch {
      parsed = {};
    }
  }

  const streams = Array.isArray(parsed.streams) ? parsed.streams : [];
  const audioStream = streams.find((s: any) => s.codec_type === 'audio');
  const picStream = streams.find(
    (s: any) =>
      s.disposition?.attached_pic === 1 ||
      (s.codec_type === 'video' && ['mjpeg', 'png', 'bmp', 'webp'].includes(String(s.codec_name || '').toLowerCase()))
  );
  const format = parsed.format || {};
  const actualDuration = Number(format.duration || audioStream?.duration || 0) || 0;
  const rawBitrate = Number(format.bit_rate || audioStream?.bit_rate || 0) || 0;
  const bitrateKbps = rawBitrate > 0 ? Math.round(rawBitrate / 1000) : 0;
  const sampleRate = Number(audioStream?.sample_rate || 0) || 0;
  const channels = Number(audioStream?.channels || 0) || 0;
  const codec = String(audioStream?.codec_name || 'unknown');
  const chapterCount = Array.isArray(parsed.chapters) ? parsed.chapters.length : 0;
  const errorLines = decodeRes.stderr
    .split(/[\r\n]+/)
    .map((l) => l.trim())
    .filter(Boolean);
  const decodeErrors = decodeRes.code === 0 ? errorLines.length : Math.max(1, errorLines.length);

  checks.push({
    label: 'Stream Decode',
    status: decodeErrors === 0 && audioStream ? 'pass' : 'fail',
    detail:
      decodeErrors === 0 && audioStream
        ? `0 decode errors (${codec.toUpperCase()}, ${bitrateKbps || '?'}k, ${sampleRate || '?'} Hz)`
        : `${decodeErrors} decode error(s) detected`,
  });

  if (expectedDurationSec && expectedDurationSec > 0) {
    const delta = Math.abs(actualDuration - expectedDurationSec);
    const tolerance = Math.max(2.5, (expectedChapterCount || 1) * 0.45);
    checks.push({
      label: 'Duration Match',
      status: actualDuration > 0 && delta <= tolerance ? 'pass' : actualDuration > 0 ? 'warn' : 'fail',
      detail: `${actualDuration.toFixed(1)}s actual vs ${expectedDurationSec.toFixed(1)}s expected`,
    });
  }

  if (expectedChapterCount !== undefined) {
    checks.push({
      label: 'Chapters',
      status: chapterCount === expectedChapterCount ? 'pass' : chapterCount > 0 ? 'warn' : 'fail',
      detail: `${chapterCount} / ${expectedChapterCount} markers present`,
    });
  }

  if (expectCover !== undefined) {
    checks.push({
      label: 'Book Cover',
      status: !expectCover || Boolean(picStream) ? 'pass' : 'warn',
      detail: expectCover
        ? picStream
          ? 'Embedded cover stream verified'
          : 'Expected cover stream was missing'
        : 'Skipped per settings',
    });
  }

  const tagsObj = format.tags || {};
  const tagKeysLower = new Map<string, string>();
  for (const [k, v] of Object.entries(tagsObj)) {
    if (v !== undefined && v !== null && String(v).trim()) {
      tagKeysLower.set(k.toLowerCase(), String(v).trim());
    }
  }
  const hasTitle = Boolean(tagKeysLower.get('title'));
  checks.push({
    label: 'Metadata Tags',
    status: !expectedTitle || hasTitle ? 'pass' : 'warn',
    detail: `${tagKeysLower.size} container tag(s) written`,
  });

  const hasFail = checks.some((c) => c.status === 'fail');
  const hasWarn = checks.some((c) => c.status === 'warn');

  return {
    overall: hasFail ? 'fail' : hasWarn ? 'warn' : 'pass',
    durationSec: actualDuration,
    expectedDurationSec,
    codec,
    bitrateKbps,
    sampleRate,
    channels,
    chapterCount,
    expectedChapterCount,
    hasCoverStream: Boolean(picStream),
    decodeErrors,
    checks,
  };
}

// Job store & SSE subscribers
const jobs = new Map<string, JobRecord & { outputPath?: string }>();
const jobSubscribers = new Map<string, Set<Response>>();

function emitJobUpdate(jobId: string, logLine?: string) {
  const job = jobs.get(jobId);
  if (!job) return;
  if (logLine) {
    job.logs.push(logLine);
    if (job.logs.length > 500) {
      job.logs.shift();
    }
  }
  const subs = jobSubscribers.get(jobId);
  if (!subs || subs.size === 0) return;

  const payload = JSON.stringify({
    id: job.id,
    status: job.status,
    progress: job.progress,
    logLine,
    outputFileName: job.outputFileName,
    outputMime: job.outputMime,
    outputSizeBytes: job.outputSizeBytes,
    savedToPath: job.savedToPath,
    savedFilesCount: job.savedFilesCount,
    splitFiles: job.splitFiles,
    qualityReport: job.qualityReport,
    error: job.error,
  });

  for (const res of subs) {
    res.write(`data: ${payload}\n\n`);
  }
}

// Clean up stale workspaces older than 3 hours
const cleanupTimer = setInterval(() => {
  try {
    const now = Date.now();
    for (const entry of fs.readdirSync(WORKSPACE_ROOT)) {
      const full = path.join(WORKSPACE_ROOT, entry);
      const stat = fs.statSync(full);
      if (stat.isDirectory() && now - stat.mtimeMs > 3 * 60 * 60 * 1000) {
        fs.rmSync(full, { recursive: true, force: true });
      }
    }
  } catch {
    // ignore cleanup errors
  }
}, 30 * 60 * 1000);
cleanupTimer.unref();

async function detectCapabilities(): Promise<ServerCapabilities> {
  const [ffVer, ffprobeVer, m4bWhich, encodersRes] = await Promise.all([
    runCommand('ffmpeg', ['-version']).catch(() => ({ code: 1, stdout: '', stderr: '' })),
    runCommand('ffprobe', ['-version']).catch(() => ({ code: 1, stdout: '', stderr: '' })),
    runCommand('which', ['m4b-tool']).catch(() => ({ code: 1, stdout: '', stderr: '' })),
    runCommand('ffmpeg', ['-hide_banner', '-encoders']).catch(() => ({ code: 1, stdout: '', stderr: '' })),
  ]);

  const versionMatch = ffVer.stdout.match(/ffmpeg version ([^\s]+)/i);
  const ffmpegVersion = versionMatch ? versionMatch[1] : 'Unavailable';
  const supportedEncoders: string[] = [];
  for (const enc of ['aac', 'libfdk_aac', 'libmp3lame', 'flac', 'libopus', 'libvorbis']) {
    if (new RegExp(`\\b${enc}\\b`).test(encodersRes.stdout)) {
      supportedEncoders.push(enc);
    }
  }

  return {
    ffmpegVersion,
    ffprobeAvailable: ffprobeVer.code === 0,
    nativeM4bToolInstalled: m4bWhich.code === 0,
    supportedEncoders,
    defaultMasterOutputDir: path.join(os.homedir(), 'Audiobooks'),
  };
}

function createMulterForTracks() {
  return multer({
    storage: multer.diskStorage({
      destination: (req, _file, cb) => {
        try {
          const { tracksDir } = getWorkspaceDirs(String(req.params.workspaceId || ''));
          cb(null, tracksDir);
        } catch (err) {
          cb(err as Error, '');
        }
      },
      filename: (_req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        const id = `trk-${crypto.randomBytes(6).toString('hex')}`;
        cb(null, `${id}${ext}`);
      },
    }),
    limits: {
      files: 50,
      fileSize: 250 * 1024 * 1024,
    },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      if (ALLOWED_AUDIO_EXTS.has(ext)) {
        cb(null, true);
      } else {
        cb(new Error(`Unsupported audio extension: ${ext}`));
      }
    },
  });
}

function createMulterForCover() {
  return multer({
    storage: multer.diskStorage({
      destination: (req, _file, cb) => {
        try {
          const { coverDir } = getWorkspaceDirs(String(req.params.workspaceId || ''));
          cb(null, coverDir);
        } catch (err) {
          cb(err as Error, '');
        }
      },
      filename: (_req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        cb(null, `cover-${Date.now()}${ext}`);
      },
    }),
    limits: {
      files: 1,
      fileSize: 15 * 1024 * 1024,
    },
    fileFilter: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();
      if (ALLOWED_IMAGE_EXTS.has(ext)) {
        cb(null, true);
      } else {
        cb(new Error(`Unsupported image extension: ${ext}`));
      }
    },
  });
}

export async function startServer(options?: {
  port?: number;
  host?: string;
  staticDistDir?: string;
}): Promise<{ server: import('http').Server; port: number }> {
  const listenPort = options?.port !== undefined ? options.port : DEFAULT_PORT;
  const listenHost = options?.host || DEFAULT_HOST;
  const app = express();
  const httpServer = http.createServer(app);
  app.use(express.json({ limit: '2mb' }));

  const uploadTracks = createMulterForTracks();
  const uploadCover = createMulterForCover();

  // Capabilities endpoint
  app.get('/api/capabilities', async (_req: Request, res: Response) => {
    try {
      const caps = await detectCapabilities();
      res.json(caps);
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // Validate & prepare a master output folder path
  app.post('/api/output-folder/validate', (req: Request, res: Response) => {
    try {
      const folderPath = String(req.body?.folderPath || '');
      const normalizedPath = validateMasterOutputDir(folderPath);
      res.json({ ok: true, normalizedPath });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // Upload audio tracks
  app.post('/api/workspaces/:workspaceId/upload', (req: Request, res: Response) => {
    uploadTracks.array('files', 50)(req, res, async (err) => {
      if (err) {
        return res.status(400).json({ error: err.message });
      }
      try {
        const files = (req.files as Express.Multer.File[]) || [];
        if (files.length === 0) {
          return res.status(400).json({ error: 'No audio files uploaded' });
        }
        const workspaceId = assertValidId(String(req.params.workspaceId || ''));
        const { coverDir } = getWorkspaceDirs(workspaceId);
        const probed: AudioTrack[] = [];
        let extractedCoverFileName: string | undefined;
        for (const f of files) {
          const id = path.basename(f.filename, path.extname(f.filename));
          const { track, extractedCoverFileName: foundCover } = await probeAudioFile(
            f.path,
            sanitizeBaseFilename(f.originalname),
            id,
            !extractedCoverFileName ? coverDir : undefined
          );
          if (foundCover && !extractedCoverFileName) {
            extractedCoverFileName = foundCover;
          }
          probed.push(track);
        }
        res.json({
          tracks: probed,
          extractedCoverFileName,
          extractedCoverUrl: extractedCoverFileName
            ? `/api/workspaces/${workspaceId}/cover/${encodeURIComponent(extractedCoverFileName)}`
            : undefined,
        });
      } catch (probeErr) {
        res.status(500).json({ error: (probeErr as Error).message });
      }
    });
  });

  // Upload cover image
  app.post('/api/workspaces/:workspaceId/cover', (req: Request, res: Response) => {
    uploadCover.single('cover')(req, res, (err) => {
      if (err) {
        return res.status(400).json({ error: err.message });
      }
      const file = req.file;
      if (!file) {
        return res.status(400).json({ error: 'No cover image uploaded' });
      }
      const workspaceId = assertValidId(String(req.params.workspaceId || ''));
      res.json({
        coverFileName: file.filename,
        coverUrl: `/api/workspaces/${workspaceId}/cover/${encodeURIComponent(file.filename)}`,
      });
    });
  });

  // Serve cover image safely
  app.get('/api/workspaces/:workspaceId/cover/:filename', (req: Request, res: Response) => {
    try {
      const { coverDir } = getWorkspaceDirs(String(req.params.workspaceId || ''));
      const filename = sanitizeBaseFilename(String(req.params.filename || ''));
      const fullPath = resolveSafePath(coverDir, filename);
      if (!fs.existsSync(fullPath)) {
        return res.status(404).json({ error: 'Cover not found' });
      }
      res.sendFile(fullPath);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // Stream uploaded track audio for inline playback
  app.get('/api/workspaces/:workspaceId/tracks/:storedName/audio', (req: Request, res: Response) => {
    try {
      const { tracksDir } = getWorkspaceDirs(String(req.params.workspaceId || ''));
      const storedName = sanitizeBaseFilename(String(req.params.storedName || ''));
      const fullPath = resolveSafePath(tracksDir, storedName);
      if (!fs.existsSync(fullPath)) {
        return res.status(404).json({ error: 'Track not found' });
      }
      res.sendFile(fullPath);
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // Delete uploaded track
  app.delete('/api/workspaces/:workspaceId/tracks/:storedName', (req: Request, res: Response) => {
    try {
      const { tracksDir } = getWorkspaceDirs(String(req.params.workspaceId || ''));
      const storedName = sanitizeBaseFilename(String(req.params.storedName || ''));
      const fullPath = resolveSafePath(tracksDir, storedName);
      if (fs.existsSync(fullPath)) {
        fs.unlinkSync(fullPath);
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // Generate real synthesized demo audiobook tracks via FFmpeg
  app.post('/api/workspaces/:workspaceId/demo', async (req: Request, res: Response) => {
    try {
      const workspaceId = assertValidId(String(req.params.workspaceId || ''));
      const { tracksDir, coverDir } = getWorkspaceDirs(workspaceId);

      const demoSpecs = [
        {
          displayName: '01 - Prologue and Chronometry.mp3',
          title: 'Prologue and Chronometry',
          freqA: 220,
          freqB: 329.63,
          duration: 4,
        },
        {
          displayName: '02 - Pendulums in Motion.mp3',
          title: 'Pendulums in Motion',
          freqA: 261.63,
          freqB: 392.0,
          duration: 5,
        },
        {
          displayName: '03 - Atomic Resonance.mp3',
          title: 'Atomic Resonance',
          freqA: 293.66,
          freqB: 440.0,
          duration: 4,
        },
      ];

      const createdTracks: AudioTrack[] = [];
      for (let i = 0; i < demoSpecs.length; i++) {
        const spec = demoSpecs[i];
        const id = `trk-demo-${i + 1}-${crypto.randomBytes(3).toString('hex')}`;
        const outPath = resolveSafePath(tracksDir, `${id}.mp3`);

        const expr = `0.18*sin(2*PI*${spec.freqA}*t)*exp(-0.25*t)+0.12*sin(2*PI*${spec.freqB}*t)*(0.6+0.4*sin(2*PI*0.8*t))`;
        const gen = await runCommand('ffmpeg', [
          '-y',
          '-f',
          'lavfi',
          '-i',
          `aevalsrc=${expr}:s=44100:d=${spec.duration}`,
          '-af',
          `afade=t=in:st=0:d=0.3,afade=t=out:st=${spec.duration - 0.5}:d=0.5`,
          '-metadata',
          `title=${spec.title}`,
          '-metadata',
          'artist=Dr. Alistair Vance',
          '-metadata',
          'album=The Sound of Time',
          '-metadata',
          `track=${i + 1}/3`,
          '-c:a',
          'libmp3lame',
          '-b:a',
          '128k',
          outPath,
        ]);

        if (gen.code !== 0) {
          throw new Error(`Failed to synthesize demo track: ${gen.stderr}`);
        }

        const { track } = await probeAudioFile(outPath, spec.displayName, id);
        createdTracks.push(track);
      }

      let coverUrl: string | undefined;
      let coverFileName: string | undefined;
      if (fs.existsSync(DEMO_COVER_SOURCE)) {
        coverFileName = `cover-demo-${Date.now()}.jpg`;
        const destCover = resolveSafePath(coverDir, coverFileName);
        fs.copyFileSync(DEMO_COVER_SOURCE, destCover);
        coverUrl = `/api/workspaces/${workspaceId}/cover/${encodeURIComponent(coverFileName)}`;
      }

      res.json({
        tracks: createdTracks,
        coverFileName,
        coverUrl,
        metadata: {
          name: 'The Sound of Time',
          author: 'Dr. Alistair Vance',
          narrator: 'Julian Mercer',
          tagMapping: 'apple',
          artist: 'Dr. Alistair Vance',
          album: 'The Sound of Time',
          albumArtist: 'Dr. Alistair Vance',
          writer: 'Julian Mercer',
          genre: 'Audiobook',
          year: '2026',
          series: 'Chronicles of Measurement',
          seriesPart: '1',
          comment: 'Mastered with m4b-tool Studio',
        },
      });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // Detect chapter split points using FFmpeg silencedetect
  app.post('/api/workspaces/:workspaceId/detect-chapters', async (req: Request, res: Response) => {
    try {
      const workspaceId = assertValidId(String(req.params.workspaceId || ''));
      const { tracksDir } = getWorkspaceDirs(workspaceId);
      const storedName = sanitizeBaseFilename(String(req.body?.storedName || ''));
      const silenceMinLengthMs = Number(req.body?.silenceMinLengthMs || 1750);
      const minGapBetweenChaptersSec = Math.max(2, Number(req.body?.minChapterGapSec || 8));

      const fullPath = resolveSafePath(tracksDir, storedName);
      if (!fs.existsSync(fullPath)) {
        return res.status(404).json({ error: 'Selected audio track not found.' });
      }

      const { track } = await probeAudioFile(fullPath, storedName, 'probe');
      const totalDur = Math.max(0.5, track.durationSec || Number(req.body?.durationSec || 0));
      const intervals = await detectSilenceIntervals(
        fullPath,
        Math.max(0.3, Math.min(8, silenceMinLengthMs / 1000))
      );

      // Filter silence midpoints away from start/end edges and enforce minimum chapter length
      const cutPoints: number[] = [];
      let lastCut = 0;
      for (const iv of intervals) {
        if (iv.mid > 1.5 && iv.mid < totalDur - 1.5 && iv.mid - lastCut >= minGapBetweenChaptersSec) {
          cutPoints.push(Number(iv.mid.toFixed(3)));
          lastCut = iv.mid;
        }
      }

      const boundaries = [0, ...cutPoints, totalDur];
      const detectedChapters: ChapterItem[] = [];
      for (let i = 0; i < boundaries.length - 1; i++) {
        detectedChapters.push({
          id: `sil-${i + 1}-${crypto.randomBytes(2).toString('hex')}`,
          startSec: boundaries[i],
          endSec: boundaries[i + 1],
          title: `Chapter ${i + 1}`,
        });
      }

      res.json({
        chapters: detectedChapters,
        silenceCount: intervals.length,
      });
    } catch (err) {
      res.status(500).json({ error: (err as Error).message });
    }
  });

  // Start processing job (merge | split | chapters)
  app.post('/api/jobs/run', async (req: Request, res: Response) => {
    try {
      const {
        workspaceId,
        subcommand,
        tracks,
        mergeOptions,
        metadata,
        splitOptions,
        chaptersOptions,
        chapters,
        coverFileName,
        masterOutputDir,
      } = req.body as {
        workspaceId: string;
        subcommand: 'merge' | 'split' | 'chapters';
        tracks: AudioTrack[];
        mergeOptions: MergeOptions;
        metadata: MetadataFields;
        splitOptions: SplitOptions;
        chaptersOptions: ChaptersOptions;
        chapters: ChapterItem[];
        coverFileName?: string;
        masterOutputDir?: string;
      };

      const validatedMasterDir =
        masterOutputDir && String(masterOutputDir).trim()
          ? validateMasterOutputDir(String(masterOutputDir))
          : null;

      const { tracksDir, coverDir, jobsDir } = getWorkspaceDirs(workspaceId);
      const jobId = `job-${crypto.randomBytes(6).toString('hex')}`;
      const jobWorkDir = resolveSafePath(jobsDir, jobId);
      fs.mkdirSync(jobWorkDir, { recursive: true });

      const job: JobRecord & { outputPath?: string } = {
        id: jobId,
        status: 'running',
        subcommand,
        logs: [],
        progress: 5,
        createdAt: Date.now(),
      };
      jobs.set(jobId, job);

      res.json({ jobId });

      // Execute asynchronously while streaming logs via SSE
      (async () => {
        try {
          if (subcommand === 'merge') {
            if (!Array.isArray(tracks) || tracks.length === 0) {
              throw new Error('No input audio tracks provided for merge.');
            }

            const requestedCodec = ALLOWED_MERGE_CODECS.has(mergeOptions.audioCodec)
              ? mergeOptions.audioCodec
              : 'aac';
            const effectiveCodec = requestedCodec === 'libfdk_aac' ? 'aac' : requestedCodec;
            if (requestedCodec === 'libfdk_aac') {
              emitJobUpdate(
                jobId,
                '[engine] libfdk_aac selected for CLI export; using built-in FFmpeg aac encoder for studio render.'
              );
            }

            const bitrate = ALLOWED_BITRATES.has(mergeOptions.audioBitrate)
              ? mergeOptions.audioBitrate
              : '64k';
            const sampleRate = ALLOWED_SAMPLE_RATES.has(mergeOptions.audioSampleRate)
              ? mergeOptions.audioSampleRate
              : '';
            const channels = ALLOWED_CHANNELS.has(mergeOptions.audioChannels)
              ? mergeOptions.audioChannels
              : '';
            const profile = ALLOWED_PROFILES.has(mergeOptions.audioProfile)
              ? mergeOptions.audioProfile
              : '';

            const segmentPaths: string[] = new Array(tracks.length);
            const computedChapters: ChapterItem[] = [];
            let cursorSec = 0;

            for (let i = 0; i < tracks.length; i++) {
              const t = tracks[i];
              const srcPath = resolveSafePath(tracksDir, sanitizeBaseFilename(t.storedName));
              if (!fs.existsSync(srcPath)) {
                throw new Error(`Missing source file: ${t.originalName}`);
              }
              const startSec = cursorSec;
              const endSec = cursorSec + Math.max(0.5, t.durationSec);
              cursorSec = endSec;
              const title = mergeOptions.useFilenamesAsChapters
                ? t.originalName.replace(/\.[^.]+$/, '')
                : t.chapterTitle || t.originalName.replace(/\.[^.]+$/, '');

              computedChapters.push({
                id: `merged-ch-${i + 1}`,
                startSec,
                endSec,
                title,
              });
            }

            const uniformAac = tracks.every((t) => ['aac', 'alac'].includes(t.codec.toLowerCase()));
            const isNoConversion = mergeOptions.noConversion || effectiveCodec === 'copy';
            const applyLoudness = Boolean(mergeOptions.normalizeLoudness) && !isNoConversion;
            const useCopy = isNoConversion && uniformAac;
            const concurrency = useCopy ? 1 : Math.max(1, Math.min(8, Number(mergeOptions.jobs) || 4));

            emitJobUpdate(
              jobId,
              `[m4b-tool merge] Preparing ${tracks.length} track(s) · mode=${useCopy ? 'stream-copy' : `encode(${effectiveCodec} ${bitrate}, jobs=${concurrency}${applyLoudness ? ', loudnorm=-16LUFS' : ''})`}`
            );

            let completedTracks = 0;
            if (useCopy) {
              for (let i = 0; i < tracks.length; i++) {
                segmentPaths[i] = resolveSafePath(tracksDir, sanitizeBaseFilename(tracks[i].storedName));
                completedTracks++;
                job.progress = Math.min(72, Math.round((completedTracks / tracks.length) * 62) + 10);
                emitJobUpdate(jobId);
              }
            } else {
              let nextIndex = 0;
              const workerCount = Math.min(concurrency, tracks.length);
              await Promise.all(
                Array.from({ length: workerCount }, async () => {
                  while (true) {
                    const i = nextIndex++;
                    if (i >= tracks.length) break;
                    const t = tracks[i];
                    const srcPath = resolveSafePath(tracksDir, sanitizeBaseFilename(t.storedName));
                    const segOut = resolveSafePath(jobWorkDir, `seg-${String(i).padStart(4, '0')}.m4a`);
                    const segArgs: string[] = ['-y', '-i', srcPath, '-vn'];
                    if (applyLoudness) {
                      segArgs.push('-af', 'loudnorm=I=-16:TP=-1.5:LRA=11');
                    }
                    segArgs.push('-c:a', 'aac', '-b:a', bitrate);
                    if (sampleRate) segArgs.push('-ar', sampleRate);
                    if (channels) segArgs.push('-ac', channels);
                    if (profile === 'aac_lc') segArgs.push('-profile:a', 'aac_low');
                    else if (profile === 'aac_he') segArgs.push('-profile:a', 'aac_he');
                    else if (profile === 'aac_he_v2') segArgs.push('-profile:a', 'aac_he_v2');
                    segArgs.push('-movflags', '+faststart', segOut);

                    emitJobUpdate(jobId, `[transcode ${i + 1}/${tracks.length}] ${t.originalName} -> AAC ${bitrate}`);
                    const resSeg = await runCommand('ffmpeg', segArgs);
                    if (resSeg.code !== 0) {
                      throw new Error(`FFmpeg transcode failed for ${t.originalName}: ${resSeg.stderr.slice(-400)}`);
                    }
                    segmentPaths[i] = segOut;
                    completedTracks++;
                    job.progress = Math.min(72, Math.round((completedTracks / tracks.length) * 62) + 10);
                    emitJobUpdate(jobId);
                  }
                })
              );
            }

            // Build concat list
            const concatFilePath = resolveSafePath(jobWorkDir, 'concat.txt');
            const concatBody = segmentPaths
              .map((p) => `file '${p.replace(/'/g, "'\\''")}'`)
              .join('\n');
            fs.writeFileSync(concatFilePath, concatBody, 'utf8');

            let activeChapters =
              chapters && chapters.length === tracks.length && !mergeOptions.useFilenamesAsChapters
                ? chapters.map((c) => ({ ...c }))
                : computedChapters.map((c) => ({ ...c }));

            if (mergeOptions.adjustBySilence && activeChapters.length > 1) {
              emitJobUpdate(jobId, '[silence] Scanning chapter boundaries for pause alignment...');
              let adjustedCount = 0;
              for (let i = 0; i < segmentPaths.length - 1; i++) {
                const segFile = segmentPaths[i];
                const intervals = await detectSilenceIntervals(segFile, 0.4).catch(() => []);
                const chDur = activeChapters[i].endSec - activeChapters[i].startSec;
                const tailSilence = intervals.find((iv) => chDur - iv.mid <= 2.5 && chDur - iv.mid >= 0.05);
                if (tailSilence) {
                  const newEnd = activeChapters[i].startSec + tailSilence.mid;
                  activeChapters[i].endSec = newEnd;
                  activeChapters[i + 1].startSec = newEnd;
                  adjustedCount++;
                }
              }
              emitJobUpdate(jobId, `[silence] Adjusted ${adjustedCount} chapter boundary marker(s).`);
            }

            // Build FFMETADATA1 file
            const ffmetaPath = resolveSafePath(jobWorkDir, 'ffmetadata.txt');
            fs.writeFileSync(ffmetaPath, buildFfmetadataContent(metadata, activeChapters), 'utf8');

            // Resolve cover if any
            let coverPath: string | null = null;
            if (!mergeOptions.skipCover && coverFileName) {
              const candidate = resolveSafePath(coverDir, sanitizeBaseFilename(coverFileName));
              if (fs.existsSync(candidate)) {
                coverPath = candidate;
              }
            }

            const baseOutName = sanitizeBaseFilename(mergeOptions.outputFile || 'audiobook.m4b', 'audiobook.m4b');
            const finalName = baseOutName.toLowerCase().endsWith('.m4b') ? baseOutName : `${baseOutName}.m4b`;
            const finalOutPath = resolveSafePath(jobWorkDir, finalName);

            const muxArgs: string[] = [
              '-y',
              '-f',
              'concat',
              '-safe',
              '0',
              '-i',
              concatFilePath,
              '-i',
              ffmetaPath,
            ];
            if (coverPath) {
              muxArgs.push('-i', coverPath);
              muxArgs.push('-map', '0:a', '-map', '2:v', '-c:a', 'copy', '-c:v', 'mjpeg', '-disposition:v:0', 'attached_pic');
            } else {
              muxArgs.push('-map', '0:a', '-c:a', 'copy');
            }

            muxArgs.push(
              '-map_metadata',
              '1',
              '-map_chapters',
              '1',
              '-movflags',
              '+faststart',
              '-f',
              'mp4',
              finalOutPath
            );

            emitJobUpdate(jobId, `[mux] Writing chapter markers (${activeChapters.length}), tags${coverPath ? ', and book cover' : ''} -> ${finalName}`);
            const muxRes = await runCommand('ffmpeg', muxArgs, (line) => {
              if (line.includes('time=') || line.includes('Output #0')) {
                emitJobUpdate(jobId, `[ffmpeg] ${line}`);
              }
            });

            if (muxRes.code !== 0 || !fs.existsSync(finalOutPath)) {
              throw new Error(`FFmpeg mux failed: ${muxRes.stderr.slice(-500)}`);
            }

            job.progress = 88;
            emitJobUpdate(jobId, '[verify] Running FFprobe & full stream decode quality check...');
            const expectedDuration = tracks.reduce((sum, t) => sum + (Number(t.durationSec) || 0), 0);
            const qualityReport = await verifyOutputArtifact({
              filePath: finalOutPath,
              expectedDurationSec: expectedDuration,
              expectedChapterCount: activeChapters.length,
              expectCover: Boolean(coverPath),
              expectedTitle: metadata.name,
            });
            job.qualityReport = qualityReport;
            emitJobUpdate(
              jobId,
              `[verify] Status=${qualityReport.overall.toUpperCase()} · chapters=${qualityReport.chapterCount}/${activeChapters.length} · decodeErrors=${qualityReport.decodeErrors}`
            );

            if (validatedMasterDir) {
              const savedPath = saveFileToMasterDir(
                validatedMasterDir,
                mergeOptions.outputFile || finalName,
                finalOutPath,
                finalName
              );
              job.savedToPath = savedPath;
              emitJobUpdate(jobId, `[master-folder] Saved to ${savedPath}`);
            }

            const stat = fs.statSync(finalOutPath);
            job.status = 'completed';
            job.progress = 100;
            job.outputFileName = finalName;
            job.outputMime = 'audio/mp4';
            job.outputSizeBytes = stat.size;
            job.outputPath = finalOutPath;
            emitJobUpdate(jobId, `[done] Created ${finalName} (${stat.size} bytes)`);
          } else if (subcommand === 'split') {
            const sourceTrack = tracks.find((t) => t.id === splitOptions.sourceTrackId) || tracks[0];
            if (!sourceTrack) {
              throw new Error('Select a source audio file to split.');
            }
            const srcPath = resolveSafePath(tracksDir, sanitizeBaseFilename(sourceTrack.storedName));
            if (!fs.existsSync(srcPath)) {
              throw new Error('Source audio file missing from workspace.');
            }

            let splitChapters: ChapterItem[] =
              chapters && chapters.length > 0
                ? chapters
                : sourceTrack.embeddedChapters && sourceTrack.embeddedChapters.length > 0
                  ? sourceTrack.embeddedChapters
                  : [];

            if (splitOptions.fixedLengthSec > 0) {
              const step = Math.max(2, Math.floor(splitOptions.fixedLengthSec));
              splitChapters = [];
              let idx = 1;
              for (let s = 0; s < sourceTrack.durationSec; s += step) {
                splitChapters.push({
                  id: `fix-${idx}`,
                  startSec: s,
                  endSec: Math.min(sourceTrack.durationSec, s + step),
                  title: `Part ${String(idx).padStart(2, '0')}`,
                });
                idx++;
              }
            }

            if (splitChapters.length === 0) {
              throw new Error(
                'No embedded or custom chapters found on this track. Add chapters in the Chapters tab or specify a fixed segment duration.'
              );
            }

            const codec = ALLOWED_SPLIT_CODECS.has(splitOptions.audioCodec)
              ? splitOptions.audioCodec
              : 'copy';
            const bitrate = ALLOWED_BITRATES.has(splitOptions.audioBitrate)
              ? splitOptions.audioBitrate
              : '128k';

            const extMap: Record<string, string> = {
              copy: path.extname(sourceTrack.originalName) || '.m4a',
              aac: '.m4a',
              libmp3lame: '.mp3',
              flac: '.flac',
            };
            const outExt = extMap[codec] || '.m4a';

            const splitOutDir = resolveSafePath(jobWorkDir, 'split_chapters');
            fs.mkdirSync(splitOutDir, { recursive: true });
            const produced: { name: string; path: string; sizeBytes: number }[] = [];

            emitJobUpdate(
              jobId,
              `[m4b-tool split] Splitting "${sourceTrack.originalName}" into ${splitChapters.length} chapter file(s)`
            );

            for (let i = 0; i < splitChapters.length; i++) {
              const ch = splitChapters[i];
              const numPadded = String(i + 1).padStart(2, '0');
              const safeTitle = sanitizeBaseFilename(ch.title || `Chapter ${numPadded}`, `Chapter_${numPadded}`);
              const pattern = (splitOptions.chapterPattern || '%n - %t')
                .replace(/%02d|%n/g, numPadded)
                .replace(/%t/g, safeTitle);
              const outFileName = sanitizeBaseFilename(`${pattern}${outExt}`, `chapter_${numPadded}${outExt}`);
              const outFilePath = resolveSafePath(splitOutDir, outFileName);

              const args = [
                '-y',
                '-ss',
                ch.startSec.toFixed(3),
                '-to',
                ch.endSec.toFixed(3),
                '-i',
                srcPath,
                '-vn',
                '-c:a',
                splitOptions.noConversion ? 'copy' : codec,
              ];
              if (!splitOptions.noConversion && codec !== 'copy' && codec !== 'flac') {
                args.push('-b:a', bitrate);
              }
              const splitCredits = resolveServerCreditTags(metadata);
              args.push(
                '-metadata',
                `title=${ch.title}`,
                '-metadata',
                `track=${i + 1}/${splitChapters.length}`
              );
              if (splitCredits.artist) args.push('-metadata', `artist=${splitCredits.artist}`);
              if (metadata.album || metadata.name) {
                args.push('-metadata', `album=${metadata.album || metadata.name}`);
              }
              if (splitCredits.albumArtist) {
                args.push('-metadata', `album_artist=${splitCredits.albumArtist}`);
              }
              if (splitCredits.writer) args.push('-metadata', `composer=${splitCredits.writer}`);
              if (metadata.genre) args.push('-metadata', `genre=${metadata.genre}`);
              if (metadata.year) args.push('-metadata', `date=${metadata.year}`);
              args.push(outFilePath);

              emitJobUpdate(jobId, `[split ${i + 1}/${splitChapters.length}] ${outFileName}`);
              const resSplit = await runCommand('ffmpeg', args);
              if (resSplit.code !== 0 || !fs.existsSync(outFilePath)) {
                throw new Error(`Split failed on chapter "${ch.title}": ${resSplit.stderr.slice(-400)}`);
              }
              produced.push({
                name: outFileName,
                path: outFilePath,
                sizeBytes: fs.statSync(outFilePath).size,
              });
              job.progress = Math.min(85, Math.round(((i + 1) / splitChapters.length) * 75) + 10);
              emitJobUpdate(jobId);
            }

            // Package into zip
            const zipName = sanitizeBaseFilename(
              `${sourceTrack.originalName.replace(/\.[^.]+$/, '')}-chapters.zip`,
              'chapters.zip'
            );
            const zipPath = resolveSafePath(jobWorkDir, zipName);
            await new Promise<void>((resolveZip, rejectZip) => {
              const output = fs.createWriteStream(zipPath);
              const archive = new ZipArchive({ zlib: { level: 6 } });
              output.on('close', () => resolveZip());
              archive.on('error', (e: Error) => rejectZip(e));
              archive.pipe(output);
              for (const item of produced) {
                archive.file(item.path, { name: item.name });
              }
              archive.finalize();
            });

            job.progress = 90;
            emitJobUpdate(jobId, `[verify] Checking ${produced.length} split chapter files...`);
            const sampleCheck = await verifyOutputArtifact({ filePath: produced[0].path });
            const emptyCount = produced.filter((p) => p.sizeBytes <= 0).length;
            job.qualityReport = {
              ...sampleCheck,
              expectedChapterCount: splitChapters.length,
              chapterCount: produced.length,
              overall: emptyCount > 0 || sampleCheck.decodeErrors > 0 ? 'warn' : 'pass',
              checks: [
                {
                  label: 'Segments Produced',
                  status: emptyCount === 0 && produced.length === splitChapters.length ? 'pass' : 'warn',
                  detail: `${produced.length} / ${splitChapters.length} files (${emptyCount} empty)`,
                },
                sampleCheck.checks[0],
              ],
            };

            if (validatedMasterDir) {
              const authorFolder =
                (metadata.tagMapping === 'manual'
                  ? metadata.albumArtist || metadata.artist || metadata.author
                  : metadata.author || metadata.albumArtist || metadata.artist) || 'Unknown Author';
              const bookFolder = metadata.name || metadata.album || sourceTrack.originalName.replace(/\.[^.]+$/, '');
              const savedFolder = saveSplitFilesToMasterDir(
                validatedMasterDir,
                [authorFolder, bookFolder, 'Split Chapters'],
                produced
              );
              job.savedToPath = savedFolder;
              job.savedFilesCount = produced.length;
              emitJobUpdate(jobId, `[master-folder] Saved ${produced.length} file(s) to ${savedFolder}`);
            }

            const stat = fs.statSync(zipPath);
            job.status = 'completed';
            job.progress = 100;
            job.outputFileName = zipName;
            job.outputMime = 'application/zip';
            job.outputSizeBytes = stat.size;
            job.outputPath = zipPath;
            job.splitFiles = produced.map((p) => ({ name: p.name, sizeBytes: p.sizeBytes }));
            emitJobUpdate(jobId, `[done] Packaged ${produced.length} chapters into ${zipName}`);
          } else if (subcommand === 'chapters') {
            const sourceTrack = tracks.find((t) => t.id === chaptersOptions.sourceTrackId) || tracks[0];
            if (!sourceTrack) {
              throw new Error('Select a source audio file to apply chapters.');
            }
            if (!chapters || chapters.length === 0) {
              throw new Error('Add at least one chapter marker before applying.');
            }
            const srcPath = resolveSafePath(tracksDir, sanitizeBaseFilename(sourceTrack.storedName));
            if (!fs.existsSync(srcPath)) {
              throw new Error('Source audio file missing from workspace.');
            }

            let finalChapters = chapters.map((c) => ({ ...c }));
            if (chaptersOptions.adjustBySilence) {
              emitJobUpdate(jobId, '[silence] Scanning source file for silence alignment...');
              const silences = await detectSilenceIntervals(
                srcPath,
                Math.max(0.25, (Number(chaptersOptions.silenceMinLength) || 1750) / 1000)
              ).catch(() => []);
              let snapped = 0;
              for (let i = 1; i < finalChapters.length; i++) {
                const target = finalChapters[i].startSec;
                let best: { mid: number; dist: number } | null = null;
                for (const s of silences) {
                  const dist = Math.abs(s.mid - target);
                  if (dist <= 3.0 && (!best || dist < best.dist)) {
                    best = { mid: s.mid, dist };
                  }
                }
                if (best) {
                  finalChapters[i].startSec = best.mid;
                  finalChapters[i - 1].endSec = best.mid;
                  snapped++;
                }
              }
              emitJobUpdate(jobId, `[silence] Snapped ${snapped} chapter transition(s) to quiet pauses.`);
            }

            const ffmetaPath = resolveSafePath(jobWorkDir, 'ffmetadata.txt');
            fs.writeFileSync(ffmetaPath, buildFfmetadataContent(metadata, finalChapters), 'utf8');

            const outBase = sanitizeBaseFilename(
              chaptersOptions.outputFile || `${sourceTrack.originalName.replace(/\.[^.]+$/, '')}-chapterized.m4b`,
              'chapterized.m4b'
            );
            const finalName = outBase.toLowerCase().endsWith('.m4b') ? outBase : `${outBase}.m4b`;
            const finalOutPath = resolveSafePath(jobWorkDir, finalName);

            const isMp4Compatible = ['aac', 'alac'].includes(sourceTrack.codec.toLowerCase());
            const args = ['-y', '-i', srcPath, '-i', ffmetaPath, '-map', '0:a'];
            if (isMp4Compatible) {
              args.push('-c:a', 'copy');
            } else {
              args.push('-c:a', 'aac', '-b:a', '128k');
            }
            args.push('-map_metadata', '1', '-map_chapters', '1', '-movflags', '+faststart', '-f', 'mp4', finalOutPath);

            emitJobUpdate(
              jobId,
              `[m4b-tool chapters] Writing ${finalChapters.length} chapter markers into ${finalName} (${isMp4Compatible ? 'lossless remux' : 'AAC container wrap'})`
            );

            const resChap = await runCommand('ffmpeg', args, (line) => {
              if (line.includes('time=') || line.includes('Output #0')) {
                emitJobUpdate(jobId, `[ffmpeg] ${line}`);
              }
            });

            if (resChap.code !== 0 || !fs.existsSync(finalOutPath)) {
              throw new Error(`Failed to embed chapters: ${resChap.stderr.slice(-500)}`);
            }

            job.progress = 88;
            emitJobUpdate(jobId, '[verify] Running FFprobe & stream decode verification...');
            const qualityReport = await verifyOutputArtifact({
              filePath: finalOutPath,
              expectedDurationSec: sourceTrack.durationSec,
              expectedChapterCount: finalChapters.length,
              expectedTitle: metadata.name,
            });
            job.qualityReport = qualityReport;
            emitJobUpdate(
              jobId,
              `[verify] Status=${qualityReport.overall.toUpperCase()} · chapters=${qualityReport.chapterCount}/${finalChapters.length} · decodeErrors=${qualityReport.decodeErrors}`
            );

            if (validatedMasterDir) {
              const savedPath = saveFileToMasterDir(
                validatedMasterDir,
                chaptersOptions.outputFile || finalName,
                finalOutPath,
                finalName
              );
              job.savedToPath = savedPath;
              emitJobUpdate(jobId, `[master-folder] Saved to ${savedPath}`);
            }

            const stat = fs.statSync(finalOutPath);
            job.status = 'completed';
            job.progress = 100;
            job.outputFileName = finalName;
            job.outputMime = 'audio/mp4';
            job.outputSizeBytes = stat.size;
            job.outputPath = finalOutPath;
            emitJobUpdate(jobId, `[done] Saved ${finalName} (${stat.size} bytes)`);
          }
        } catch (runErr) {
          job.status = 'failed';
          job.error = (runErr as Error).message;
          emitJobUpdate(jobId, `[error] ${job.error}`);
        }
      })();
    } catch (err) {
      res.status(400).json({ error: (err as Error).message });
    }
  });

  // SSE stream for job progress
  app.get('/api/jobs/:jobId/stream', (req: Request, res: Response) => {
    const jobId = String(req.params.jobId || '');
    if (!ID_REGEX.test(jobId)) {
      return res.status(400).json({ error: 'Invalid job ID' });
    }
    const job = jobs.get(jobId);
    if (!job) {
      return res.status(404).json({ error: 'Job not found' });
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    // Send initial snapshot
    res.write(
      `data: ${JSON.stringify({
        id: job.id,
        status: job.status,
        progress: job.progress,
        logs: job.logs,
        outputFileName: job.outputFileName,
        outputMime: job.outputMime,
        outputSizeBytes: job.outputSizeBytes,
        savedToPath: job.savedToPath,
        savedFilesCount: job.savedFilesCount,
        splitFiles: job.splitFiles,
        qualityReport: job.qualityReport,
        error: job.error,
      })}\n\n`
    );

    if (!jobSubscribers.has(jobId)) {
      jobSubscribers.set(jobId, new Set());
    }
    jobSubscribers.get(jobId)!.add(res);

    req.on('close', () => {
      jobSubscribers.get(jobId)?.delete(res);
    });
  });

  // Download or stream finished artifact
  app.get('/api/jobs/:jobId/download', (req: Request, res: Response) => {
    const jobId = String(req.params.jobId || '');
    if (!ID_REGEX.test(jobId)) {
      return res.status(400).json({ error: 'Invalid job ID' });
    }
    const job = jobs.get(jobId);
    if (!job || !job.outputPath || !fs.existsSync(job.outputPath)) {
      return res.status(404).json({ error: 'Output artifact not found' });
    }

    const inline = req.query.inline === '1';
    const asZip = req.query.asZip === '1';

    if (!inline && asZip) {
      const rawPath = String(req.query.archivePath || job.outputFileName || 'audiobook.m4b');
      const rawSegments = rawPath.split(/[/\\]+/).filter(Boolean);
      const safeSegments = rawSegments
        .filter((seg) => seg !== '.' && seg !== '..')
        .map((seg) => sanitizeBaseFilename(seg, 'item'));
      const entryPath = safeSegments.length > 0 ? safeSegments.join('/') : (job.outputFileName || 'audiobook.m4b');
      const leafName = safeSegments[safeSegments.length - 1] || 'audiobook';
      const zipDownloadName = sanitizeBaseFilename(
        `${leafName.replace(/\.[^.]+$/, '')}.zip`,
        'audiobook.zip'
      );

      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${zipDownloadName}"`);

      const archive = new ZipArchive({ zlib: { level: 5 } });
      archive.on('error', (err: Error) => {
        if (!res.headersSent) {
          res.status(500).json({ error: err.message });
        } else {
          res.destroy(err);
        }
      });
      archive.pipe(res);
      archive.file(job.outputPath, { name: entryPath });
      archive.finalize();
      return;
    }

    const requestedFilename = req.query.filename
      ? sanitizeBaseFilename(String(req.query.filename), job.outputFileName || 'output')
      : job.outputFileName
        ? sanitizeBaseFilename(job.outputFileName)
        : undefined;

    if (job.outputMime) {
      res.setHeader('Content-Type', job.outputMime);
    }
    if (!inline && requestedFilename) {
      res.setHeader('Content-Disposition', `attachment; filename="${requestedFilename}"`);
    }
    res.sendFile(job.outputPath);
  });

  // Vite dev middleware or static dist serving
  if (process.env.NODE_ENV !== 'production') {
    const disableHmr = process.env.DISABLE_HMR === 'true';
    if (disableHmr) {
      app.get('/@vite/client', (_req, res) => {
        res.type('application/javascript').send(`
const sheetsMap = new Map();
export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.type = 'text/css';
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else if (style.textContent !== content) {
    style.textContent = content;
  }
}
export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    style.remove();
    sheetsMap.delete(id);
  }
}
export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    decline() {},
    invalidate() {},
    on() {},
    off() {},
    send() {},
  };
}
export function injectQuery(url) { return url; }
export class ErrorOverlay extends HTMLElement {}
`);
      });
    }

    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : { server: httpServer },
        ws: disableHmr ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath =
      options?.staticDistDir ||
      process.env.STATIC_DIST_DIR ||
      path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distPath, 'index.html'));
    });
  }

  return new Promise((resolve) => {
    httpServer.listen(listenPort, listenHost, () => {
      const addr = httpServer.address();
      const actualPort = typeof addr === 'object' && addr ? addr.port : listenPort;
      console.log(`m4b-tool Studio listening on http://${listenHost}:${actualPort}`);
      resolve({ server: httpServer, port: actualPort });
    });
  });
}

if (process.env.NO_AUTO_START !== '1') {
  startServer().catch((err) => {
    console.error('Failed to start server:', err);
    process.exit(1);
  });
}
