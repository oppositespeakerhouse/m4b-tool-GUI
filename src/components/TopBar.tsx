import { Play } from 'lucide-react';
import type { Subcommand } from '../types/m4b';

interface TopBarProps {
  activeTab: Subcommand;
  onSelectTab: (tab: Subcommand) => void;
  onPrimaryAction: () => void;
  isRunning: boolean;
  primaryLabel: string;
}

const NAV_ITEMS: { id: Subcommand; label: string }[] = [
  { id: 'merge', label: 'Merge' },
  { id: 'split', label: 'Split' },
  { id: 'chapters', label: 'Chapters' },
  { id: 'presets', label: 'Presets' },
];

export function TopBar({
  activeTab,
  onSelectTab,
  onPrimaryAction,
  isRunning,
  primaryLabel,
}: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 bg-white border-b border-slate-200 px-6 h-16 flex items-center justify-between gap-8">
      <a
        href="#top"
        onClick={(e) => {
          e.preventDefault();
          onSelectTab('merge');
        }}
        className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
      >
        m4b-tool Studio
      </a>

      <nav aria-label="Workspace modes" className="flex items-center gap-6 overflow-x-auto">
        {NAV_ITEMS.map((item) => {
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`relative py-2 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 rounded-sm ${
                active
                  ? 'text-slate-900'
                  : 'text-slate-500 hover:text-slate-900'
              }`}
            >
              {item.label}
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 -bottom-[17px] h-0.5 bg-amber-600"
                />
              )}
            </button>
          );
        })}
      </nav>

      <div className="flex items-center shrink-0">
        <button
          type="button"
          onClick={onPrimaryAction}
          disabled={isRunning}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-600 focus-visible:ring-offset-2"
        >
          <Play className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{isRunning ? 'Processing...' : primaryLabel}</span>
        </button>
      </div>
    </header>
  );
}
