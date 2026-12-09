import { AudioWaveform, FileText, Plus, Trash2, Wand2 } from 'lucide-react';
import { useState } from 'react';
import type { AudioTrack, ChapterItem, ChaptersOptions } from '../types/m4b';
import {
  exportChaptersTxt,
  formatShortDuration,
  formatTimestamp,
  parseChaptersTxt,
  parseTimestamp,
} from '../utils/cliBuilder';

interface ChaptersWorkspaceProps {
  tracks: AudioTrack[];
  chapters: ChapterItem[];
  chaptersOptions: ChaptersOptions;
  isDetectingSilence?: boolean;
  onChangeChapters: (next: ChapterItem[]) => void;
  onChangeChaptersOptions: (patch: Partial<ChaptersOptions>) => void;
  onSyncFromTracks: () => void;
  onDetectFromSilence: (track: AudioTrack) => void;
}

export function ChaptersWorkspace({
  tracks,
  chapters,
  chaptersOptions,
  isDetectingSilence,
  onChangeChapters,
  onChangeChaptersOptions,
  onSyncFromTracks,
  onDetectFromSilence,
}: ChaptersWorkspaceProps) {
  const [importOpen, setImportOpen] = useState(false);
  const [importDraft, setImportDraft] = useState('');

  const sourceTrack =
    tracks.find((t) => t.id === chaptersOptions.sourceTrackId) || tracks[0] || null;

  const totalDuration = sourceTrack
    ? sourceTrack.durationSec
    : tracks.reduce((sum, t) => sum + t.durationSec, 0);

  function handleLoadEmbedded() {
    if (sourceTrack?.embeddedChapters && sourceTrack.embeddedChapters.length > 0) {
      onChangeChapters(sourceTrack.embeddedChapters.map((c) => ({ ...c })));
    }
  }

  function handleAddChapter() {
    const lastEnd = chapters.length > 0 ? chapters[chapters.length - 1].endSec : 0;
    const nextStart = Math.min(lastEnd, Math.max(0, totalDuration - 1));
    const nextEnd = Math.max(nextStart + 1, totalDuration || nextStart + 10);
    onChangeChapters([
      ...chapters,
      {
        id: `ch-${Date.now()}`,
        startSec: nextStart,
        endSec: nextEnd,
        title: `Chapter ${chapters.length + 1}`,
      },
    ]);
  }

  function handleUpdateChapter(id: string, patch: Partial<ChapterItem>) {
    onChangeChapters(chapters.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  }

  function handleRemoveChapter(id: string) {
    onChangeChapters(chapters.filter((c) => c.id !== id));
  }

  function handleImportApply() {
    const parsed = parseChaptersTxt(importDraft, totalDuration);
    if (parsed.length > 0) {
      onChangeChapters(parsed);
      setImportOpen(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Chapter Parameters & Source File */}
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900">
              Chapter Timeline & Tagging
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Edit chapter timestamps in `HH:MM:SS.mmm` format, import/export `chapters.txt`, or remux directly into an M4B.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => sourceTrack && onDetectFromSilence(sourceTrack)}
              disabled={!sourceTrack || isDetectingSilence}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100/80 border border-amber-200/80 rounded-lg transition-colors cursor-pointer disabled:opacity-40"
            >
              <AudioWaveform className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isDetectingSilence ? 'Scanning Silence...' : 'Detect from Silence'}</span>
            </button>
            <button
              type="button"
              onClick={onSyncFromTracks}
              disabled={tracks.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer disabled:opacity-40"
            >
              <Wand2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Derive from Track Queue</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setImportDraft(exportChaptersTxt(chapters));
                setImportOpen((v) => !v);
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
            >
              <FileText className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Paste chapters.txt</span>
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Target Audio File
            </label>
            <select
              value={sourceTrack?.id || ''}
              onChange={(e) => onChangeChaptersOptions({ sourceTrackId: e.target.value })}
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
            {sourceTrack && sourceTrack.embeddedChapters.length > 0 && (
              <button
                type="button"
                onClick={handleLoadEmbedded}
                className="mt-1.5 text-[11px] font-medium text-amber-700 hover:text-amber-800 cursor-pointer"
              >
                Load {sourceTrack.embeddedChapters.length} embedded chapters
              </button>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Output M4B Name
            </label>
            <input
              type="text"
              value={chaptersOptions.outputFile}
              onChange={(e) => onChangeChaptersOptions({ outputFile: e.target.value })}
              placeholder="chapterized.m4b"
              className="w-full px-3 py-1.5 text-xs font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-amber-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Max Chapter Length <span className="font-mono text-[11px] text-slate-400">--max-chapter-length</span>
            </label>
            <input
              type="text"
              value={chaptersOptions.maxChapterLength}
              onChange={(e) => onChangeChaptersOptions({ maxChapterLength: e.target.value })}
              placeholder="e.g. 300,900"
              className="w-full px-3 py-1.5 text-xs font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-amber-600"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Silence Min Length <span className="font-mono text-[11px] text-slate-400">--silence-min-length</span>
            </label>
            <input
              type="text"
              value={chaptersOptions.silenceMinLength}
              onChange={(e) => onChangeChaptersOptions({ silenceMinLength: e.target.value })}
              placeholder="e.g. 1750"
              className="w-full px-3 py-1.5 text-xs font-mono text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-amber-600"
            />
          </div>
        </div>

        <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-6 text-xs text-slate-700">
          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={chaptersOptions.adjustBySilence}
              onChange={(e) =>
                onChangeChaptersOptions({ adjustBySilence: e.target.checked })
              }
              className="rounded border-slate-300 text-amber-700 focus:ring-amber-600"
            />
            <span className="font-mono text-[11px]">--adjust-by-silence</span>
          </label>

          <label className="inline-flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={chaptersOptions.noChapterReEncode}
              onChange={(e) =>
                onChangeChaptersOptions({ noChapterReEncode: e.target.checked })
              }
              className="rounded border-slate-300 text-amber-700 focus:ring-amber-600"
            />
            <span className="font-mono text-[11px]">--no-chapter-re-encode</span>
          </label>
        </div>

        {importOpen && (
          <div className="mt-4 pt-4 border-t border-slate-200">
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Paste chapters.txt (`HH:MM:SS.mmm Chapter Title` per line)
            </label>
            <textarea
              rows={5}
              value={importDraft}
              onChange={(e) => setImportDraft(e.target.value)}
              placeholder={'00:00:00.000 Chapter 1: Introduction\n00:04:12.500 Chapter 2: The Mechanism'}
              className="w-full px-3 py-2 text-xs font-mono text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:border-amber-600"
            />
            <div className="mt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setImportOpen(false)}
                className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleImportApply}
                className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                Import Chapters
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Chapter Rows Table */}
      <section className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <h3 className="font-display text-sm font-semibold text-slate-900">
              Chapter Markers
            </h3>
            <span className="text-xs text-slate-500 tabular-nums">
              {chapters.length} {chapters.length === 1 ? 'chapter' : 'chapters'}
            </span>
          </div>
          <button
            type="button"
            onClick={handleAddChapter}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-900 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Add Chapter</span>
          </button>
        </div>

        {chapters.length === 0 ? (
          <div className="px-5 py-10 text-center text-xs text-slate-500">
            No chapter markers defined yet. Derive chapters from your queued tracks or click Add Chapter.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-medium text-slate-500">
                  <th className="py-2.5 pl-5 pr-3 w-12">#</th>
                  <th className="py-2.5 px-3 w-36">Start</th>
                  <th className="py-2.5 px-3 w-36">End</th>
                  <th className="py-2.5 px-3 w-24 text-right">Length</th>
                  <th className="py-2.5 px-3">Title</th>
                  <th className="py-2.5 pl-3 pr-5 w-12 text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {chapters.map((ch, idx) => (
                  <tr key={ch.id} className="hover:bg-slate-50/60">
                    <td className="py-2 pl-5 pr-3 font-mono text-slate-400 tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </td>
                    <td className="py-1.5 px-3">
                      <TimestampInput
                        seconds={ch.startSec}
                        onCommit={(val) => handleUpdateChapter(ch.id, { startSec: val })}
                      />
                    </td>
                    <td className="py-1.5 px-3">
                      <TimestampInput
                        seconds={ch.endSec}
                        onCommit={(val) => handleUpdateChapter(ch.id, { endSec: val })}
                      />
                    </td>
                    <td className="py-2 px-3 text-right font-mono text-slate-500 tabular-nums">
                      {formatShortDuration(Math.max(0, ch.endSec - ch.startSec))}
                    </td>
                    <td className="py-1.5 px-3">
                      <input
                        type="text"
                        value={ch.title}
                        onChange={(e) => handleUpdateChapter(ch.id, { title: e.target.value })}
                        className="w-full px-2.5 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-md focus:outline-none focus:border-amber-600"
                      />
                    </td>
                    <td className="py-2 pl-3 pr-5 text-right">
                      <button
                        type="button"
                        onClick={() => handleRemoveChapter(ch.id)}
                        aria-label={`Remove ${ch.title}`}
                        className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function TimestampInput({
  seconds,
  onCommit,
}: {
  seconds: number;
  onCommit: (nextSec: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const displayed = draft !== null ? draft : formatTimestamp(seconds);

  return (
    <input
      type="text"
      value={displayed}
      onFocus={() => setDraft(formatTimestamp(seconds))}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={() => {
        if (draft !== null) {
          const parsed = parseTimestamp(draft);
          if (parsed !== null) {
            onCommit(parsed);
          }
          setDraft(null);
        }
      }}
      className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums text-slate-900 bg-white border border-slate-200 rounded-md focus:outline-none focus:border-amber-600"
    />
  );
}
