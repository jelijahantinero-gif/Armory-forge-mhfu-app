import { useMemo, useState } from 'react';
import { Search, Shield, Wrench } from 'lucide-react';
import {
  buildFullSetNegativeReport,
  FullSetNegativeRow,
  optimizeDecorationsForSet,
} from '../engine/slotOptimizer';
import { ArmorPiece, ArmorRank, ArmorSetSolution } from '../types/mhfu';

interface NegativeSkillsTableViewProps {
  armorCatalog: ArmorPiece[];
  onOpenInWorkbench: (solution: ArmorSetSolution) => void;
}

const RANK_SECTIONS: { rank: ArmorRank; title: string; badgeClass: string; desc: string }[] = [
  {
    rank: 'g',
    title: 'G-Rank Full Sets with Negative Skills',
    badgeClass: 'bg-amber-500/15 border-amber-500/40 text-amber-300',
    desc: 'Complete 5-piece matching-class G-Rank armor sets carrying negative skill points.',
  },
  {
    rank: 'high',
    title: 'High Rank (HR) Full Sets with Negative Skills',
    badgeClass: 'bg-sky-500/15 border-sky-500/40 text-sky-300',
    desc: 'Complete 5-piece matching-class High Rank armor sets carrying negative skill points.',
  },
  {
    rank: 'low',
    title: 'Low Rank (LR) Full Sets with Negative Skills',
    badgeClass: 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300',
    desc: 'Complete 5-piece matching-class Low Rank armor sets carrying negative skill points.',
  },
];

type FixFilter = 'all' | 'zero' | 'weapon' | 'impossible';
type ClassFilter = 'all' | 'blademaster' | 'gunner';
type RankFilter = 'all' | ArmorRank;
type NegativeCategoryId =
  | 'ailment'
  | 'resistances'
  | 'environmental'
  | 'combat'
  | 'defense'
  | 'others';
type CategoryFilter = 'all' | NegativeCategoryId;

const NEGATIVE_CATEGORY_META: {
  id: NegativeCategoryId;
  label: string;
  shortLabel: string;
  badgeClass: string;
  activeBtnClass: string;
  desc: string;
}[] = [
  {
    id: 'ailment',
    label: 'Ailment / Status',
    shortLabel: 'Ailment',
    badgeClass: 'border-purple-500/40 bg-purple-500/15 text-purple-300',
    activeBtnClass: 'bg-purple-500/25 border-purple-400/70 text-purple-200 font-semibold',
    desc: 'Longer poison, paralysis, sleep, or stun duration.',
  },
  {
    id: 'resistances',
    label: 'Resistances',
    shortLabel: 'Resist',
    badgeClass: 'border-cyan-500/40 bg-cyan-500/15 text-cyan-300',
    activeBtnClass: 'bg-cyan-500/25 border-cyan-400/70 text-cyan-200 font-semibold',
    desc: 'Lower Fire, Water, Thunder, Ice, Dragon, or All elemental resistance.',
  },
  {
    id: 'environmental',
    label: 'Environmental',
    shortLabel: 'Env',
    badgeClass: 'border-orange-500/40 bg-orange-500/15 text-orange-300',
    activeBtnClass: 'bg-orange-500/25 border-orange-400/70 text-orange-200 font-semibold',
    desc: 'Increased heat, cold, or lava/terrain damage over time.',
  },
  {
    id: 'combat',
    label: 'Combat',
    shortLabel: 'Combat',
    badgeClass: 'border-rose-500/40 bg-rose-500/15 text-rose-300',
    activeBtnClass: 'bg-rose-500/25 border-rose-400/70 text-rose-200 font-semibold',
    desc: 'Attack, affinity (Expert), sharpness, charge, reload, deviation, stamina, or aggro penalties.',
  },
  {
    id: 'defense',
    label: 'Defense',
    shortLabel: 'Defense',
    badgeClass: 'border-indigo-500/40 bg-indigo-500/15 text-indigo-300',
    activeBtnClass: 'bg-indigo-500/25 border-indigo-400/70 text-indigo-200 font-semibold',
    desc: 'Lower defense, max health, guard, damage taken, or healing effectiveness.',
  },
  {
    id: 'others',
    label: 'Others',
    shortLabel: 'Others',
    badgeClass: 'border-slate-600/60 bg-slate-800/80 text-slate-300',
    activeBtnClass: 'bg-slate-700 border-slate-400/70 text-slate-100 font-semibold',
    desc: 'Luck, gathering, whim, map, hunger, BBQ, item duration, and combine penalties.',
  },
];

