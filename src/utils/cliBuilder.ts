import type {
  ChaptersOptions,
  ChapterItem,
  MergeOptions,
  MetadataFields,
  SplitOptions,
  Subcommand,
} from '../types/m4b';

function quoteArg(value: string): string {
  if (!value) return '""';
  if (/^[a-zA-Z0-9_./:=+-]+$/.test(value)) {
    return value;
  }
  return `"${value.replace(/(["\\$`])/g, '\\$1')}"`;
}

export function formatTimestamp(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const totalMs = Math.round(safe * 1000);
  const ms = totalMs % 1000;
  const totalSec = Math.floor(totalMs / 1000);
  const s = totalSec % 60;
  const totalMin = Math.floor(totalSec / 60);
  const m = totalMin % 60;
  const h = Math.floor(totalMin / 60);

  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(ms).padStart(3, '0')}`;
}

export function formatShortDuration(seconds: number): string {
  const safe = Math.max(0, Math.round(Number.isFinite(seconds) ? seconds : 0));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function parseTimestamp(str: string): number | null {
  const trimmed = str.trim();
  const match = trimmed.match(/^(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:\.(\d{1,3}))?$/);
  if (!match) return null;
  const hours = match[1] ? Number(match[1]) : 0;
  const mins = Number(match[2]);
  const secs = Number(match[3]);
  const msStr = (match[4] || '0').padEnd(3, '0');
  const ms = Number(msStr);
  if (mins >= 60 || secs >= 60) return null;
  return hours * 3600 + mins * 60 + secs + ms / 1000;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB'];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const val = bytes / Math.pow(1024, idx);
  return `${val >= 100 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

export function exportChaptersTxt(chapters: ChapterItem[]): string {
  return chapters
    .map((ch) => `${formatTimestamp(ch.startSec)} ${ch.title || 'Untitled Chapter'}`)
    .join('\n');
}

export function parseChaptersTxt(raw: string, totalDurationSec: number): ChapterItem[] {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const parsed: { startSec: number; title: string }[] = [];
  for (const line of lines) {
    const match = line.match(/^(\d{1,3}:\d{2}(?::\d{2})?(?:\.\d{1,3})?)\s+(.+)$/);
    if (!match) continue;
    const startSec = parseTimestamp(match[1]);
    if (startSec !== null) {
      parsed.push({ startSec, title: match[2].trim() });
    }
  }

  parsed.sort((a, b) => a.startSec - b.startSec);

  return parsed.map((item, idx) => {
    const nextStart = parsed[idx + 1]?.startSec;
    const endSec =
      nextStart !== undefined
        ? Math.max(item.startSec, nextStart)
        : Math.max(item.startSec + 1, totalDurationSec || item.startSec + 10);
    return {
      id: `ch-${idx + 1}-${Date.now()}`,
      startSec: item.startSec,
      endSec,
      title: item.title,
    };
  });
}

export function sanitizePathSegment(value: string): string {
  return String(value || '')
    .replace(/[<>:"/\\|?*\x00-\x1f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const naturalCollator = new Intl.Collator(undefined, {
  numeric: true,
  sensitivity: 'base',
});

export function naturalCompareNames(a: string, b: string): number {
  return naturalCollator.compare(a, b);
}

export function formatDefaultOutputPath(
  metadata: MetadataFields,
  extension = '.m4b'
): string {
  const isManual = metadata.tagMapping === 'manual';
  const author =
    sanitizePathSegment(
      isManual
        ? metadata.albumArtist || metadata.artist || metadata.author
        : metadata.author || metadata.albumArtist || metadata.artist
    ) || 'Unknown Author';
  const title =
    sanitizePathSegment(
      isManual ? metadata.name || metadata.album : metadata.name || metadata.album
    ) || 'Untitled Audiobook';
  const year = sanitizePathSegment(metadata.year);
  const narrator = sanitizePathSegment(
    isManual ? metadata.writer || metadata.narrator : metadata.narrator || metadata.writer
  );

  const yearPart = year ? ` (${year})` : '';
  const narratorPart = narrator ? ` (${narrator})` : '';
  const cleanExt = extension.startsWith('.') ? extension : `.${extension}`;
  const fileBase = `${title} - ${author}${yearPart}${narratorPart}${cleanExt}`;

  return `${author}/${title}/${fileBase}`;
}

export function resolveCreditTags(metadata: MetadataFields): {
  artist: string;
  albumArtist: string;
  writer: string;
} {
  if (metadata.tagMapping === 'plex') {
    return {
      artist: metadata.narrator,
      albumArtist: metadata.author,
      writer: metadata.author,
    };
  }
  if (metadata.tagMapping === 'manual') {
    return {
      artist: metadata.artist,
      albumArtist: metadata.albumArtist,
      writer: metadata.writer,
    };
  }
  // Default: 'apple' (Apple Books / Audiobookshelf)
  return {
    artist: metadata.author,
    albumArtist: metadata.author,
    writer: metadata.narrator,
  };
}

export function buildM4bToolCommand(params: {
  subcommand: Subcommand;
  mergeOptions: MergeOptions;
  metadata: MetadataFields;
  splitOptions: SplitOptions;
  chaptersOptions: ChaptersOptions;
  hasCover: boolean;
  sourceFileName?: string;
  dockerMode: boolean;
}): string {
  const {
    subcommand,
    mergeOptions,
    metadata,
    splitOptions,
    chaptersOptions,
    hasCover,
    sourceFileName,
    dockerMode,
  } = params;

  const args: string[] = [];

  if (subcommand === 'merge' || subcommand === 'presets') {
    args.push('merge');
    args.push(quoteArg(mergeOptions.inputPath || './input_tracks'));
    args.push(`--output-file=${quoteArg(mergeOptions.outputFile || 'audiobook.m4b')}`);

    if (mergeOptions.noConversion || mergeOptions.audioCodec === 'copy') {
      args.push('--no-conversion');
    } else {
      args.push(`--audio-codec=${mergeOptions.audioCodec}`);
      if (mergeOptions.audioBitrate) args.push(`--audio-bitrate=${mergeOptions.audioBitrate}`);
      if (mergeOptions.audioChannels) args.push(`--audio-channels=${mergeOptions.audioChannels}`);
      if (mergeOptions.audioSampleRate) args.push(`--audio-samplerate=${mergeOptions.audioSampleRate}`);
      if (mergeOptions.audioProfile) args.push(`--audio-profile=${mergeOptions.audioProfile}`);
    }

    if (mergeOptions.jobs > 1) args.push(`--jobs=${mergeOptions.jobs}`);
    if (mergeOptions.useFilenamesAsChapters) args.push('--use-filenames-as-chapters');
    if (mergeOptions.fixMimeType) args.push('--fix-mime-type');
    if (mergeOptions.skipCover) args.push('--skip-cover');
    else if (hasCover) args.push('--cover=cover.jpg');
    if (mergeOptions.adjustBySilence) args.push('--adjust-by-silence');
    if (mergeOptions.force) args.push('--force');
    if (mergeOptions.verbosity) args.push(mergeOptions.verbosity);

    const credits = resolveCreditTags(metadata);
    const effectiveAlbum =
      metadata.tagMapping === 'manual'
        ? metadata.album || metadata.name
        : metadata.name || metadata.album;
    if (metadata.name) args.push(`--name=${quoteArg(metadata.name)}`);
    if (credits.artist) args.push(`--artist=${quoteArg(credits.artist)}`);
    if (effectiveAlbum) args.push(`--album=${quoteArg(effectiveAlbum)}`);
    if (credits.albumArtist) args.push(`--albumartist=${quoteArg(credits.albumArtist)}`);
    if (credits.writer) args.push(`--writer=${quoteArg(credits.writer)}`);
    if (metadata.genre) args.push(`--genre=${quoteArg(metadata.genre)}`);
    if (metadata.year) args.push(`--year=${quoteArg(metadata.year)}`);
    if (metadata.series) args.push(`--series=${quoteArg(metadata.series)}`);
    if (metadata.seriesPart) args.push(`--series-part=${quoteArg(metadata.seriesPart)}`);
    if (metadata.comment) args.push(`--comment=${quoteArg(metadata.comment)}`);
  } else if (subcommand === 'split') {
    args.push('split');
    args.push(quoteArg(sourceFileName || 'audiobook.m4b'));
    args.push(`--output-dir=${quoteArg(splitOptions.outputDir || './split_chapters')}`);
    if (splitOptions.chapterPattern) {
      args.push(`--filename-template=${quoteArg(splitOptions.chapterPattern)}`);
    }
    if (splitOptions.noConversion || splitOptions.audioCodec === 'copy') {
      args.push('--no-conversion');
    } else {
      args.push(`--audio-codec=${splitOptions.audioCodec}`);
      if (splitOptions.audioBitrate) args.push(`--audio-bitrate=${splitOptions.audioBitrate}`);
    }
    if (splitOptions.useExistingChaptersFile) {
      args.push('--use-existing-chapters-file');
    }
    if (splitOptions.fixedLengthSec > 0) {
      args.push(`--fixed-length=${splitOptions.fixedLengthSec}`);
    }
  } else if (subcommand === 'chapters') {
    args.push('chapters');
    args.push(quoteArg(sourceFileName || 'audiobook.m4b'));
    if (chaptersOptions.adjustBySilence) args.push('--adjust-by-silence');
    if (chaptersOptions.silenceMinLength) {
      args.push(`--silence-min-length=${chaptersOptions.silenceMinLength}`);
    }
    if (chaptersOptions.maxChapterLength) {
      args.push(`--max-chapter-length=${chaptersOptions.maxChapterLength}`);
    }
    if (chaptersOptions.desiredChapterLength) {
      args.push(`--desired-chapter-length=${chaptersOptions.desiredChapterLength}`);
    }
    if (chaptersOptions.noChapterReEncode) {
      args.push('--no-chapter-re-encode');
    }
  }

  const cmdPrefix = dockerMode
    ? 'docker run -it --rm -v "$(pwd)":/mnt sandreas/m4b-tool'
    : 'm4b-tool';

  return `${cmdPrefix} ${args.join(' ')}`;
}
