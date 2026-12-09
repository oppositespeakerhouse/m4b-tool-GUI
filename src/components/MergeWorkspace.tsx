import { ImagePlus, X } from 'lucide-react';
import { useRef } from 'react';
import type { AudioTrack, MergeOptions, MetadataFields, TagMappingMode } from '../types/m4b';
import { formatShortDuration, formatTimestamp, resolveCreditTags } from '../utils/cliBuilder';

interface MergeWorkspaceProps {
  tracks: AudioTrack[];
  mergeOptions: MergeOptions;
  metadata: MetadataFields;
  coverUrl: string | null;
  masterOutputDir?: string;
  isOutputCustom?: boolean;
  onResetOutputDefault?: () => void;
  onChangeMergeOptions: (patch: Partial<MergeOptions>) => void;
  onChangeMetadata: (patch: Partial<MetadataFields>) => void;
  onUpdateTrackChapterTitle: (trackId: string, title: string) => void;
  onUploadCover: (file: File) => void;
  onClearCover: () => void;
}

export function MergeWorkspace({
  tracks,
  mergeOptions,
  metadata,
  coverUrl,
  masterOutputDir,
  isOutputCustom,
  onResetOutputDefault,
  onChangeMergeOptions,
  onChangeMetadata,
  onUpdateTrackChapterTitle,
  onUploadCover,
  onClearCover,
}: MergeWorkspaceProps) {
  const coverInputRef = useRef<HTMLInputElement>(null);

  const lossyBitrates = tracks
    .filter(
      (t) =>
        t.bitrateKbps > 0 &&
        !['flac', 'alac', 'pcm_s16le', 'wav'].includes(t.codec.toLowerCase())
    )
    .map((t) => t.bitrateKbps);
  const maxSourceLossyKbps = lossyBitrates.length > 0 ? Math.max(...lossyBitrates) : 0;
  const targetKbps = parseInt(mergeOptions.audioBitrate, 10) || 64;
  const showBitrateWarning =
    !mergeOptions.noConversion &&
    mergeOptions.audioCodec !== 'copy' &&
    maxSourceLossyKbps > 0 &&
    targetKbps > Math.round(maxSourceLossyKbps * 1.4);

  let runningSec = 0;
  const chapterRows = tracks.map((t, idx) => {
    const startSec = runningSec;
    runningSec += t.durationSec;
    const displayTitle = mergeOptions.useFilenamesAsChapters
      ? t.originalName.replace(/\.[^.]+$/, '')
      : t.chapterTitle;
    return { track: t, idx, startSec, displayTitle };
  });

  return (
    <div className="space-y-6">
      {/* Section 1: Track Queue & Chapter Mapping */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Chapter Sequence Mapping
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Each queued audio track becomes a chapter marker in the compiled M4B container.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={mergeOptions.useFilenamesAsChapters}
              onChange={(e) =>
                onChangeMergeOptions({ useFilenamesAsChapters: e.target.checked })
              }
              className="rounded border-slate-300 text-amber-700 focus:ring-amber-600"
            />
            <span>Use filenames as chapter titles</span>
          </label>
        </div>

        {tracks.length === 0 ? (
          <div className="px-5 py-10 text-center text-xs text-slate-500">
            Queue audio tracks in the sidebar or click Load Demo Audiobook to preview chapter offsets.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 pl-5 pr-3 w-12">#</th>
                  <th className="py-2.5 px-3">Source File</th>
                  <th className="py-2.5 px-3 min-w-[220px]">Chapter Title</th>
                  <th className="py-2.5 px-3 text-right">Start Offset</th>
                  <th className="py-2.5 pl-3 pr-5 text-right">Duration</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {chapterRows.map(({ track, idx, startSec, displayTitle }) => (
                  <tr key={track.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-2 pl-5 pr-3 font-mono text-slate-400 tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </td>
                    <td className="py-2 px-3 text-slate-600 max-w-[220px] truncate" title={track.originalName}>
                      {track.originalName}
                    </td>
                    <td className="py-1.5 px-3">
                      <input
                        type="text"
                        value={displayTitle}
                        disabled={mergeOptions.useFilenamesAsChapters}
                        onChange={(e) => onUpdateTrackChapterTitle(track.id, e.target.value)}
                        aria-label={`Chapter title for ${track.originalName}`}
                        className="w-full px-2.5 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-md focus:outline-none focus:border-amber-600 disabled:bg-slate-50 disabled:text-slate-500"
                      />
                    </td>
                    <td className="py-2 px-3 text-right font-mono text-slate-500 tabular-nums">
                      {formatTimestamp(startSec)}
                    </td>
                    <td className="py-2 pl-3 pr-5 text-right font-mono text-slate-700 tabular-nums">
                      {formatShortDuration(track.durationSec)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Section 2: Book Metadata & Book Cover + Audio Encoding */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        {/* Book Metadata & Book Cover */}
        <section className="xl:col-span-7 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Book Metadata & Book Cover
            </h2>

            <div
              role="group"
              aria-label="Author and Narrator tag mapping convention"
              className="inline-flex items-center gap-0.5 p-0.5 bg-slate-100 rounded-lg"
            >
              {(
                [
                  { id: 'apple', label: 'Apple Books / ABS' },
                  { id: 'plex', label: 'Plex' },
                  { id: 'manual', label: 'Manual Tags' },
                ] as { id: TagMappingMode; label: string }[]
              ).map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  onClick={() => {
                    if (mode.id === 'manual' && metadata.tagMapping !== 'manual') {
                      const resolved = resolveCreditTags(metadata);
                      onChangeMetadata({
                        tagMapping: 'manual',
                        album: metadata.album || metadata.name,
                        artist: resolved.artist,
                        albumArtist: resolved.albumArtist,
                        writer: resolved.writer,
                      });
                    } else {
                      onChangeMetadata({ tagMapping: mode.id });
                    }
                  }}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    metadata.tagMapping === mode.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {mode.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-5">
            {/* Book Cover Slot */}
            <div className="w-full sm:w-40 shrink-0">
              <input
                ref={coverInputRef}
                type="file"
                accept=".jpg,.jpeg,.png,.webp"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    onUploadCover(file);
                    e.target.value = '';
                  }
                }}
              />
              <div className="relative aspect-square rounded-lg border border-slate-200 bg-slate-100 overflow-hidden flex items-center justify-center">
                {coverUrl && !mergeOptions.skipCover ? (
                  <>
                    <img
                      src={coverUrl}
                      alt={metadata.name ? `${metadata.name} book cover` : 'Audiobook book cover'}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={onClearCover}
                      aria-label="Remove book cover"
                      className="absolute top-2 right-2 w-7 h-7 rounded-md bg-slate-900/75 text-white hover:bg-slate-900 flex items-center justify-center cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </>
                ) : (
                  <div className="p-3 text-center">
                    <ImagePlus className="w-6 h-6 text-slate-400 mx-auto mb-1.5" aria-hidden="true" />
                    <p className="text-[11px] text-slate-500">
                      {mergeOptions.skipCover ? 'Book cover skipped' : 'No book cover'}
                    </p>
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => coverInputRef.current?.click()}
                disabled={mergeOptions.skipCover}
                className="mt-2.5 w-full py-1.5 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                Choose Book Cover
              </button>
            </div>

            {/* Metadata Inputs */}
            <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className={metadata.tagMapping === 'manual' ? '' : 'sm:col-span-2'}>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Title <span className="font-mono text-[11px] text-slate-400">--name</span>
                </label>
                <input
                  type="text"
                  value={metadata.name}
                  onChange={(e) => onChangeMetadata({ name: e.target.value })}
                  placeholder="The Sound of Time"
                  className="w-full px-3 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-amber-600"
                />
              </div>

              {metadata.tagMapping === 'manual' ? (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Album <span className="font-mono text-[11px] text-slate-400">--album</span>
                    </label>
                    <input
                      type="text"
                      value={metadata.album}
                      onChange={(e) => onChangeMetadata({ album: e.target.value })}
                      placeholder="The Sound of Time"
                      className="w-full px-3 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-amber-600"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Artist <span className="font-mono text-[11px] text-slate-400">--artist</span>
                    </label>
                    <input
                      type="text"
                      value={metadata.artist}
                      onChange={(e) => onChangeMetadata({ artist: e.target.value })}
                      placeholder="Author or Narrator"
                      className="w-full px-3 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-amber-600"
                    />
                    <p className="mt-1 text-[11px] text-slate-500">
                      MP4 ©ART · Author in Apple Books, Narrator in Plex
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Narrator <span className="font-mono text-[11px] text-slate-400">--writer</span>
                    </label>
                    <input
                      type="text"
                      value={metadata.writer}
                      onChange={(e) => onChangeMetadata({ writer: e.target.value })}
                      placeholder="Julian Mercer"
                      className="w-full px-3 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-amber-600"
                    />
                    <p className="mt-1 text-[11px] text-slate-500">
                      MP4 ©wrt · Read as Narrator by Apple Books & ABS
                    </p>
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Album Artist <span className="font-mono text-[11px] text-slate-400">--albumartist</span>
                    </label>
                    <input
                      type="text"
                      value={metadata.albumArtist}
                      onChange={(e) => onChangeMetadata({ albumArtist: e.target.value })}
                      placeholder="Book Author (for library grouping)"
                      className="w-full px-3 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-amber-600"
                    />
                    <p className="mt-1 text-[11px] text-slate-500">
                      MP4 aART · Used by Plex & library managers to group books by Author
                    </p>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Author <span className="text-[11px] font-normal text-slate-400">Book writer</span>
                    </label>
                    <input
                      type="text"
                      value={metadata.author}
                      onChange={(e) => onChangeMetadata({ author: e.target.value })}
                      placeholder="Dr. Alistair Vance"
                      className="w-full px-3 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-amber-600"
                    />
                    <p className="mt-1 text-[11px] text-slate-500 font-mono">
                      {metadata.tagMapping === 'apple'
                        ? 'Maps to --artist & --albumartist'
                        : 'Maps to --albumartist & --writer'}
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Narrator <span className="text-[11px] font-normal text-slate-400">Voice / reader</span>
                    </label>
                    <input
                      type="text"
                      value={metadata.narrator}
                      onChange={(e) => onChangeMetadata({ narrator: e.target.value })}
                      placeholder="Julian Mercer"
                      className="w-full px-3 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-amber-600"
                    />
                    <p className="mt-1 text-[11px] text-slate-500 font-mono">
                      {metadata.tagMapping === 'apple'
                        ? 'Maps to --writer (Narrator)'
                        : 'Maps to --artist'}
                    </p>
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Genre <span className="font-mono text-[11px] text-slate-400">--genre</span>
                </label>
                <input
                  type="text"
                  value={metadata.genre}
                  onChange={(e) => onChangeMetadata({ genre: e.target.value })}
                  placeholder="Audiobook"
                  className="w-full px-3 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-amber-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Year <span className="font-mono text-[11px] text-slate-400">--year</span>
                </label>
                <input
                  type="text"
                  value={metadata.year}
                  onChange={(e) => onChangeMetadata({ year: e.target.value })}
                  placeholder="2026"
                  className="w-full px-3 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-amber-600 font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Series <span className="font-mono text-[11px] text-slate-400">--series</span>
                </label>
                <input
                  type="text"
                  value={metadata.series}
                  onChange={(e) => onChangeMetadata({ series: e.target.value })}
                  placeholder="Series title"
                  className="w-full px-3 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-amber-600"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Series Part <span className="font-mono text-[11px] text-slate-400">--series-part</span>
                </label>
                <input
                  type="text"
                  value={metadata.seriesPart}
                  onChange={(e) => onChangeMetadata({ seriesPart: e.target.value })}
                  placeholder="1"
                  className="w-full px-3 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-amber-600 font-mono"
                />
              </div>
            </div>
          </div>
        </section>

        {/* Audio Encoding & CLI Flags */}
        <section className="xl:col-span-5 bg-white border border-slate-200 rounded-xl p-5 flex flex-col">
          <h2 className="font-display text-sm font-semibold text-slate-900 mb-4">
            Encoding & Merge Options
          </h2>

          <div className="space-y-3.5">
            <div>
              <div className="flex items-center justify-between gap-2 mb-1">
                <label className="block text-xs font-medium text-slate-700">
                  Output File <span className="font-mono text-[11px] text-slate-400">--output-file</span>
                </label>
                {isOutputCustom && onResetOutputDefault && (
                  <button
                    type="button"
                    onClick={onResetOutputDefault}
                    className="text-[11px] font-medium text-amber-700 hover:text-amber-800 cursor-pointer"
                  >
                    Use default pattern
                  </button>
                )}
              </div>
              <input
                type="text"
                value={mergeOptions.outputFile}
                onChange={(e) => onChangeMergeOptions({ outputFile: e.target.value })}
                placeholder="Author/Book Title/Book Title - Author (Year) (Narrator).m4b"
                className="w-full px-3 py-1.5 text-xs font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-amber-600"
              />
              {masterOutputDir ? (
                <p className="mt-1 text-[11px] text-emerald-700 font-mono truncate" title={`${masterOutputDir}/${mergeOptions.outputFile}`}>
                  Auto-saves into Master Folder: {masterOutputDir}
                </p>
              ) : !isOutputCustom ? (
                <p className="mt-1 text-[11px] text-slate-500">
                  Auto-synced from Book Metadata & Book Cover
                </p>
              ) : null}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Audio Codec
                </label>
                <select
                  value={mergeOptions.audioCodec}
                  onChange={(e) =>
                    onChangeMergeOptions({
                      audioCodec: e.target.value as MergeOptions['audioCodec'],
                      noConversion: e.target.value === 'copy',
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-amber-600"
                >
                  <option value="aac">aac (FFmpeg native)</option>
                  <option value="libfdk_aac">libfdk_aac (FDK)</option>
                  <option value="copy">copy (No conversion)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Bitrate
                </label>
                <select
                  value={mergeOptions.audioBitrate}
                  disabled={mergeOptions.noConversion || mergeOptions.audioCodec === 'copy'}
                  onChange={(e) =>
                    onChangeMergeOptions({
                      audioBitrate: e.target.value as MergeOptions['audioBitrate'],
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-amber-600 disabled:bg-slate-50 disabled:text-slate-400"
                >
                  <option value="32k">32k</option>
                  <option value="48k">48k</option>
                  <option value="64k">64k</option>
                  <option value="96k">96k</option>
                  <option value="128k">128k</option>
                  <option value="192k">192k</option>
                  <option value="256k">256k</option>
                </select>
                {showBitrateWarning && (
                  <p className="mt-1 text-[11px] text-amber-700">
                    Sources max {maxSourceLossyKbps}k; higher bitrate adds size without improving audio.
                  </p>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Channels
                </label>
                <select
                  value={mergeOptions.audioChannels}
                  disabled={mergeOptions.noConversion || mergeOptions.audioCodec === 'copy'}
                  onChange={(e) =>
                    onChangeMergeOptions({
                      audioChannels: e.target.value as MergeOptions['audioChannels'],
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-amber-600 disabled:bg-slate-50 disabled:text-slate-400"
                >
                  <option value="">Auto (preserve)</option>
                  <option value="1">1 (Mono)</option>
                  <option value="2">2 (Stereo)</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Sample Rate
                </label>
                <select
                  value={mergeOptions.audioSampleRate}
                  disabled={mergeOptions.noConversion || mergeOptions.audioCodec === 'copy'}
                  onChange={(e) =>
                    onChangeMergeOptions({
                      audioSampleRate: e.target.value as MergeOptions['audioSampleRate'],
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-amber-600 disabled:bg-slate-50 disabled:text-slate-400"
                >
                  <option value="">Auto</option>
                  <option value="22050">22050 Hz</option>
                  <option value="44100">44100 Hz</option>
                  <option value="48000">48000 Hz</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  AAC Profile
                </label>
                <select
                  value={mergeOptions.audioProfile}
                  disabled={mergeOptions.noConversion || mergeOptions.audioCodec === 'copy'}
                  onChange={(e) =>
                    onChangeMergeOptions({
                      audioProfile: e.target.value as MergeOptions['audioProfile'],
                    })
                  }
                  className="w-full px-2.5 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-amber-600 disabled:bg-slate-50 disabled:text-slate-400"
                >
                  <option value="">Default</option>
                  <option value="aac_lc">aac_lc</option>
                  <option value="aac_he">aac_he</option>
                  <option value="aac_he_v2">aac_he_v2</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Jobs <span className="font-mono text-[11px] text-slate-400">--jobs</span>
                </label>
                <input
                  type="number"
                  min={1}
                  max={16}
                  value={mergeOptions.jobs}
                  onChange={(e) =>
                    onChangeMergeOptions({
                      jobs: Math.max(1, Math.min(16, Number(e.target.value) || 1)),
                    })
                  }
                  className="w-full px-3 py-1.5 text-xs font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-amber-600"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 grid grid-cols-2 gap-y-2 gap-x-3 text-xs text-slate-700">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={mergeOptions.noConversion}
                  onChange={(e) => onChangeMergeOptions({ noConversion: e.target.checked })}
                  className="rounded border-slate-300 text-amber-700 focus:ring-amber-600"
                />
                <span className="font-mono text-[11px]">--no-conversion</span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={mergeOptions.fixMimeType}
                  onChange={(e) => onChangeMergeOptions({ fixMimeType: e.target.checked })}
                  className="rounded border-slate-300 text-amber-700 focus:ring-amber-600"
                />
                <span className="font-mono text-[11px]">--fix-mime-type</span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={mergeOptions.skipCover}
                  onChange={(e) => onChangeMergeOptions({ skipCover: e.target.checked })}
                  className="rounded border-slate-300 text-amber-700 focus:ring-amber-600"
                />
                <span className="font-mono text-[11px]">--skip-cover</span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={mergeOptions.adjustBySilence}
                  onChange={(e) => onChangeMergeOptions({ adjustBySilence: e.target.checked })}
                  className="rounded border-slate-300 text-amber-700 focus:ring-amber-600"
                />
                <span className="font-mono text-[11px]">--adjust-by-silence</span>
              </label>

              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={mergeOptions.force}
                  onChange={(e) => onChangeMergeOptions({ force: e.target.checked })}
                  className="rounded border-slate-300 text-amber-700 focus:ring-amber-600"
                />
                <span className="font-mono text-[11px]">--force</span>
              </label>

              <label
                className="inline-flex items-center gap-2 cursor-pointer col-span-2"
                title="Levels track-to-track spoken word loudness to -16 LUFS during encoding"
              >
                <input
                  type="checkbox"
                  checked={Boolean(mergeOptions.normalizeLoudness)}
                  disabled={mergeOptions.noConversion || mergeOptions.audioCodec === 'copy'}
                  onChange={(e) =>
                    onChangeMergeOptions({ normalizeLoudness: e.target.checked })
                  }
                  className="rounded border-slate-300 text-amber-700 focus:ring-amber-600 disabled:opacity-50"
                />
                <span className="text-xs text-slate-700">
                  Normalize spoken loudness <span className="font-mono text-[11px] text-slate-400">(-16 LUFS)</span>
                </span>
              </label>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
