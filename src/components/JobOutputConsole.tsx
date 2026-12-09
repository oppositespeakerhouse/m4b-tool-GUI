import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  FolderCheck,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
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

  const report = job.qualityReport;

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

      {job.status === 'completed' && job.savedToPath && (
        <div className="px-5 py-2.5 bg-emerald-50/70 border-b border-emerald-200/80 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <FolderCheck className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
            <span className="text-emerald-900 font-medium shrink-0">
              {job.savedFilesCount
                ? `Saved ${job.savedFilesCount} files to Master Folder:`
                : 'Saved to Master Folder:'}
            </span>
            <span className="font-mono text-emerald-800 truncate" title={job.savedToPath}>
              {job.savedToPath}
            </span>
          </div>
          {window.desktopStudio?.revealPath && (
            <button
              type="button"
              onClick={() => window.desktopStudio?.revealPath(job.savedToPath!)}
              className="text-xs font-medium text-emerald-800 hover:text-emerald-950 underline cursor-pointer shrink-0"
            >
              Show in Folder
            </button>
          )}
        </div>
      )}

      {job.status === 'completed' && report && (
        <div className="px-5 py-3 bg-white border-b border-slate-200 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-900 inline-flex items-center gap-1.5">
              {report.overall === 'pass' ? (
                <ShieldCheck className="w-4 h-4 text-emerald-700" aria-hidden="true" />
              ) : report.overall === 'warn' ? (
                <AlertTriangle className="w-4 h-4 text-amber-600" aria-hidden="true" />
              ) : (
                <AlertCircle className="w-4 h-4 text-red-600" aria-hidden="true" />
              )}
              <span>Post-Build Quality Verification</span>
            </span>
            <span
              className={`text-[11px] font-medium ${
                report.overall === 'pass'
                  ? 'text-emerald-700'
                  : report.overall === 'warn'
                    ? 'text-amber-700'
                    : 'text-red-700'
              }`}
            >
              {report.overall === 'pass'
                ? 'All checks passed'
                : report.overall === 'warn'
                  ? 'Completed with warnings'
                  : 'Verification found issues'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {report.checks.map((item) => (
              <div
                key={item.label}
                className="flex items-start gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 border border-slate-200/80 text-[11px]"
              >
                {item.status === 'pass' ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 mt-0.5 shrink-0" aria-hidden="true" />
                ) : item.status === 'warn' ? (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 mt-0.5 shrink-0" aria-hidden="true" />
                ) : (
                  <AlertCircle className="w-3.5 h-3.5 text-red-600 mt-0.5 shrink-0" aria-hidden="true" />
                )}
                <div className="min-w-0">
                  <div className="font-medium text-slate-800">{item.label}</div>
                  <div className="text-slate-500 font-mono truncate" title={item.detail}>
                    {item.detail}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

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
