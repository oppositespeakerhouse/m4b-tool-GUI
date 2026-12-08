import type { AudioTrack, ChapterItem, SplitOptions } from '../types/m4b';
import { formatShortDuration, formatTimestamp } from '../utils/cliBuilder';

interface SplitWorkspaceProps {
  tracks: AudioTrack[];
  chapters: ChapterItem[];
  splitOptions: SplitOptions;
  onChangeSplitOptions: (patch: Partial<SplitOptions>) => void;
}

export function SplitWorkspace({
  tracks,
  chapters,
  splitOptions,
  onChangeSplitOptions,
}: SplitWorkspaceProps) {
  const sourceTrack =
    tracks.find((t) => t.id === splitOptions.sourceTrackId) || tracks[0] || null;

  const activeChapters: ChapterItem[] = (() => {
    if (splitOptions.fixedLengthSec > 0 && sourceTrack) {
      const step = Math.max(2, Math.floor(splitOptions.fixedLengthSec));
      const list: ChapterItem[] = [];
      let idx = 1;
      for (let s = 0; s < sourceTrack.durationSec; s += step) {
        list.push({
          id: `fix-${idx}`,
          startSec: s,
          endSec: Math.min(sourceTrack.durationSec, s + step),
          title: `Part ${String(idx).padStart(2, '0')}`,
        });
        idx++;
      }
      return list;
    }
    if (sourceTrack?.embeddedChapters && sourceTrack.embeddedChapters.length > 0) {
      return sourceTrack.embeddedChapters;
    }
    return chapters;
  })();

  const ext =
    splitOptions.noConversion || splitOptions.audioCodec === 'copy'
      ? sourceTrack
        ? `.${sourceTrack.originalName.split('.').pop() || 'm4a'}`
        : '.m4a'
      : splitOptions.audioCodec === 'libmp3lame'
        ? '.mp3'
        : splitOptions.audioCodec === 'flac'
          ? '.flac'
          : '.m4a';

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <h2 className="font-display text-sm font-semibold text-slate-900 mb-1">
          Split Audiobook Configuration
        </h2>
        <p className="text-xs text-slate-500 mb-5">
          Extract chapters from a single `.m4b` or audio file into individual numbered tracks packaged as a ZIP archive.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Source Audiobook File
            </label>
            <select
              value={sourceTrack?.id || ''}
              onChange={(e) => onChangeSplitOptions({ sourceTrackId: e.target.value })}
              className="w-full px-3 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-amber-600"
            >
              {tracks.length === 0 ? (
                <option value="">No tracks uploaded</option>
              ) : (
                tracks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.originalName} ({formatShortDuration(t.durationSec)})
                  </option>
                ))
              )}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Filename Template <span className="font-mono text-[11px] text-slate-400">--filename-template</span>
            </label>
            <input
              type="text"
              value={splitOptions.chapterPattern}
              onChange={(e) => onChangeSplitOptions({ chapterPattern: e.target.value })}
              placeholder="%n - %t"
              className="w-full px-3 py-1.5 text-xs font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-amber-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Output Directory (CLI) <span className="font-mono text-[11px] text-slate-400">--output-dir</span>
            </label>
            <input
              type="text"
              value={splitOptions.outputDir}
              onChange={(e) => onChangeSplitOptions({ outputDir: e.target.value })}
              placeholder="./split_chapters"
              className="w-full px-3 py-1.5 text-xs font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-amber-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Target Codec <span className="font-mono text-[11px] text-slate-400">--audio-codec</span>
            </label>
            <select
              value={splitOptions.audioCodec}
              onChange={(e) =>
                onChangeSplitOptions({
                  audioCodec: e.target.value as SplitOptions['audioCodec'],
                  noConversion: e.target.value === 'copy',
                })
              }
              className="w-full px-3 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-amber-600"
            >
              <option value="copy">copy (Fast lossless cut)</option>
              <option value="libmp3lame">libmp3lame (MP3)</option>
              <option value="aac">aac (M4A)</option>
              <option value="flac">flac (Lossless)</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Bitrate
            </label>
            <select
              value={splitOptions.audioBitrate}
              disabled={
                splitOptions.noConversion ||
                splitOptions.audioCodec === 'copy' ||
                splitOptions.audioCodec === 'flac'
              }
              onChange={(e) =>
                onChangeSplitOptions({
                  audioBitrate: e.target.value as SplitOptions['audioBitrate'],
                })
              }
              className="w-full px-3 py-1.5 text-xs font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-amber-600 disabled:bg-slate-50 disabled:text-slate-400"
            >
              <option value="64k">64k</option>
              <option value="96k">96k</option>
              <option value="128k">128k</option>
              <option value="192k">192k</option>
              <option value="256k">256k</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Fixed Segment Length (sec, 0 = use chapters)
            </label>
            <input
              type="number"
              min={0}
              step={1}
              value={splitOptions.fixedLengthSec}
              onChange={(e) =>
                onChangeSplitOptions({
                  fixedLengthSec: Math.max(0, Number(e.target.value) || 0),
                })
              }
              className="w-full px-3 py-1.5 text-xs font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-amber-600"
            />
          </div>
        </div>

        <div className="mt-4 pt-4 border-t border-slate-100 flex flex-wrap items-center gap-6 text-xs text-slate-700">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={splitOptions.useExistingChaptersFile}
              onChange={(e) =>
                onChangeSplitOptions({ useExistingChaptersFile: e.target.checked })
              }
              className="rounded border-slate-300 text-amber-700 focus:ring-amber-600"
            />
            <span className="font-mono text-[11px]">--use-existing-chapters-file</span>
          </label>

          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={splitOptions.noConversion}
              onChange={(e) => onChangeSplitOptions({ noConversion: e.target.checked })}
              className="rounded border-slate-300 text-amber-700 focus:ring-amber-600"
            />
            <span className="font-mono text-[11px]">--no-conversion</span>
          </label>
        </div>
      </section>

      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <h3 className="font-display text-sm font-semibold text-slate-900">
            Output Chapter Preview
          </h3>
          <span className="text-xs text-slate-500 tabular-nums">
            {activeChapters.length} {activeChapters.length === 1 ? 'segment' : 'segments'}
          </span>
        </div>

        {activeChapters.length === 0 ? (
          <div className="px-5 py-8 text-center text-xs text-slate-500">
            No chapter boundaries detected on the selected file. Add chapters in the Chapters tab or set a fixed segment length above.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 pl-5 pr-3 w-12">#</th>
                  <th className="py-2.5 px-3">Generated Output Filename</th>
                  <th className="py-2.5 px-3 text-right">Start</th>
                  <th className="py-2.5 pl-3 pr-5 text-right">End</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {activeChapters.map((ch, idx) => {
                  const num = String(idx + 1).padStart(2, '0');
                  const filename =
                    (splitOptions.chapterPattern || '%n - %t')
                      .replace(/%02d|%n/g, num)
                      .replace(/%t/g, ch.title || `Chapter ${num}`) + ext;
                  return (
                    <tr key={ch.id} className="hover:bg-slate-50/70">
                      <td className="py-2 pl-5 pr-3 font-mono text-slate-400 tabular-nums">
                        {num}
                      </td>
                      <td className="py-2 px-3 font-mono text-slate-800">{filename}</td>
                      <td className="py-2 px-3 text-right font-mono text-slate-500 tabular-nums">
                        {formatTimestamp(ch.startSec)}
                      </td>
                      <td className="py-2 pl-3 pr-5 text-right font-mono text-slate-500 tabular-nums">
                        {formatTimestamp(ch.endSec)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