const NEGATIVE_CATEGORY_MAP: Record<string, NegativeCategoryId> = {
  // Ailment / Status
  poison: 'ailment',
  paralysis: 'ailment',
  sleep: 'ailment',
  faint: 'ailment',
  fatigue: 'ailment',
  status_res: 'ailment',
  antiseptic: 'ailment',
  snow_res: 'ailment',
  // Resistances
  all_resist: 'resistances',
  fire_res: 'resistances',
  water_res: 'resistances',
  thunder_res: 'resistances',
  ice_res: 'resistances',
  dragon_res: 'resistances',
  // Environmental
  heat_res: 'environmental',
  cold_res: 'environmental',
  terrain: 'environmental',
  // Combat
  attack: 'combat',
  expert: 'combat',
  sharpness: 'combat',
  fast_charge: 'combat',
  reload: 'combat',
  precision: 'combat',
  sharpener: 'combat',
  stamina: 'combat',
  sense: 'combat',
  potential: 'combat',
  // Defense
  defense: 'defense',
  health: 'defense',
  guard: 'defense',
  protection: 'defense',
  rec_speed: 'defense',
  rec_level: 'defense',
  eating: 'defense',
  // Others
  fate: 'others',
  gathering: 'others',
  whim: 'others',
  map: 'others',
  bbq: 'others',
  hunger: 'others',
  everlasting: 'others',
  mix_suc_rate: 'others',
};

function getNegativeSkillCategory(skillId: string): NegativeCategoryId {
  return NEGATIVE_CATEGORY_MAP[skillId] ?? 'others';
}

const NEGATIVE_CATEGORY_META_BY_ID = Object.fromEntries(
  NEGATIVE_CATEGORY_META.map((c) => [c.id, c])
) as Record<NegativeCategoryId, (typeof NEGATIVE_CATEGORY_META)[number]>;

