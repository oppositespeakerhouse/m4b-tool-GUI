import { Download, FolderTree, RotateCcw, X } from 'lucide-react';
import { useEffect, useState } from 'react';

interface ExportNameModalProps {
  isOpen: boolean;
  title: string;
  defaultPath: string;
  extension: string;
  allowFolderZip?: boolean;
  onClose: () => void;
  onConfirm: (chosenPath: string, preserveFoldersAsZip: boolean) => void;
}

export function ExportNameModal({
  isOpen,
  title,
  defaultPath,
  extension,
  allowFolderZip = true,
  onClose,
  onConfirm,
}: ExportNameModalProps) {
  const [value, setValue] = useState(defaultPath);
  const [preserveFolders, setPreserveFolders] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setValue(defaultPath);
      setPreserveFolders(false);
    }
  }, [isOpen, defaultPath]);

  if (!isOpen) return null;

  const trimmed = value.trim() || defaultPath;
  const normalized = trimmed.replace(/\\+/g, '/');
  const segments = normalized.split('/').filter(Boolean);
  const rawLeaf = segments[segments.length - 1] || `audiobook${extension}`;
  const ensuredLeaf = rawLeaf.toLowerCase().endsWith(extension.toLowerCase())
    ? rawLeaf
    : `${rawLeaf}${extension}`;
  const folderParts = segments.slice(0, -1);
  const fullNormalizedPath =
    folderParts.length > 0 ? `${folderParts.join('/')}/${ensuredLeaf}` : ensuredLeaf;
  const hasFolders = folderParts.length > 0;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    onConfirm(fullNormalizedPath, Boolean(allowFolderZip && hasFolders && preserveFolders));
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="export-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
    >
      <div className="w-full max-w-lg bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3">
          <h2 id="export-modal-title" className="font-display text-sm font-semibold text-slate-900">
            {title}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close export dialog"
            className="p-1 text-slate-400 hover:text-slate-700 rounded-md cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label htmlFor="export-filename-input" className="text-xs font-medium text-slate-700">
                Export File Path & Name
              </label>
              <button
                type="button"
                onClick={() => setValue(defaultPath)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 hover:text-amber-800 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>Reset to Default Pattern</span>
              </button>
            </div>
            <input
              id="export-filename-input"
              type="text"
              autoFocus
              value={value}
              onChange={(e) => setValue(e.target.value)}
              className="w-full px-3 py-2 text-xs font-mono text-slate-900 bg-white border border-slate-300 rounded-lg focus:outline-none focus:border-amber-600"
            />
            <p className="mt-1.5 text-[11px] text-slate-500">
              Default pattern: <span className="font-mono">Author/Book Title/Book Title - Author (Year) (Narrator)</span>
            </p>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 space-y-1 text-xs">
            {hasFolders && (
              <div className="flex items-baseline justify-between gap-3">
                <span className="text-slate-500 shrink-0">Folder path:</span>
                <span className="font-mono text-slate-700 truncate">{folderParts.join('/')}/</span>
              </div>
            )}
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-slate-500 shrink-0">Output filename:</span>
              <span className="font-mono font-medium text-slate-900 truncate">
                {allowFolderZip && hasFolders && preserveFolders
                  ? `${ensuredLeaf.replace(/\.[^.]+$/, '')}.zip`
                  : ensuredLeaf}
              </span>
            </div>
          </div>

          {allowFolderZip && hasFolders && (
            <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={preserveFolders}
                onChange={(e) => setPreserveFolders(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-amber-700 focus:ring-amber-600"
              />
              <span>
                <span className="font-medium text-slate-900 inline-flex items-center gap-1">
                  <FolderTree className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
                  Preserve <span className="font-mono">{folderParts.join('/')}/</span> folders in a ZIP archive
                </span>
                <span className="block text-[11px] text-slate-500 mt-0.5">
                  Browsers download single files to your Downloads folder unless packaged in a ZIP.
                </span>
              </span>
            </label>
          )}

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-amber-700 hover:bg-amber-800 rounded-lg cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Export File</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
