import type { CliPreset } from '../types/m4b';

export const BUILT_IN_PRESETS: CliPreset[] = [
  {
    id: 'preset-ios-standard',
    name: 'Apple Books & Kindle AAC-LC 64k',
    description:
      'Balanced spoken-word stereo AAC-LC encoding with MIME-type fix for Apple Books, Pocket Casts, and Kindle.',
    subcommand: 'merge',
    isBuiltIn: true,
    mergeOptions: {
      audioCodec: 'aac',
      audioBitrate: '64k',
      audioChannels: '2',
      audioSampleRate: '44100',
      audioProfile: 'aac_lc',
      jobs: 4,
      useFilenamesAsChapters: false,
      noConversion: false,
      fixMimeType: true,
      skipCover: false,
    },
  },
  {
    id: 'preset-lossless-copy',
    name: 'Fast Stream Copy (No Re-Encode)',
    description:
      'Remuxes already-uniform AAC/M4A tracks into a single chapterized M4B without quality loss or transcoding.',
    subcommand: 'merge',
    isBuiltIn: true,
    mergeOptions: {
      audioCodec: 'copy',
      noConversion: true,
      fixMimeType: true,
      skipCover: false,
      jobs: 2,
    },
  },
  {
    id: 'preset-he-aac-compact',
    name: 'Compact Narration HE-AAC 32k Mono',
    description:
      'Ultra-compact mono speech profile using libfdk_aac and HE-AAC for long multi-day audiobooks.',
    subcommand: 'merge',
    isBuiltIn: true,
    mergeOptions: {
      audioCodec: 'libfdk_aac',
      audioBitrate: '32k',
      audioChannels: '1',
      audioSampleRate: '22050',
      audioProfile: 'aac_he',
      jobs: 4,
      noConversion: false,
      fixMimeType: true,
    },
  },
  {
    id: 'preset-split-mp3',
    name: 'Split M4B to Portable MP3 Chapters',
    description:
      'Extracts every chapter from a compiled M4B into numbered 128k MP3 tracks for legacy players.',
    subcommand: 'split',
    isBuiltIn: true,
    mergeOptions: {},
    splitOptions: {
      audioCodec: 'libmp3lame',
      audioBitrate: '128k',
      chapterPattern: '%n - %t',
      noConversion: false,
    },
  },
];
