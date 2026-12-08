import {
  ArrowDown,
  ArrowUp,
  AudioLines,
  Pause,
  Play,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { useRef, useState } from 'react';
import type { AudioTrack, ServerCapabilities } from '../types/m4b';
import { formatBytes, formatShortDuration } from '../utils/cliBuilder';

interface SourceSidebarProps {
  workspaceId: string;
  tracks: AudioTrack[];
  capabilities: ServerCapabilities | null;
  isUploading: boolean;
  isLoadingDemo: boolean;
  onUploadFiles: (files: FileList) => void;
  onLoadDemo: () => void;
  onMoveTrack: (index: number, direction: -1 | 1) => void;
  onRemoveTrack: (track: AudioTrack) => void;
}

export function SourceSidebar({
  workspaceId,
  tracks,
  capabilities,
  isUploading,
  isLoadingDemo,
  onUploadFiles,
  onLoadDemo,
  onMoveTrack,
  onRemoveTrack,
}: SourceSidebarProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playingTrackId, setPlayingTrackId] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const totalDuration = tracks.reduce((acc, t) => acc + t.durationSec, 0);
  const totalSize = tracks.reduce((acc, t) => acc + t.sizeBytes, 0);

  function togglePlay(track: AudioTrack) {
    const audio = audioRef.current;
    if (!audio) return;
    if (playingTrackId === track.id) {
      audio.pause();
      setPlayingTrackId(null);
      return;
    }
    audio.src = `/api/workspaces/${workspaceId}/tracks/${encodeURIComponent(track.storedName)}/audio`;
    audio.play().catch(() => setPlayingTrackId(null));
    setPlayingTrackId(track.id);
  }

  return (
    <aside className="w-full lg:w-[290px] shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col">
      <audio
        ref={audioRef}
        onEnded={() => setPlayingTrackId(null)}
        onError={() => setPlayingTrackId(null)}
      />

      <div className="p-5 border-b border-slate-200">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="font-display text-sm font-semibold text-slate-900">
            Source Audio Queue
          </h2>
          {tracks.length > 0 && (
            <span className="text-xs text-slate-500 tabular-nums">
              {tracks.length} {tracks.length === 1 ? 'file' : 'files'}
            </span>
          )}
        </div>

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            if (e.dataTransfer.files?.length) {
              onUploadFiles(e.dataTransfer.files);
            }
          }}
          className={`border border-dashed rounded-lg p-4 text-center transition-colors ${
            dragOver
              ? 'border-amber-600 bg-amber-50/50'
              : 'border-slate-300 bg-slate-50/60 hover:border-slate-400'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".mp3,.m4a,.m4b,.aac,.flac,.ogg,.opus,.wav"
            className="sr-only"
            onChange={(e) => {
              if (e.target.files?.length) {
                onUploadFiles(e.target.files);
                e.target.value = '';
              }
            }}
          />
          <Upload className="w-5 h-5 text-slate-500 mx-auto mb-2" aria-hidden="true" />
          <p className="text-xs text-slate-700 font-medium mb-1">
            Drop MP3, M4A, M4B, FLAC, or WAV
          </p>
          <p className="text-[11px] text-slate-500 mb-3">
            Inspected with FFprobe on upload
          </p>
          <div className="flex flex-col gap-2">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className="w-full py-2 px-3 text-xs font-medium text-slate-900 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              {isUploading ? 'Inspecting tracks...' : 'Browse Audio Files'}
            </button>
            <button
              type="button"
              onClick={onLoadDemo}
              disabled={isLoadingDemo}
              className="w-full inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium text-amber-800 bg-amber-50 hover:bg-amber-100/80 border border-amber-200/80 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{isLoadingDemo ? 'Synthesizing...' : 'Load Demo Audiobook'}</span>
            </button>
          </div>
        </div>

        {tracks.length > 0 && (
          <div className="mt-3 flex items-center justify-between text-xs text-slate-600 tabular-nums">
            <span>Total {formatShortDuration(totalDuration)}</span>
            <span aria-hidden="true">·</span>
            <span>{formatBytes(totalSize)}</span>
          </div>
        )}
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
        {tracks.length === 0 ? (
          <div className="p-6 text-center">
            <AudioLines className="w-6 h-6 text-slate-300 mx-auto mb-2" aria-hidden="true" />
            <p className="text-xs font-medium text-slate-700 mb-1">No tracks queued</p>
            <p className="text-xs text-slate-500 leading-relaxed">
              Upload local audiobook parts or load the synthesized demo project to test merging and splitting.
            </p>
          </div>
        ) : (
          tracks.map((track, idx) => {
            const isPlaying = playingTrackId === track.id;
            return (
              <div
                key={track.id}
                className="px-4 py-3 hover:bg-slate-50/80 transition-colors flex items-start gap-2.5"
              >
                <button
                  type="button"
                  onClick={() => togglePlay(track)}
                  aria-label={isPlaying ? `Pause ${track.originalName}` : `Play ${track.originalName}`}
                  className="mt-0.5 w-7 h-7 rounded-md border border-slate-200 bg-white hover:bg-slate-100 flex items-center justify-center shrink-0 text-slate-700 cursor-pointer"
                >
                  {isPlaying ? (
                    <Pause className="w-3.5 h-3.5 text-amber-700" />
                  ) : (
                    <Play className="w-3.5 h-3.5" />
                  )}
                </button>

                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-slate-900 truncate" title={track.originalName}>
                    {idx + 1}. {track.originalName}
                  </p>
                  <p className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                    {formatShortDuration(track.durationSec)} · {track.codec.toUpperCase()}
                    {track.bitrateKbps > 0 ? ` · ${track.bitrateKbps}k` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onMoveTrack(idx, -1)}
                    disabled={idx === 0}
                    aria-label="Move track up"
                    className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onMoveTrack(idx, 1)}
                    disabled={idx === tracks.length - 1}
                    aria-label="Move track down"
                    className="p-1 text-slate-400 hover:text-slate-700 disabled:opacity-30 cursor-pointer"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveTrack(track)}
                    aria-label={`Remove ${track.originalName}`}
                    className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {capabilities && (
        <div className="px-4 py-3 border-t border-slate-200 bg-slate-50/70 text-[11px] text-slate-500">
          FFmpeg {capabilities.ffmpegVersion.split('-')[0]} · FFprobe{' '}
          {capabilities.ffprobeAvailable ? 'ready' : 'unavailable'}
        </div>
      )}
    </aside>
  );
}
