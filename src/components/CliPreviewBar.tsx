import { Check, Copy, Download } from 'lucide-react';
import { useState } from 'react';

interface CliPreviewBarProps {
  nativeCommand: string;
  dockerCommand: string;
  onDownloadChaptersTxt?: () => void;
  hasChapters: boolean;
}

export function CliPreviewBar({
  nativeCommand,
  dockerCommand,
  onDownloadChaptersTxt,
  hasChapters,
}: CliPreviewBarProps) {
  const [syntax, setSyntax] = useState<'native' | 'docker'>('native');
  const [copied, setCopied] = useState(false);

  const displayed = syntax === 'docker' ? dockerCommand : nativeCommand;

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(displayed);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignore clipboard denial
    }
  }

  return (
    <section
      aria-label="Generated m4b-tool CLI command"
      className="bg-white border border-slate-200 rounded-xl p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 mb-2.5">
        <div className="flex items-center gap-3">
          <h2 className="font-display text-xs font-semibold text-slate-700">
            Generated CLI Command
          </h2>
          <div className="inline-flex items-center gap-1 p-0.5 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setSyntax('native')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                syntax === 'native'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              m4b-tool
            </button>
            <button
              type="button"
              onClick={() => setSyntax('docker')}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                syntax === 'docker'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Docker
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {hasChapters && onDownloadChaptersTxt && (
            <button
              type="button"
              onClick={onDownloadChaptersTxt}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Export chapters.txt</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                <span className="text-emerald-700">Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Copy Command</span>
              </>
            )}
          </button>
        </div>
      </div>

      <div className="bg-slate-900 text-slate-100 rounded-lg px-3.5 py-2.5 font-mono text-xs leading-relaxed overflow-x-auto select-all">
        {displayed}
      </div>
    </section>
  );
}
