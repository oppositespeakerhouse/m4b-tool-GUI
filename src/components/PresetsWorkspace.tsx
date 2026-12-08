import { BookmarkPlus, Check, Trash2 } from 'lucide-react';
import { useState } from 'react';
import type { CliPreset } from '../types/m4b';

interface PresetsWorkspaceProps {
  presets: CliPreset[];
  onApplyPreset: (preset: CliPreset) => void;
  onSaveCurrentPreset: (name: string, description: string) => void;
  onDeletePreset: (id: string) => void;
}

export function PresetsWorkspace({
  presets,
  onApplyPreset,
  onSaveCurrentPreset,
  onDeletePreset,
}: PresetsWorkspaceProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [appliedId, setAppliedId] = useState<string | null>(null);

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    onSaveCurrentPreset(
      name.trim(),
      description.trim() || 'Saved custom m4b-tool configuration'
    );
    setName('');
    setDescription('');
  }

  function handleApply(preset: CliPreset) {
    onApplyPreset(preset);
    setAppliedId(preset.id);
    setTimeout(() => setAppliedId(null), 1500);
  }

  return (
    <div className="space-y-6">
      <section className="bg-white border border-slate-200 rounded-xl p-5">
        <h2 className="font-display text-sm font-semibold text-slate-900 mb-1">
          Save Current Settings as Preset
        </h2>
        <p className="text-xs text-slate-500 mb-4">
          Store your current codec, bitrate, profile, and CLI flags locally for reuse across audiobooks.
        </p>

        <form onSubmit={handleSave} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
          <div className="md:col-span-4">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Preset Name
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Stereo 96k Podcast Archive"
              className="w-full px-3 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-amber-600"
            />
          </div>
          <div className="md:col-span-6">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Notes
            </label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Optional description of target player or encoding profile"
              className="w-full px-3 py-1.5 text-xs text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-amber-600"
            />
          </div>
          <div className="md:col-span-2">
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
            >
              <BookmarkPlus className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Save Preset</span>
            </button>
          </div>
        </form>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {presets.map((preset) => {
          const isApplied = appliedId === preset.id;
          const summaryParts: string[] = [preset.subcommand.toUpperCase()];
          if (preset.mergeOptions.audioCodec) summaryParts.push(preset.mergeOptions.audioCodec);
          if (preset.mergeOptions.audioBitrate) summaryParts.push(preset.mergeOptions.audioBitrate);
          if (preset.splitOptions?.audioCodec) summaryParts.push(preset.splitOptions.audioCodec);
          if (preset.splitOptions?.audioBitrate) summaryParts.push(preset.splitOptions.audioBitrate);

          return (
            <div
              key={preset.id}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <h3 className="font-display text-sm font-semibold text-slate-900">
                    {preset.name}
                  </h3>
                  {!preset.isBuiltIn && (
                    <button
                      type="button"
                      onClick={() => onDeletePreset(preset.id)}
                      aria-label={`Delete preset ${preset.name}`}
                      className="p-1 text-slate-400 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  {preset.description}
                </p>
                <p className="text-[11px] font-mono text-slate-500 mt-2.5">
                  {summaryParts.join(' · ')}
                </p>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                <span className="text-[11px] text-slate-400">
                  {preset.isBuiltIn ? 'Built-in profile' : 'Custom profile'}
                </span>
                <button
                  type="button"
                  onClick={() => handleApply(preset)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-900 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
                >
                  {isApplied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                      <span className="text-emerald-700">Applied</span>
                    </>
                  ) : (
                    <span>Apply Preset</span>
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
}
