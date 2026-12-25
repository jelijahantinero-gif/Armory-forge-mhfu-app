import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { DECORATIONS } from '../data/decorations';
import { SKILL_MAP } from '../data/skills';
import { getAllSkillEfficiencyReferences } from '../engine/slotOptimizer';
import { DecoTier } from '../types/mhfu';
import { SlotPips } from './SlotPips';

const TIER_TABS: { id: 'all' | DecoTier; label: string }[] = [
  { id: 'all', label: 'All Jewels' },
  { id: 'support-2-in-1', label: '+2 Support (1-Slot)' },
  { id: 'prio-3-in-2', label: '+3 Priority (2-Slot)' },
  { id: 'prio-4plus-in-3', label: '+4/+5 Priority (3-Slot)' },
  { id: 'prio-1-in-1', label: '+1 Priority (1-Slot)' },
  { id: 'special-2-in-2', label: '+2 Craft (2-Slot)' },
];

export function DecorationsView() {
  const [tierFilter, setTierFilter] = useState<'all' | DecoTier>('all');
  const [query, setQuery] = useState('');

  // Skill Point-to-Percent + Real Slot Efficiency Reference table controls
  const [sampleInnatePts, setSampleInnatePts] = useState<number>(4);
  const [effSystemFilter, setEffSystemFilter] = useState<'all' | 'blademaster' | 'gunner' | 'shared'>('all');
  const [showFullEffTable, setShowFullEffTable] = useState<boolean>(false);

  // Quick breakpoint calculator state
  const [calcTarget, setCalcTarget] = useState<10 | 15 | 20>(15);
  const [calcBasePts, setCalcBasePts] = useState<number>(5);

  const effReferences = useMemo(() => {
    const all = getAllSkillEfficiencyReferences(sampleInnatePts);
    const q = query.trim().toLowerCase();
    return all.filter((r) => {
      if (effSystemFilter !== 'all' && r.system !== effSystemFilter) return false;
      if (!q) return true;
      return (
        r.skillName.toLowerCase().includes(q) ||
        r.skillId.toLowerCase().includes(q) ||
        r.bestDecoName.toLowerCase().includes(q) ||
        r.priorityRole.toLowerCase().includes(q)
      );
    });
  }, [sampleInnatePts, effSystemFilter, query]);

  const visibleEffReferences = showFullEffTable ? effReferences : effReferences.slice(0, 14);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return DECORATIONS.filter((d) => {
      if (tierFilter !== 'all' && d.tier !== tierFilter) return false;
      if (!q) return true;
      const skName = SKILL_MAP[d.primarySkill]?.name.toLowerCase() || '';
      const secName = d.secondarySkill
        ? SKILL_MAP[d.secondarySkill]?.name.toLowerCase() || ''
        : '';
      return (
        d.name.toLowerCase().includes(q) ||
        skName.includes(q) ||
        secName.includes(q)
      );
    });
  }, [tierFilter, query]);

  const calcDeficit = Math.max(0, calcTarget - calcBasePts);
  const calcRecipes = useMemo(() => {
    if (calcDeficit === 0) return ['Already active from base armor points (0 slots needed).'];
    const recipes: string[] = [];

    // +4 / +5 (3-slot) + +3 (2-slot) + +1 (1-slot)
    for (let c4 = 0; c4 <= 4; c4++) {
      for (let c3 = 0; c3 <= 5; c3++) {
        const remAfter3 = calcDeficit - c4 * 4 - c3 * 3;
        if (remAfter3 >= 0 && remAfter3 <= 3) {
          const slots = c4 * 3 + c3 * 2 + remAfter3;
          if (slots <= 12) {
            const parts: string[] = [];
            if (c4 > 0) parts.push(`${c4}x 3-slot (+4)`);
            if (c3 > 0) parts.push(`${c3}x 2-slot (+3)`);
            if (remAfter3 > 0) parts.push(`${remAfter3}x 1-slot (+1)`);
            recipes.push(`${slots} slots total: ${parts.join(' + ')}`);
          }
        }
      }
    }

    // +5 (3-slot) variant (Expert / Attack)
    const c5 = Math.floor(calcDeficit / 5);
    if (c5 > 0) {
      const rem = calcDeficit - c5 * 5;
      const c3Rem = Math.floor(rem / 3);
      const c1Rem = rem - c3Rem * 3;
      const slots = c5 * 3 + c3Rem * 2 + c1Rem;
      const parts = [`${c5}x 3-slot (+5)`];
      if (c3Rem > 0) parts.push(`${c3Rem}x 2-slot (+3)`);
      if (c1Rem > 0) parts.push(`${c1Rem}x 1-slot (+1)`);
      recipes.push(`${slots} slots total (Attack/Expert): ${parts.join(' + ')}`);
    }

    // +2 (1-slot) support variant
    const supCount = Math.ceil(calcDeficit / 2);
    const supTotal = calcBasePts + supCount * 2;
    recipes.push(
      `${supCount} slots total (+2 Support): ${supCount}x 1-slot (+2) → ${supTotal}/${calcTarget}${
        supTotal > calcTarget ? ` (+${supTotal - calcTarget} overshoot)` : ' (Exact)'
      }`
    );

    return recipes.slice(0, 6);
  }, [calcDeficit, calcBasePts, calcTarget]);

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-6">
      {/* Header + Breakpoint Mini-Calculator */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_1fr] gap-6 items-stretch">
        <section className="bg-slate-900 border border-slate-800 rounded-xl p-4 sm:p-5 flex flex-col justify-between gap-4">
          <div>
            <h1 className="font-display text-lg sm:text-xl font-semibold text-slate-50">
              MHFU Decoration Catalog &amp; Slot Efficiency
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              Point-to-percent conversion and real slot value math used to prioritize innate armor points versus decorations, followed by the full jewel list.
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-800 text-xs tabular-nums">
            <div>
              <div className="text-slate-400">+2 Support (1s)</div>
              <div className="font-mono font-semibold text-emerald-400 mt-0.5">
                200% · 0.50s/pt
              </div>
            </div>
            <div>
              <div className="text-slate-400">+3 Priority (2s)</div>
              <div className="font-mono font-semibold text-amber-400 mt-0.5">
                150% · 0.67s/pt
              </div>
            </div>
            <div>
              <div className="text-slate-400">+4 Priority (3s)</div>
              <div className="font-mono font-semibold text-sky-400 mt-0.5">
                133% · 0.75s/pt
              </div>
            </div>
            <div>
              <div className="text-slate-400">Handicraft (2s +2)</div>
              <div className="font-mono font-semibold text-slate-200 mt-0.5">
                100% · 1.00s/pt
              </div>
            </div>
          </div>
        </section>

        <section className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <h2 className="font-display text-sm font-semibold text-slate-50">
              Breakpoint Slot Calculator
            </h2>
            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-400">Target:</span>
              {([10, 15, 20] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setCalcTarget(t)}
                  className={`px-2 py-0.5 font-mono rounded cursor-pointer ${
                    calcTarget === t
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'bg-slate-950 text-slate-300 border border-slate-800'
                  }`}
                >
                  {t}
                </button>
              ))}
              <span className="text-slate-400 ml-1">Base:</span>
              <input
                type="number"
                min={-10}
                max={20}
                value={calcBasePts}
                onChange={(e) => setCalcBasePts(Number(e.target.value) || 0)}
                className="w-14 bg-slate-950 border border-slate-800 rounded px-2 py-0.5 text-xs font-mono text-slate-100 tabular-nums"
              />
            </div>
          </div>
          <div className="space-y-1 text-xs font-mono text-slate-300 tabular-nums">
            {calcRecipes.map((line, i) => (
              <div key={i} className="truncate">
                · {line}
              </div>
            ))}
          </div>
        </section>
      </div>

      {/* Reference Table 1: Skill Point Conversion & Real Value Efficiency (BEFORE All Decorations Table) */}
      <section className="space-y-3">
        <div className="flex items-end justify-between gap-4 flex-wrap">
          <div className="space-y-1">
            <h2 className="font-display text-base sm:text-lg font-semibold text-slate-50">
              Generation Reference: Skill Point Conversion (%) &amp; Real Slot Value
            </h2>
            <p className="text-xs text-slate-400">
              Converts armor skill points into real saved jewel slots and efficiency % using each skill&rsquo;s best jewel (+4/3s = 0.75 slots/pt, +3/2s = 0.67 slots/pt, +2/1s = 0.50 slots/pt).
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 bg-slate-900 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs">
              <span className="text-slate-400">Test Innate Pts:</span>
              {([2, 3, 4, 5] as const).map((pt) => (
                <button
                  key={pt}
                  type="button"
                  onClick={() => setSampleInnatePts(pt)}
                  className={`px-2 py-0.5 font-mono rounded cursor-pointer tabular-nums ${
                    sampleInnatePts === pt
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'bg-slate-950 text-slate-300 hover:text-slate-100'
                  }`}
                >
                  +{pt}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-lg text-xs">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'shared', label: 'Shared' },
                  { id: 'blademaster', label: 'BM' },
                  { id: 'gunner', label: 'Gunner' },
                ] as const
              ).map((sys) => (
                <button
                  key={sys.id}
                  type="button"
                  onClick={() => setEffSystemFilter(sys.id)}
                  className={`px-2.5 py-1 rounded cursor-pointer ${
                    effSystemFilter === sys.id
                      ? 'bg-slate-800 text-amber-300 font-semibold'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {sys.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-950/70 border-b border-slate-800 text-[11px] text-slate-400">
                  <th className="py-3 px-4 font-medium">Skill</th>
                  <th className="py-3 px-4 font-medium">Best Decoration</th>
                  <th className="py-3 px-4 font-medium">Deco Rate (Pts/Slot · %)</th>
                  <th className="py-3 px-4 font-medium">Real Value / +1 Innate</th>
                  <th className="py-3 px-4 font-medium">
                    At +{sampleInnatePts} Innate (Real Value · %)
                  </th>
                  <th className="py-3 px-4 font-medium">Generation Priority Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 tabular-nums">
                {visibleEffReferences.map((row) => (
                  <tr key={row.skillId} className="hover:bg-slate-800/30">
                    <td className="py-2.5 px-4 font-medium text-slate-100">
                      {row.skillName}
                      {row.system !== 'shared' && (
                        <span
                          className={`ml-1.5 font-mono text-[10px] ${
                            row.system === 'blademaster' ? 'text-amber-400' : 'text-sky-400'
                          }`}
                        >
                          [{row.system === 'blademaster' ? 'BM' : 'GN'}]
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-slate-300">
                      {row.bestDecoPoints > 0
                        ? `${row.bestDecoName} (+${row.bestDecoPoints}/${row.bestDecoSlots}s)`
                        : 'No Decoration'}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-slate-200">
                      {row.bestDecoPoints > 0
                        ? `${row.bestPtsPerSlot.toFixed(2)} pts/s · ${row.decoEfficiencyPct}%`
                        : '—'}
                    </td>
                    <td className="py-2.5 px-4 font-mono text-amber-300 font-medium">
                      {row.realSlotsPerInnatePt.toFixed(2)} slots
                    </td>
                    <td className="py-2.5 px-4 font-mono text-emerald-400 font-semibold">
                      {row.innateRealSlotsSaved.toFixed(2)} slots ({row.innateEfficiencyPct}%)
                    </td>
                    <td className="py-2.5 px-4 text-slate-300">{row.priorityRole}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {effReferences.length > 14 && (
            <div className="px-4 py-2.5 bg-slate-950/60 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400">
              <span className="tabular-nums">
                Showing {visibleEffReferences.length} of {effReferences.length} skills
              </span>
              <button
                type="button"
                onClick={() => setShowFullEffTable((v) => !v)}
                className="px-3 py-1 font-medium bg-slate-800 hover:bg-slate-700 text-amber-300 rounded cursor-pointer"
              >
                {showFullEffTable
                  ? 'Collapse Reference Table'
                  : `Show All ${effReferences.length} Skills`}
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Filters */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-lg overflow-x-auto">
          {TIER_TABS.map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setTierFilter(tab.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap cursor-pointer transition-colors ${
                tierFilter === tab.id
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search skill or jewel name..."
            className="w-full bg-slate-900 border border-slate-800 rounded-lg pl-9 pr-3 py-2 text-xs text-slate-100 placeholder:text-slate-500"
          />
        </div>
      </div>

      {/* Decorations Table */}
      <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-950/60 border-b border-slate-800 text-[11px] text-slate-400">
                <th className="py-3 px-4 font-medium">Decoration</th>
                <th className="py-3 px-4 font-medium">Slots</th>
                <th className="py-3 px-4 font-medium">+ Skill Points</th>
                <th className="py-3 px-4 font-medium">- Skill Points</th>
                <th className="py-3 px-4 font-medium">Efficiency Class</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {filtered.map((d) => {
                const pri = SKILL_MAP[d.primarySkill];
                const sec = d.secondarySkill ? SKILL_MAP[d.secondarySkill] : null;
                return (
                  <tr key={d.id} className="hover:bg-slate-800/30">
                    <td className="py-2.5 px-4 font-medium text-slate-100">
                      {d.name}
                    </td>
                    <td className="py-2.5 px-4">
                      <SlotPips total={d.slotsRequired} used={d.slotsRequired} />
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums text-emerald-400">
                      {pri?.name || d.primarySkill} +{d.primaryPoints}
                    </td>
                    <td className="py-2.5 px-4 font-mono tabular-nums">
                      {sec ? (
                        <span className="text-rose-400">
                          {sec.name} {d.secondaryPoints}
                        </span>
                      ) : (
                        <span className="text-slate-600">None</span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-slate-300">
                      {d.tier === 'support-2-in-1'
                        ? '+2 Support (1-Slot)'
                        : d.tier === 'prio-3-in-2'
                        ? '+3 Priority (2-Slot)'
                        : d.tier === 'prio-4plus-in-3'
                        ? `+${d.primaryPoints} Priority (3-Slot)`
                        : d.tier === 'special-2-in-2'
                        ? '+2 Craft (2-Slot)'
                        : '+1 Priority (1-Slot)'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
