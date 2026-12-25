import { useMemo, useState } from 'react';
import { Layers, Lock, Search } from 'lucide-react';
import { COMPOUND_PRESETS, SKILL_MAP } from '../data/skills';
import { BuildCategory, CompoundPreset } from '../types/mhfu';

interface CompoundPresetsViewProps {
  onApplyPresetInAutogen: (preset: CompoundPreset, useSuggestedLocks: boolean) => void;
}

export function CompoundPresetsView({
  onApplyPresetInAutogen,
}: CompoundPresetsViewProps) {
  const [categoryFilter, setCategoryFilter] = useState<'all' | BuildCategory>('all');
  const [weaponFilter, setWeaponFilter] = useState<'all' | 'non-weapon' | 'weapon-dependent'>(
    'all'
  );
  const [searchQuery, setSearchQuery] = useState('');

  const filteredPresets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return COMPOUND_PRESETS.filter((p) => {
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      const ws = p.weaponSlots ?? 0;
      if (weaponFilter === 'non-weapon' && ws > 0) return false;
      if (weaponFilter === 'weapon-dependent' && ws === 0) return false;
      if (q) {
        const hay = [
          p.name,
          p.summary,
          p.hunterClass,
          ...p.targets.map((t) => SKILL_MAP[t.skillId]?.name || t.skillId),
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [categoryFilter, weaponFilter, searchQuery]);

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-5">
      <section className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-amber-400 shrink-0" />
              <h1 className="font-display text-lg sm:text-xl font-semibold text-slate-50">
                Compound Armor Set Solver Table
              </h1>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Browse verified Slot-Efficient &amp; Popular compound templates, then load locked pieces or run open Autogen directly in the Autogen tab.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Category Tabs */}
            <div className="flex items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-lg">
              {(
                [
                  { id: 'all', label: `All (${COMPOUND_PRESETS.length})` },
                  {
                    id: 'slot-efficient',
                    label: `Slot Efficient (${
                      COMPOUND_PRESETS.filter((p) => p.category === 'slot-efficient').length
                    })`,
                  },
                  {
                    id: 'popular',
                    label: `Popular (${
                      COMPOUND_PRESETS.filter((p) => p.category === 'popular').length
                    })`,
                  },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCategoryFilter(tab.id)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    categoryFilter === tab.id
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Weapon Dependence Switch Rectangle */}
            <div className="grid grid-cols-3 bg-slate-950 border border-slate-800 rounded-lg overflow-hidden">
              {(
                [
                  { id: 'all', label: 'All Weapons' },
                  { id: 'non-weapon', label: 'Non-Weapon (0s)' },
                  { id: 'weapon-dependent', label: 'Weapon Dep (3s)' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setWeaponFilter(opt.id)}
                  className={`px-2.5 py-1.5 text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                    weaponFilter === opt.id
                      ? 'bg-slate-800 text-emerald-300 font-semibold'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Filter Input */}
        <div className="relative max-w-md">
          <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter presets by armor, skill (Evade, Sharpness, Wide Area)..."
            className="w-full bg-slate-950 border border-slate-800 rounded-lg pl-9 pr-3 py-2 text-xs text-slate-100 placeholder:text-slate-500"
          />
        </div>

        {/* Structured Solver Table */}
        <div className="overflow-x-auto border border-slate-800 rounded-lg">
          <table className="w-full text-left border-collapse min-w-[780px]">
            <thead>
              <tr className="bg-slate-950 text-[11px] font-medium text-slate-400 border-b border-slate-800">
                <th className="py-3 px-4">Compound Set</th>
                <th className="py-3 px-3 w-28">Category</th>
                <th className="py-3 px-3 w-28">Hunter</th>
                <th className="py-3 px-3 w-36">Weapon Slot Dep.</th>
                <th className="py-3 px-3">Target Compound Skills</th>
                <th className="py-3 px-4 w-48 text-right">Autogen Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 text-xs">
              {filteredPresets.map((preset) => {
                const ws = preset.weaponSlots ?? 0;
                return (
                  <tr key={preset.id} className="hover:bg-slate-800/30 align-top">
                    <td className="py-3.5 px-4 space-y-1">
                      <div className="font-semibold text-slate-100">{preset.name}</div>
                      <div className="text-[11px] text-slate-400 max-w-md leading-relaxed">
                        {preset.summary}
                      </div>
                    </td>
                    <td className="py-3.5 px-3 text-[11px]">
                      <span
                        className={
                          preset.category === 'slot-efficient'
                            ? 'text-emerald-300 font-medium'
                            : 'text-sky-300 font-medium'
                        }
                      >
                        {preset.category === 'slot-efficient' ? 'Slot Efficient' : 'Popular'}
                      </span>
                    </td>
                    <td className="py-3.5 px-3 capitalize text-slate-300">
                      {preset.hunterClass}
                    </td>
                    <td className="py-3.5 px-3 font-mono text-[11px] tabular-nums">
                      {ws === 0 ? (
                        <span className="text-emerald-400 font-medium">
                          Non-Weapon (0s)
                        </span>
                      ) : (
                        <span className="text-amber-300 font-medium">
                          Weapon Dep (3s · OOO)
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 px-3">
                      <div className="flex flex-wrap gap-x-2.5 gap-y-1 text-[11px] text-slate-200 tabular-nums">
                        {preset.targets.map((t) => {
                          const def = SKILL_MAP[t.skillId];
                          const th = def?.thresholds.find((x) => x.points === t.points);
                          return (
                            <span key={t.skillId} className="whitespace-nowrap">
                              {th?.label || def?.name || t.skillId}{' '}
                              <span className="font-mono text-amber-400">+{t.points}</span>
                            </span>
                          );
                        })}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {preset.suggestedLocks && (
                          <button
                            type="button"
                            onClick={() => onApplyPresetInAutogen(preset, true)}
                            className="px-2.5 py-1.5 text-[11px] font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded cursor-pointer inline-flex items-center gap-1 whitespace-nowrap"
                          >
                            <Lock className="w-3 h-3" />
                            Load Pieces
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onApplyPresetInAutogen(preset, false)}
                          className="px-2.5 py-1.5 text-[11px] font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 rounded cursor-pointer whitespace-nowrap"
                        >
                          Autogen All
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
