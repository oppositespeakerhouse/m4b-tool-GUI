import { AlertCircle, CheckCircle2, Download, Loader2 } from 'lucide-react';
import { useEffect, useRef } from 'react';
import type { JobRecord } from '../types/m4b';
import { formatBytes } from '../utils/cliBuilder';

interface JobOutputConsoleProps {
  job: JobRecord | null;
  onRequestExport: (job: JobRecord) => void;
}

export function JobOutputConsole({ job, onRequestExport }: JobOutputConsoleProps) {
  const logEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    logEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [job?.logs.length]);

  if (!job) return null;

  const isAudioOutput =
    job.status === 'completed' &&
    job.outputMime?.startsWith('audio/') &&
    job.outputFileName;

  return (
    <section
      aria-label="Job execution output"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {job.status === 'running' && (
            <Loader2 className="w-4 h-4 text-amber-700 animate-spin" aria-hidden="true" />
          )}
          {job.status === 'completed' && (
            <CheckCircle2 className="w-4 h-4 text-emerald-700" aria-hidden="true" />
          )}
          {job.status === 'failed' && (
            <AlertCircle className="w-4 h-4 text-red-600" aria-hidden="true" />
          )}
          <span className="font-display text-sm font-semibold text-slate-900">
            {job.status === 'running'
              ? `Running ${job.subcommand}`
              : job.status === 'completed'
                ? `Completed ${job.subcommand}`
                : `Failed ${job.subcommand}`}
          </span>
          <span className="text-xs font-mono text-slate-500 tabular-nums">
            {job.progress}%
          </span>
        </div>

        {job.status === 'completed' && job.outputFileName && (
          <button
            type="button"
            onClick={() => onRequestExport(job)}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-amber-700 hover:bg-amber-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              Export File
              {job.outputSizeBytes ? ` (${formatBytes(job.outputSizeBytes)})` : ''}
            </span>
          </button>
        )}
      </div>

      {/* Progress Bar */}
      <div className="h-1 bg-slate-100 w-full">
        <div
          className={`h-full transition-all duration-200 ${
            job.status === 'failed'
              ? 'bg-red-600'
              : job.status === 'completed'
                ? 'bg-emerald-600'
                : 'bg-amber-600'
          }`}
          style={{ width: `${Math.min(100, Math.max(2, job.progress))}%` }}
        />
      </div>

      {isAudioOutput && (
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="text-xs text-slate-700 font-medium">
            Preview Compiled Audiobook: <span className="font-mono">{job.outputFileName}</span>
          </div>
          <audio
            controls
            src={`/api/jobs/${job.id}/download?inline=1`}
            className="h-9 max-w-full sm:w-96"
          />
        </div>
      )}

      {job.status === 'completed' && job.splitFiles && job.splitFiles.length > 0 && (
        <div className="px-5 py-3 bg-slate-50 border-b border-slate-200 text-xs text-slate-700">
          <p className="font-medium mb-1.5">
            Packaged {job.splitFiles.length} split chapter files:
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-4 gap-y-1 font-mono text-[11px] text-slate-600">
            {job.splitFiles.map((f) => (
              <div key={f.name} className="truncate tabular-nums">
                {f.name} ({formatBytes(f.sizeBytes)})
              </div>
            ))}
          </div>
        </div>
      )}

      {job.error && (
        <div className="px-5 py-3 bg-red-50 border-b border-red-200 text-xs text-red-700">
          {job.error}
        </div>
      )}

      <div className="bg-slate-900 text-slate-200 px-5 py-3.5 font-mono text-[11px] leading-relaxed max-h-52 overflow-y-auto space-y-0.5">
        {job.logs.length === 0 ? (
          <div className="text-slate-500">Waiting for FFmpeg worker output...</div>
        ) : (
          job.logs.map((line, i) => (
            <div key={i} className="break-words">
              {line}
            </div>
          ))
        )}
        <div ref={logEndRef} />
      </div>
    </section>
  );
}
