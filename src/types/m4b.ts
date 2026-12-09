export type Subcommand = 'merge' | 'split' | 'chapters' | 'presets';

export interface ChapterItem {
  id: string;
  startSec: number;
  endSec: number;
  title: string;
}

export interface AudioTrack {
  id: string;
  originalName: string;
  storedName: string;
  sizeBytes: number;
  durationSec: number;
  codec: string;
  bitrateKbps: number;
  sampleRate: number;
  channels: number;
  chapterTitle: string;
  tags: {
    title?: string;
    artist?: string;
    album?: string;
    albumArtist?: string;
    writer?: string;
    genre?: string;
    year?: string;
    series?: string;
    seriesPart?: string;
    comment?: string;
  };
  embeddedChapters: ChapterItem[];
}

export interface MergeOptions {
  inputPath: string;
  outputFile: string;
  audioCodec: 'aac' | 'libfdk_aac' | 'copy';
  audioBitrate: '32k' | '48k' | '64k' | '96k' | '128k' | '192k' | '256k';
  audioChannels: '' | '1' | '2';
  audioSampleRate: '' | '22050' | '44100' | '48000';
  audioProfile: '' | 'aac_lc' | 'aac_he' | 'aac_he_v2';
  jobs: number;
  useFilenamesAsChapters: boolean;
  noConversion: boolean;
  fixMimeType: boolean;
  skipCover: boolean;
  adjustBySilence: boolean;
  force: boolean;
  verbosity: '' | '-v' | '-vv' | '-vvv';
  normalizeLoudness?: boolean;
}

export type TagMappingMode = 'apple' | 'plex' | 'manual';

export interface MetadataFields {
  name: string;
  author: string;
  narrator: string;
  tagMapping: TagMappingMode;
  artist: string;
  album: string;
  albumArtist: string;
  writer: string;
  genre: string;
  year: string;
  series: string;
  seriesPart: string;
  comment: string;
}

export interface SplitOptions {
  sourceTrackId: string;
  outputDir: string;
  chapterPattern: string;
  audioCodec: 'copy' | 'aac' | 'libmp3lame' | 'flac';
  audioBitrate: '64k' | '96k' | '128k' | '192k' | '256k';
  useExistingChaptersFile: boolean;
  noConversion: boolean;
  fixedLengthSec: number;
}

export interface ChaptersOptions {
  sourceTrackId: string;
  adjustBySilence: boolean;
  maxChapterLength: string;
  desiredChapterLength: string;
  silenceMinLength: string;
  noChapterReEncode: boolean;
  outputFile: string;
}

export interface CliPreset {
  id: string;
  name: string;
  description: string;
  subcommand: 'merge' | 'split' | 'chapters';
  mergeOptions: Partial<MergeOptions>;
  metadata?: Partial<MetadataFields>;
  splitOptions?: Partial<SplitOptions>;
  isBuiltIn?: boolean;
}

export interface QualityCheckItem {
  label: string;
  status: 'pass' | 'warn' | 'fail';
  detail: string;
}

export interface QualityCheckReport {
  overall: 'pass' | 'warn' | 'fail';
  durationSec: number;
  expectedDurationSec?: number;
  codec: string;
  bitrateKbps: number;
  sampleRate: number;
  channels: number;
  chapterCount: number;
  expectedChapterCount?: number;
  hasCoverStream: boolean;
  decodeErrors: number;
  checks: QualityCheckItem[];
}

export interface JobRecord {
  id: string;
  status: 'queued' | 'running' | 'completed' | 'failed';
  subcommand: 'merge' | 'split' | 'chapters';
  logs: string[];
  progress: number;
  outputFileName?: string;
  outputMime?: string;
  outputSizeBytes?: number;
  savedToPath?: string;
  savedFilesCount?: number;
  splitFiles?: { name: string; sizeBytes: number }[];
  qualityReport?: QualityCheckReport;
  createdAt: number;
  error?: string;
}

export interface ServerCapabilities {
  ffmpegVersion: string;
  ffprobeAvailable: boolean;
  nativeM4bToolInstalled: boolean;
  supportedEncoders: string[];
  defaultMasterOutputDir?: string;
}