export function NegativeSkillsTableView({
  armorCatalog,
  onOpenInWorkbench,
}: NegativeSkillsTableViewProps) {
  const [classFilter, setClassFilter] = useState<ClassFilter>('all');
  const [rankFilter, setRankFilter] = useState<RankFilter>('all');
  const [fixFilter, setFixFilter] = useState<FixFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [skillFilter, setSkillFilter] = useState<string>('all');
  const [includeMinor, setIncludeMinor] = useState<boolean>(false);
  const [query, setQuery] = useState<string>('');

  const allRows = useMemo(() => buildFullSetNegativeReport(armorCatalog), [armorCatalog]);

  const activeOnlyCount = useMemo(
    () => allRows.filter((r) => r.negativeSkills.length > 0).length,
    [allRows]
  );

  const negativeSkillOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of allRows) {
      for (const ns of r.negativeSkills) {
        map.set(ns.skillId, ns.skillName);
      }
      if (includeMinor) {
        for (const mn of r.minorNegatives) {
          map.set(mn.skillId, mn.skillName);
        }
      }
    }
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [allRows, includeMinor]);

  const filteredRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allRows.filter((row) => {
      if (!includeMinor && row.negativeSkills.length === 0) return false;
      if (classFilter !== 'all' && row.hunterClass !== classFilter) return false;
      if (rankFilter !== 'all' && row.rank !== rankFilter) return false;

      if (fixFilter === 'zero' && (row.negativeSkills.length === 0 || row.minWeaponSlotsForAll !== 0)) {
        return false;
      }
      if (
        fixFilter === 'weapon' &&
        (row.negativeSkills.length === 0 ||
          row.minWeaponSlotsForAll === null ||
          row.minWeaponSlotsForAll === 0)
      ) {
        return false;
      }
      if (fixFilter === 'impossible' && row.minWeaponSlotsForAll !== null) {
        return false;
      }

      if (categoryFilter !== 'all') {
        const hitActiveCat = row.negativeSkills.some(
          (n) => getNegativeSkillCategory(n.skillId) === categoryFilter
        );
        const hitMinorCat =
          includeMinor &&
          row.minorNegatives.some(
            (m) => getNegativeSkillCategory(m.skillId) === categoryFilter
          );
        if (!hitActiveCat && !hitMinorCat) return false;
      }

      if (skillFilter !== 'all') {
        const hitActive = row.negativeSkills.some((n) => n.skillId === skillFilter);
        const hitMinor = includeMinor && row.minorNegatives.some((m) => m.skillId === skillFilter);
        if (!hitActive && !hitMinor) return false;
      }

      if (!q) return true;
      const haystack = [
        row.familyName,
        row.hunterClass,
        ...row.positiveSkills.map((p) => `${p.skillName} ${p.label}`),
        ...row.negativeSkills.map(
          (n) =>
            `${n.skillName} ${n.activeLabel} ${n.decoSummary} ${
              NEGATIVE_CATEGORY_META_BY_ID[getNegativeSkillCategory(n.skillId)].label
            }`
        ),
        ...row.minorNegatives.map((m) => m.skillName),
        row.allFixDecoSummary,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [allRows, includeMinor, classFilter, rankFilter, fixFilter, categoryFilter, skillFilter, query]);

  const categoryBreakdownByRank = useMemo(() => {
    const baseRows = allRows.filter((row) => {
      if (!includeMinor && row.negativeSkills.length === 0) return false;
      if (classFilter !== 'all' && row.hunterClass !== classFilter) return false;
      if (fixFilter === 'zero' && (row.negativeSkills.length === 0 || row.minWeaponSlotsForAll !== 0)) {
        return false;
      }
      if (
        fixFilter === 'weapon' &&
        (row.negativeSkills.length === 0 ||
          row.minWeaponSlotsForAll === null ||
          row.minWeaponSlotsForAll === 0)
      ) {
        return false;
      }
      if (fixFilter === 'impossible' && row.minWeaponSlotsForAll !== null) {
        return false;
      }
      return true;
    });

    type SkillCountEntry = { skillId: string; skillName: string; count: number };
    const result = NEGATIVE_CATEGORY_META.map((meta) => {
      const byRank: Record<ArmorRank, Map<string, SkillCountEntry>> = {
        g: new Map(),
        high: new Map(),
        low: new Map(),
      };
      const rankSetCounts: Record<ArmorRank, number> = { g: 0, high: 0, low: 0 };

      for (const row of baseRows) {
        const seenInRow = new Set<string>();
        for (const ns of row.negativeSkills) {
          if (getNegativeSkillCategory(ns.skillId) !== meta.id) continue;
          seenInRow.add(ns.skillId);
          const cur = byRank[row.rank].get(ns.skillId) || {
            skillId: ns.skillId,
            skillName: ns.skillName,
            count: 0,
          };
          cur.count += 1;
          byRank[row.rank].set(ns.skillId, cur);
        }
        if (includeMinor) {
          for (const mn of row.minorNegatives) {
            if (getNegativeSkillCategory(mn.skillId) !== meta.id) continue;
            if (seenInRow.has(mn.skillId)) continue;
            seenInRow.add(mn.skillId);
            const cur = byRank[row.rank].get(mn.skillId) || {
              skillId: mn.skillId,
              skillName: mn.skillName,
              count: 0,
            };
            cur.count += 1;
            byRank[row.rank].set(mn.skillId, cur);
          }
        }
        if (seenInRow.size > 0) {
          rankSetCounts[row.rank] += 1;
        }
      }

      const sortEntries = (m: Map<string, SkillCountEntry>) =>
        Array.from(m.values()).sort((a, b) => b.count - a.count || a.skillName.localeCompare(b.skillName));

      return {
        meta,
        ranks: {
          g: sortEntries(byRank.g),
          high: sortEntries(byRank.high),
          low: sortEntries(byRank.low),
        },
        rankSetCounts,
        totalSets: rankSetCounts.g + rankSetCounts.high + rankSetCounts.low,
      };
    });

    return result;
  }, [allRows, includeMinor, classFilter, fixFilter]);

  const summary = useMemo(() => {
    const byRank: Record<ArmorRank, number> = { g: 0, high: 0, low: 0 };
    let fix0 = 0;
    let fixW = 0;
    let noFix = 0;
    for (const r of allRows) {
      if (r.negativeSkills.length === 0) continue;
      byRank[r.rank] += 1;
      if (r.minWeaponSlotsForAll === 0) fix0 += 1;
      else if (r.minWeaponSlotsForAll !== null) fixW += 1;
      else noFix += 1;
    }
    return { byRank, fix0, fixW, noFix };
  }, [allRows]);

  const handleOpenWorkbench = (row: FullSetNegativeRow) => {
    const ws = row.minWeaponSlotsForAll ?? 0;
    const sol = optimizeDecorationsForSet(row.pieces, {
      hunterClass: row.hunterClass,
      weaponSlots: ws,
      targets: [],
      allowPointOvershoot: true,
    });
    if (sol) {
      onOpenInWorkbench({
        ...sol,
        placements: row.allFixPlacements.length > 0 ? row.allFixPlacements : sol.placements,
      });
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Header */}
      <div className="border-b border-slate-800 pb-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1 max-w-3xl">
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-50 tracking-tight">
              Full-Set Negative Skills Reference Table
            </h1>
            <p className="text-xs sm:text-sm text-slate-400">
              Complete list of matching-class 5-piece armor sets carrying negative skills separated
              by G-Rank, High Rank (HR), and Low Rank (LR), showing whether decorating out each
              negative threshold is possible with armor slots (0s) or weapon slots (1s–3s).
            </p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono tabular-nums shrink-0">
            <div className="bg-slate-900 border border-slate-800 rounded-lg px-3 py-2">
              <div className="text-[10px] text-slate-400 font-sans">Active Neg Sets</div>
              <div className="text-slate-100 font-semibold">
                {activeOnlyCount}{' '}
                <span className="text-[10px] text-slate-400 font-normal">
                  ({summary.byRank.g}G / {summary.byRank.high}H / {summary.byRank.low}L)
                </span>
              </div>
            </div>
            <div className="bg-slate-900 border border-emerald-500/30 rounded-lg px-3 py-2">
              <div className="text-[10px] text-emerald-300 font-sans">Fixable (0s Armor)</div>
              <div className="text-emerald-300 font-semibold">{summary.fix0}</div>
            </div>
            <div className="bg-slate-900 border border-amber-500/30 rounded-lg px-3 py-2">
              <div className="text-[10px] text-amber-300 font-sans">Needs Weapon (1–3s)</div>
              <div className="text-amber-300 font-semibold">{summary.fixW}</div>
            </div>
            <div className="bg-slate-900 border border-rose-500/30 rounded-lg px-3 py-2">
              <div className="text-[10px] text-rose-300 font-sans">Cannot Fix All</div>
              <div className="text-rose-300 font-semibold">{summary.noFix}</div>
            </div>
          </div>
        </div>

        {/* Filter Bar */}
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-3 flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search set name, negative skill, jewel (e.g. Narga X, Health, Defense)..."
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-950 border border-slate-800 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
            />
          </div>

          <div className="flex gap-1 p-0.5 bg-slate-950 border border-slate-800 rounded-lg">
            {(
              [
                { id: 'all', label: 'All Ranks' },
                { id: 'g', label: 'G' },
                { id: 'high', label: 'HR' },
                { id: 'low', label: 'LR' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRankFilter(opt.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                  rankFilter === opt.id
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="flex gap-1 p-0.5 bg-slate-950 border border-slate-800 rounded-lg">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'blademaster', label: 'BM' },
                { id: 'gunner', label: 'GN' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setClassFilter(opt.id)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md cursor-pointer ${
                  classFilter === opt.id
                    ? 'bg-slate-800 text-amber-300 font-semibold'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <select
            value={fixFilter}
            onChange={(e) => setFixFilter(e.target.value as FixFilter)}
            className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-200"
          >
            <option value="all">Fix: All</option>
            <option value="zero">Fixable w/ 0s Weapon</option>
            <option value="weapon">Needs 1–3s Weapon</option>
            <option value="impossible">Cannot Fix All</option>
          </select>

          <select
            value={skillFilter}
            onChange={(e) => setSkillFilter(e.target.value)}
            className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 max-w-[180px]"
          >
            <option value="all">Neg Skill: All</option>
            {negativeSkillOptions.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>

          <label className="inline-flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer select-none px-2">
            <input
              type="checkbox"
              checked={includeMinor}
              onChange={(e) => setIncludeMinor(e.target.checked)}
              className="rounded border-slate-700 bg-slate-950 text-amber-500"
            />
            <span>Include minor (-1 to -9)</span>
          </label>
        </div>

        {/* Category Filter Strip */}
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="font-semibold text-slate-400 mr-1">Category:</span>
          <button
            type="button"
            onClick={() => {
              setCategoryFilter('all');
              setSkillFilter('all');
            }}
            className={`px-2.5 py-1 rounded-md border cursor-pointer whitespace-nowrap transition-colors ${
              categoryFilter === 'all'
                ? 'bg-amber-500/20 border-amber-500/60 text-amber-200 font-semibold'
                : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-100'
            }`}
          >
            All Categories
          </button>
          {categoryBreakdownByRank.map(({ meta, totalSets }) => (
            <button
              key={meta.id}
              type="button"
              onClick={() => {
                setCategoryFilter((prev) => (prev === meta.id ? 'all' : meta.id));
                setSkillFilter('all');
              }}
              title={meta.desc}
              className={`px-2.5 py-1 rounded-md border cursor-pointer whitespace-nowrap transition-colors tabular-nums ${
                categoryFilter === meta.id
                  ? meta.activeBtnClass
                  : 'bg-slate-950 border-slate-800 text-slate-300 hover:text-slate-100'
              }`}
            >
              {meta.label} <span className="font-mono opacity-75">({totalSets})</span>
            </button>
          ))}
        </div>
      </div>

      {/* Category Breakdown Matrix Separated by G / HR / LR */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between gap-3 flex-wrap">
          <h2 className="font-display text-base sm:text-lg font-semibold text-slate-100">
            Negative Skills by Category (G / HR / LR)
          </h2>
          <p className="text-xs text-slate-400">
            Click any category or skill chip to filter the rank tables below.
          </p>
        </div>
        <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-separate border-spacing-0 min-w-[760px] text-xs">
              <thead>
                <tr className="bg-slate-950 text-[11px] font-semibold text-slate-400">
                  <th className="py-2.5 px-3 w-[195px] border-b border-r border-slate-800">Category</th>
                  <th className="py-2.5 px-3 w-1/3 border-b border-r border-slate-800 text-amber-300">
                    G-Rank (G)
                  </th>
                  <th className="py-2.5 px-3 w-1/3 border-b border-r border-slate-800 text-sky-300">
                    High Rank (HR)
                  </th>
                  <th className="py-2.5 px-3 w-1/3 border-b border-slate-800 text-emerald-300">
                    Low Rank (LR)
                  </th>
                </tr>
              </thead>
              <tbody>
                {categoryBreakdownByRank.map(({ meta, ranks, rankSetCounts }) => {
                  const isCatActive = categoryFilter === meta.id;
                  return (
                    <tr
                      key={meta.id}
                      className={`align-top [&>td]:border-b [&>td]:border-slate-800/70 ${
                        isCatActive ? 'bg-slate-800/40' : 'hover:bg-slate-800/20'
                      }`}
                    >
                      <td className="py-2.5 px-3 border-r border-slate-800">
                        <button
                          type="button"
                          onClick={() => {
                            setCategoryFilter((prev) => (prev === meta.id ? 'all' : meta.id));
                            setSkillFilter('all');
                          }}
                          className="text-left cursor-pointer group space-y-1 w-full"
                        >
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${meta.badgeClass}`}
                            >
                              {meta.label}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400 leading-snug group-hover:text-slate-300">
                            {meta.desc}
                          </div>
                        </button>
                      </td>
                      {(['g', 'high', 'low'] as const).map((rk) => (
                        <td
                          key={rk}
                          className={`py-2.5 px-3 ${
                            rk !== 'low' ? 'border-r border-slate-800/70' : ''
                          }`}
                        >
                          {ranks[rk].length === 0 ? (
                            <span className="text-[11px] text-slate-500">None</span>
                          ) : (
                            <div className="space-y-1.5">
                              <div className="flex flex-wrap gap-1">
                                {ranks[rk].map((entry) => {
                                  const isPicked =
                                    skillFilter === entry.skillId && rankFilter === rk;
                                  return (
                                    <button
                                      key={`${meta.id}-${rk}-${entry.skillId}`}
                                      type="button"
                                      onClick={() => {
                                        if (isPicked) {
                                          setSkillFilter('all');
                                          setRankFilter('all');
                                        } else {
                                          setCategoryFilter(meta.id);
                                          setSkillFilter(entry.skillId);
                                          setRankFilter(rk);
                                        }
                                      }}
                                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[11px] font-mono cursor-pointer transition-colors tabular-nums ${
                                        isPicked
                                          ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
                                          : 'bg-slate-950 border-slate-800 text-slate-200 hover:border-amber-500/50 hover:text-amber-200'
                                      }`}
                                    >
                                      <span>{entry.skillName}</span>
                                      <span className="opacity-70">×{entry.count}</span>
                                    </button>
                                  );
                                })}
                              </div>
                              <div className="text-[10px] font-mono text-slate-500 tabular-nums">
                                {rankSetCounts[rk]} full {rankSetCounts[rk] === 1 ? 'set' : 'sets'}
                              </div>
                            </div>
                          )}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Rank-Separated Tables */}
      <div className="space-y-8">
        {RANK_SECTIONS.filter((sec) => rankFilter === 'all' || rankFilter === sec.rank).map(
          (sec) => {
            const sectionRows = filteredRows.filter((r) => r.rank === sec.rank);
            return (
              <section key={sec.rank} className="space-y-3">
                <div className="flex items-baseline justify-between gap-3 flex-wrap">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <span
                      className={`text-[11px] font-mono font-semibold px-2 py-0.5 rounded border ${sec.badgeClass}`}
                    >
                      {sec.rank === 'g' ? 'G-RANK' : sec.rank === 'high' ? 'HIGH RANK' : 'LOW RANK'}
                    </span>
                    <h2 className="font-display text-base sm:text-lg font-semibold text-slate-100">
                      {sec.title}
                    </h2>
                    <span className="text-xs font-mono text-slate-400 tabular-nums">
                      ({sectionRows.length})
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">{sec.desc}</p>
                </div>

                {sectionRows.length === 0 ? (
                  <div className="bg-slate-900 border border-slate-800 rounded-xl p-6 text-xs text-slate-400">
                    No sets match the current filters in this rank.
                  </div>
                ) : (
                  <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-separate border-spacing-0 min-w-[920px] text-xs">
                        <thead>
                          <tr className="bg-slate-950 text-[11px] font-semibold text-slate-400">
                            <th className="py-2.5 px-3 w-[190px] min-w-[155px] sticky left-0 z-20 bg-slate-950 border-b border-r border-slate-800 shadow-[2px_0_8px_rgba(0,0,0,0.3)]">
                              Full Armor Set
                            </th>
                            <th className="py-2.5 px-3 w-[110px] border-b border-slate-800">Tier / Slots</th>
                            <th className="py-2.5 px-3 w-[195px] border-b border-slate-800">Active Positive Skills</th>
                            <th className="py-2.5 px-3 w-[220px] border-b border-slate-800">Negative Skill(s)</th>
                            <th className="py-2.5 px-3 w-[130px] border-b border-slate-800">Decorate Out?</th>
                            <th className="py-2.5 px-3 border-b border-slate-800">Jewels Needed / Slots Left</th>
                            <th className="py-2.5 px-3 w-[95px] text-right border-b border-slate-800">Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {sectionRows.map((row) => {
                            const hasActiveNeg = row.negativeSkills.length > 0;
                            return (
                              <tr
                                key={row.id}
                                className="group hover:bg-slate-800/30 align-top [&>td]:border-b [&>td]:border-slate-800/70"
                              >
                                <td className="py-2.5 px-3 sticky left-0 z-10 bg-slate-900 group-hover:bg-slate-800 border-r border-slate-800 shadow-[2px_0_8px_rgba(0,0,0,0.28)]">
                                  <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-semibold text-slate-100">
                                      {row.familyName}
                                    </span>
                                    <span
                                      className={`text-[10px] font-mono px-1 rounded border ${
                                        row.hunterClass === 'blademaster'
                                          ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                                          : 'border-sky-500/40 bg-sky-500/10 text-sky-300'
                                      }`}
                                    >
                                      {row.hunterClass === 'blademaster' ? 'BM' : 'GN'}
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-slate-500 flex items-center gap-1 mt-0.5 tabular-nums">
                                    <Shield className="w-3 h-3" />
                                    Def {row.totalDefense}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3 font-mono text-[11px] tabular-nums text-slate-300">
                                  <div>
                                    {row.minRarity === row.maxRarity
                                      ? `R${row.maxRarity}`
                                      : `R${row.minRarity}–${row.maxRarity}`}
                                  </div>
                                  <div className="text-slate-400">
                                    {row.totalArmorSlots}s total (
                                    {(['head', 'chest', 'arms', 'waist', 'legs'] as const)
                                      .map((s) => row.pieces[s].slots)
                                      .join('-')}
                                    )
                                  </div>
                                </td>
                                <td className="py-2.5 px-3">
                                  {row.positiveSkills.length === 0 ? (
                                    <span className="text-slate-500">—</span>
                                  ) : (
                                    <div className="space-y-0.5">
                                      {row.positiveSkills.map((p) => (
                                        <div key={p.skillId} className="text-emerald-300/90 tabular-nums">
                                          {p.label}{' '}
                                          <span className="font-mono text-[10px] text-slate-400">
                                            (+{p.points})
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </td>
                                <td className="py-2.5 px-3">
                                  <div className="space-y-1">
                                    {row.negativeSkills.map((ns) => {
                                      const catMeta =
                                        NEGATIVE_CATEGORY_META_BY_ID[
                                          getNegativeSkillCategory(ns.skillId)
                                        ];
                                      return (
                                        <div key={ns.skillId} className="tabular-nums flex flex-wrap items-center gap-1">
                                          <span
                                            className={`text-[9px] font-semibold px-1 py-0.5 rounded border ${catMeta.badgeClass}`}
                                            title={catMeta.label}
                                          >
                                            {catMeta.shortLabel}
                                          </span>
                                          <span className="text-rose-400 font-medium">
                                            {ns.activeLabel}
                                          </span>
                                          <span className="font-mono text-[11px] text-rose-300/90">
                                            ({ns.skillName} {ns.points}, needs +{ns.pointsToNegate})
                                          </span>
                                        </div>
                                      );
                                    })}
                                    {includeMinor && row.minorNegatives.length > 0 && (
                                      <div className="text-[11px] text-slate-400 flex flex-wrap gap-1.5 pt-0.5">
                                        {row.minorNegatives.map((mn) => {
                                          const catMeta =
                                            NEGATIVE_CATEGORY_META_BY_ID[
                                              getNegativeSkillCategory(mn.skillId)
                                            ];
                                          return (
                                            <span
                                              key={mn.skillId}
                                              className="inline-flex items-center gap-1 font-mono"
                                            >
                                              <span
                                                className={`text-[9px] px-1 rounded border opacity-80 ${catMeta.badgeClass}`}
                                              >
                                                {catMeta.shortLabel}
                                              </span>
                                              {mn.skillName} {mn.points}
                                            </span>
                                          );
                                        })}
                                      </div>
                                    )}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3">
                                  {!hasActiveNeg ? (
                                    <span className="inline-block text-[11px] px-2 py-0.5 rounded border border-slate-700 bg-slate-950 text-slate-400">
                                      Not triggered
                                    </span>
                                  ) : row.minWeaponSlotsForAll === 0 ? (
                                    <span className="inline-block text-[11px] font-medium px-2 py-0.5 rounded border border-emerald-500/40 bg-emerald-500/15 text-emerald-300">
                                      Yes (0s Weapon)
                                    </span>
                                  ) : row.minWeaponSlotsForAll !== null ? (
                                    <span className="inline-block text-[11px] font-medium px-2 py-0.5 rounded border border-amber-500/40 bg-amber-500/15 text-amber-300">
                                      Yes ({row.minWeaponSlotsForAll}s Weapon)
                                    </span>
                                  ) : (
                                    <span className="inline-block text-[11px] font-medium px-2 py-0.5 rounded border border-rose-500/40 bg-rose-500/15 text-rose-300">
                                      No (Even 3s)
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 px-3">
                                  {!hasActiveNeg ? (
                                    <span className="text-slate-500">Minor points only</span>
                                  ) : row.minWeaponSlotsForAll !== null ? (
                                    <div className="space-y-0.5 tabular-nums">
                                      <div className="text-slate-200 font-mono text-[11px]">
                                        {row.allFixDecoSummary}
                                      </div>
                                      <div className="text-[11px] text-slate-400">
                                        Uses {row.allFixSlotsUsed}s ·{' '}
                                        {row.allFixSlotsRemainingArmor} armor slots left
                                      </div>
                                    </div>
                                  ) : (
                                    <div className="space-y-0.5 text-[11px] text-slate-400">
                                      {row.negativeSkills.map((ns) => (
                                        <div key={ns.skillId} className="font-mono">
                                          {ns.skillName}:{' '}
                                          {ns.minWeaponSlotsToFix !== null
                                            ? `${ns.decoSummary} (${ns.minWeaponSlotsToFix}s wpn)`
                                            : ns.decoSummary}
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 text-right">
                                  <button
                                    type="button"
                                    onClick={() => handleOpenWorkbench(row)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium bg-slate-800 hover:bg-slate-700 text-amber-300 rounded cursor-pointer whitespace-nowrap"
                                  >
                                    <Wrench className="w-3 h-3" />
                                    Workbench
                                  </button>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </section>
            );
          }
        )}
      </div>
    </div>
  );
}
