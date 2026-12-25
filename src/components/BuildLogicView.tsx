import { useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { SKILL_MAP } from '../data/skills';
import { BasisGenConfig } from '../engine/genConfig';
import { ArmorPiece, SavedBuild } from '../types/mhfu';
import { SavedBuildsPanel } from './SavedBuildsPanel';
import { AppTab } from './TopBar';

interface BuildLogicViewProps {
  basisGenConfig: BasisGenConfig;
  onSelectTab: (tab: AppTab) => void;
  onUpdateBasisGenConfig: (
    updater: BasisGenConfig | ((prev: BasisGenConfig) => BasisGenConfig)
  ) => void;
  savedBuilds: SavedBuild[];
  armorCatalog: ArmorPiece[];
  onLoadSavedBuild: (build: SavedBuild) => void;
  onDeleteSavedBuild: (id: string) => void;
}

type LogicCategory = 'all' | 'Priorities' | 'Solver' | 'Autogen' | 'Class & Catalog' | 'Workbench & Config';

interface PriorityRow {
  rank: number;
  name: string;
  behavior: string;
  activeState: string;
  command: string;
  file: string;
}

interface GeneratorLogicRow {
  category: Exclude<LogicCategory, 'all'>;
  feature: string;
  mechanism: string;
  command: string;
  source: string;
}

export function BuildLogicView({
  basisGenConfig,
  onSelectTab,
  onUpdateBasisGenConfig,
  savedBuilds,
  armorCatalog,
  onLoadSavedBuild,
  onDeleteSavedBuild,
}: BuildLogicViewProps) {
  const [categoryFilter, setCategoryFilter] = useState<LogicCategory>('all');
  const [query, setQuery] = useState('');

  const priorityRows: PriorityRow[] = useMemo(
    () => [
      {
        rank: 1,
        name: 'Active Skills Top Priority (+10 / +15 / +20)',
        behavior:
          'Requested targets (+2,400 each + tier bonus) and genuinely activated bonus skills (+1,150 combat / +620 utility + tier bonus) outrank raw partial skill totals.',
        activeState: 'Always Enforced',
        command: 'optimizeDecorationsForSet · evaluateSkillPoints',
        file: 'src/engine/slotOptimizer.ts',
      },
      {
        rank: 2,
        name: 'Skip Excessive Unbuildable Partial Points',
        behavior:
          'Penalizes scattered <10 partial points that cannot finish simultaneously and filters out high-clutter mixes (unbuilt <= 14 pts, <= 3 skills) before returning results.',
        activeState: 'Always Enforced',
        command: 'computeUnbuildableMetrics · filterCleanActiveSolutions',
        file: 'src/engine/slotOptimizer.ts',
      },
      {
        rank: 3,
        name: 'Lesser Weapon Slot Priority (0s > 1s > 2s > 3s)',
        behavior:
          'Applies -210 score per weapon slot used and +210 per saved weapon slot so stronger low-slot weapons rank first; post-gen slot tabs hide empty buckets.',
        activeState:
          basisGenConfig.weaponDependence === 'non-weapon'
            ? '0s Tight Mode'
            : `Up to ${basisGenConfig.dependentWeaponSlots}s (0s–3s Tabs)`,
        command: 'getSolutionWeaponSlotsUsed · weaponSlotFilter',
        file: 'src/engine/slotOptimizer.ts',
      },
      {
        rank: 4,
        name: 'Search & Autogen +10 / +15 / +20 Viability',
        behavior:
          'Piece Search chips toggle +10 / +15 / +20 per skill and expand piece budgets (+40/+32) for +20 tiers; Autogen viably rolls +10, +15, and +20 thresholds.',
        activeState: 'Unified Active',
        command: 'setComposerStepSkillPoints · pickViableThresholdForRoll',
        file: 'src/components/SetSolverView.tsx',
      },
      {
        rank: 5,
        name: 'Strict B / G Separation & Standard Class Skills',
        behavior:
          'Never mixes BM & Gunner body pieces; allows BG headpieces while preferring BM-to-BM / G-to-G. Counterpart toggle removed: Gunner shows Gunner+Shared, Blademaster shows BM+Shared.',
        activeState:
          basisGenConfig.hunterClass === 'blademaster' ? 'Blademaster' : 'Gunner',
        command: 'isPieceAllowedForClass · isSkillAllowedForClass · getArmorPieceClassRole',
        file: 'src/engine/slotOptimizer.ts',
      },
      {
        rank: 6,
        name: 'Strict Wildcard OFF & Step 4 None Isolation',
        behavior:
          'When Wildcard/Third is OFF and sets are chosen (e.g. Rathalos Soul + Hypno), only those exact sets appear. Step 4 = None excludes all Piercings, Solo pieces, Torso Inc, and <4 sets.',
        activeState: 'Strict Set & Special Locks',
        command: 'strictPreferredFamilies · excludeSpecialAndPiercing · requiredSpecialQueries · maxDistinctFamilies',
        file: 'src/engine/slotOptimizer.ts',
      },
      {
        rank: 7,
        name: 'Scaling vs Lavish Rarity + G/S/U Slot & Point Priority',
        behavior:
          'Scaling prioritizes R9+R10 when R9 is used, R6–R8 viable, R1–R5 least (1 chunk ok). Lavish focuses R10 & max defense across rarities. Both prioritize G/S/U/X/Z slot & point value.',
        activeState:
          basisGenConfig.rarityPriorityMode === 'lavish' ? 'Lavish (Max R10)' : 'Scaling (R9/R10)',
        command: 'rarityPriorityMode · prepareSearchContext · optimizeDecorationsForSet',
        file: 'src/engine/slotOptimizer.ts',
      },
      {
        rank: 8,
        name: 'Skill Point Conversion (%) & Real Slot Value Math',
        behavior:
          'Weights innate armor points by real saved slots (e.g. HearProtct +4/3s = 133% deco -> 0.75 real slots/pt -> +4 innate = 3.00 slots / 300%, vs +2/1s = 0.50 slots/pt).',
        activeState: 'Active in Gen + Decorations Tab',
        command: 'getSkillEfficiencyReference · getAllSkillEfficiencyReferences',
        file: 'src/engine/slotOptimizer.ts',
      },
      {
        rank: 9,
        name: 'RNG Status Exclusion (Keeps Abnormal Sts Atk Up) + Unified Engine',
        behavior:
          'Exclude Status Effects removes defensive status wards & coatings from Autogen RNG while keeping Abnormal Sts Atk Up (Spc Attack) eligible. Search & Autogen run the exact same solver.',
        activeState: basisGenConfig.excludeStatusEffects ? 'Ailment Wards Excluded' : 'All Status Skills Eligible',
        command: 'excludeStatusEffects · STATUS_EFFECT_SKILLS · rollAutogenBasisSkills',
        file: 'src/engine/slotOptimizer.ts',
      },
      {
        rank: 10,
        name: 'Equipment Totals & Per-Piece Skill Breakdown',
        behavior:
          'Lists clean set names under G-Rank / High Rank / Low Rank headers (no slot clutter in Workbench), total equipment points below, and per-piece skill points under each piece.',
        activeState: 'Active on Results & Workbench',
        command: 'getArmorRankTier · compareArmorPiecesByTierAlpha',
        file: 'src/components/PieceBuilderView.tsx',
      },
    ],
    [basisGenConfig]
  );

  const generatorRows: GeneratorLogicRow[] = useMemo(
    () => [
      {
        category: 'Priorities',
        feature: 'Target & Bonus Active Skill Scoring',
        mechanism:
          'Scores requested active skills at +2,400 (+220 for +20, +100 for +15) and extra unrequested active skills at +1,150 combat / +620 utility (+520/+280 tier bonus).',
        command: 'optimizeDecorationsForSet()',
        source: 'src/engine/slotOptimizer.ts',
      },
      {
        category: 'Priorities',
        feature: 'Unbuildable Partial Point Penalty & Filter',
        mechanism:
          'Tracks unactivated points (<10) that cannot reach 10 with remaining slots, deducts -28/pt -42/skill -24/unfinishable pt, and filters low-clutter sets first.',
        command: 'computeUnbuildableMetrics() / filterCleanActiveSolutions()',
        source: 'src/engine/slotOptimizer.ts',
      },
      {
        category: 'Priorities',
        feature: 'Lesser Weapon Slot Preference',
        mechanism:
          'Deducts 210 score per weapon slot consumed and awards +210 per saved weapon slot; UI renders result tabs for 0s, 1s, 2s, 3s only when builds exist.',
        command: 'getSolutionWeaponSlotsUsed() / slotBucketCounts',
        source: 'src/components/SetSolverView.tsx',
      },
      {
        category: 'Priorities',
        feature: 'Headpiece & Body BM/G Distinction',
        mechanism:
          'Classifies BG-equippable headpieces and shared lvl-2 BG sets vs strict B/G pieces; prefers same-class pieces (+18 vs +10) when efficiency ties.',
        command: 'getArmorPieceClassRole() / getSeparatedArmorCounts()',
        source: 'src/engine/slotOptimizer.ts',
      },
      {
        category: 'Solver',
        feature: 'Candidate Nomination & +20 Budget Scaling',
        mechanism:
          'Scores pieces per slot using target skill weights, effective slots, Torso Inc potential, and preferred family locks; scales slot cap up to 40 when +20 tiers exist.',
        command: 'prepareSearchContext()',
        source: 'src/engine/slotOptimizer.ts',
      },
      {
        category: 'Solver',
        feature: 'Multi-Branch Feasible DFS Pruning',
        mechanism:
          'Explores diverse head/chest/arm branches with suffix upper bounds on armor points, remaining slots, and discrete decoration capacity before full slotting.',
        command: 'collectFeasibleSets()',
        source: 'src/engine/slotOptimizer.ts',
      },
      {
        category: 'Solver',
        feature: 'Canonical Linear Container Packing (Head -> Legs)',
        mechanism:
          'Packs +2/1s, +3/2s, +4/+5/3s, and +1/1s jewels in deterministic Head -> Chest -> Arms -> Waist -> Legs -> Weapon linear order and normalizes equal-slot armor bundles so symmetric Atk/Guard swaps never appear.',
        command: 'packSkillsIntoContainers() / normalizeLinearPlacements()',
        source: 'src/engine/slotOptimizer.ts',
      },
      {
        category: 'Solver',
        feature: 'Flexible Evaluation Budget & Non-Blocking Async Slices',
        mechanism:
          'Dynamically scales set check budgets (e.g. Auto 1.6k–3.6k, Extra 3.2k–5.8k, Deep 5.2k–8.4k) based on target count, +15/+20 tiers, rank breadth, and weapon slots, capped automatically to exact space on strict searches.',
        command: 'computeFlexibleMaxEvals() / searchArmorSetsAsync()',
        source: 'src/engine/slotOptimizer.ts',
      },
      {
        category: 'Solver',
        feature: 'Weapon Upgrade & Similar Variant Advisor',
        mechanism:
          'Checks if 0s achieves equal targets or if 3s unlocks an extra active skill; generates full-family upgrades and fewer-+5-jewel swap variants.',
        command: 'recommendWeaponSlotUpgrade() / generateSimilarBuildVariants()',
        source: 'src/engine/slotOptimizer.ts',
      },
      {
        category: 'Solver',
        feature: 'Strict Step 1–4 Isolation & Required Special Enforcement',
        mechanism:
          'Enforces exact family locking when Wildcard is OFF, strips Piercings/Torso Inc/<4 sets when Step 4 is None, and prunes DFS branches directly onto chosen Step 4 Piercing/Torso Inc/<4 items.',
        command: 'runComposerCompound() / collectFeasibleSets()',
        source: 'src/engine/slotOptimizer.ts',
      },
      {
        category: 'Solver',
        feature: 'Scaling vs Lavish Rarity & G/S/U Slot Scoring',
        mechanism:
          'Applies Scaling (R9+R10 priority, R6-8 viable, R1-5 single-chunk tolerance) or Lavish (Max R10 + defense) alongside +28 G/X/Z, +16 S/U, and +34/+16 3s/2s bonuses.',
        command: 'prepareSearchContext() / optimizeDecorationsForSet()',
        source: 'src/engine/slotOptimizer.ts',
      },
      {
        category: 'Solver',
        feature: 'Point-to-Percent & Real Slot Value Math',
        mechanism:
          'Scores innate armor chunks by real decoration slots saved (+4/3s = 0.75s/pt, +3/2s = 0.67s/pt, +2/1s = 0.50s/pt) and exposes the live reference table on the Decorations tab.',
        command: 'getSkillEfficiencyReference() / getAllSkillEfficiencyReferences()',
        source: 'src/engine/slotOptimizer.ts · src/components/DecorationsView.tsx',
      },
      {
        category: 'Autogen',
        feature: 'Skill RNG Pools (+4-Only vs +3) & Status Filter',
        mechanism:
          'Splits class-legal skills into +4/3s-only and +3/2s pools (respecting BM vs Gunner standard skills) and supports Exclude Status Effects filtering via STATUS_EFFECT_SKILLS.',
        command: 'getAutogenSkillRngPools(hunterClass, excludeStatusEffects)',
        source: 'src/engine/slotOptimizer.ts',
      },
      {
        category: 'Autogen',
        feature: '60/40 Split Roller (+10 / +15 / +20)',
        mechanism:
          'Rolls 60% (+4-only + +3) or 40% (+3 + +3) pairs and selects viable +10, +15, or +20 tiers (at most one +20 target per pair for realistic builds).',
        command: 'rollAutogenBasisSkills() / pickViableThresholdForRoll()',
        source: 'src/engine/slotOptimizer.ts',
      },
      {
        category: 'Class & Catalog',
        feature: 'Standard BM / Gunner / Shared Skill & Torso Inc Catalog',
        mechanism:
          'Enforces standard BM+Shared vs Gunner+Shared skill filtering with no counterpart leakage, and includes all Piercings and Torso Inc pieces (including Black Belt Helm/S/Cap X).',
        command: 'getSkillSystemType() / isSkillAllowedForClass() / getPiercingAndIncompleteChoicesForPool()',
        source: 'src/engine/slotOptimizer.ts',
      },
      {
        category: 'Workbench & Config',
        feature: 'Manual Remaining-Slot What-If Analyzer',
        mechanism:
          'Inspects open armor/weapon containers manually to list exact +1/+2/+3/+4/+5 decoration paths that finish an additional skill without auto-packing.',
        command: 'analyzeRemainingSlots()',
        source: 'src/engine/slotOptimizer.ts',
      },
      {
        category: 'Workbench & Config',
        feature: 'Persistent Manual Basis Config & Offline Import',
        mechanism:
          'Saves BasisGenConfig, custom Athena ASS / CSV / JSON armor pieces, and personal saved loadouts in localStorage for instant offline reload.',
        command: 'loadBasisGenConfig() / saveBasisGenConfig() / parseOfflineArmorInput()',
        source: 'src/engine/genConfig.ts · src/engine/offlineImport.ts',
      },
    ],
    []
  );

  const filteredPriorities = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return priorityRows;
    return priorityRows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.behavior.toLowerCase().includes(q) ||
        r.command.toLowerCase().includes(q) ||
        r.activeState.toLowerCase().includes(q)
    );
  }, [priorityRows, query]);

  const filteredGenerators = useMemo(() => {
    const q = query.trim().toLowerCase();
    return generatorRows.filter((r) => {
      if (categoryFilter !== 'all' && r.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        r.feature.toLowerCase().includes(q) ||
        r.mechanism.toLowerCase().includes(q) ||
        r.command.toLowerCase().includes(q) ||
        r.category.toLowerCase().includes(q)
      );
    });
  }, [generatorRows, categoryFilter, query]);

  const targetSummary =
    basisGenConfig.targets.length > 0
      ? basisGenConfig.targets
          .map((t) => `${SKILL_MAP[t.skillId]?.name || t.skillId} +${t.points}`)
          .join(', ')
      : 'None selected';

  const lockCount = Object.values(basisGenConfig.lockedPieces).filter(Boolean).length;

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-8">
      {/* Header & Interactive Toolbar */}
      <section className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-800 pb-5">
        <div className="space-y-1.5 max-w-2xl">
          <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-50 text-balance">
            Build Priorities, Generator Logics &amp; Engine Commands
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
            Reference table of your active manual build priorities, unified Search and Autogen
            rules, and the exact engine commands driving them.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter rule, logic, or command..."
              className="w-full bg-slate-900 border border-slate-800 rounded-lg pl-9 pr-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500"
            />
          </div>
          <button
            type="button"
            onClick={() => onSelectTab('piece-search')}
            className="px-3.5 py-2 text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Open Piece Search
          </button>
          <button
            type="button"
            onClick={() => onSelectTab('solver')}
            className="px-3.5 py-2 text-xs font-medium bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Open Autogen
          </button>
        </div>
      </section>

      {/* Table 1: Active Manual Priorities */}
      <section className="space-y-3">
        <div className="flex items-baseline justify-between gap-4 flex-wrap">
          <h2 className="font-display text-base sm:text-lg font-semibold text-slate-50">
            01. Active Manual Priorities (Working Rules)
          </h2>
          <span className="text-xs text-slate-400 tabular-nums">
            {filteredPriorities.length} of {priorityRows.length} priorities
          </span>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-950/70 border-b border-slate-800 text-[11px] text-slate-400">
                  <th className="py-3 px-4 font-medium w-14 text-right">#</th>
                  <th className="py-3 px-4 font-medium min-w-[210px]">Priority Rule</th>
                  <th className="py-3 px-4 font-medium min-w-[320px]">Working Logic</th>
                  <th className="py-3 px-4 font-medium min-w-[160px]">Current State</th>
                  <th className="py-3 px-4 font-medium min-w-[230px]">Command / Symbol</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredPriorities.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 px-4 text-center text-slate-400">
                      No priority rules match &ldquo;{query}&rdquo;.
                    </td>
                  </tr>
                ) : (
                  filteredPriorities.map((row) => (
                    <tr key={row.rank} className="hover:bg-slate-800/35 align-top">
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-400 font-semibold">
                        {String(row.rank).padStart(2, '0')}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-100">{row.name}</td>
                      <td className="py-3 px-4 text-slate-300 leading-relaxed">{row.behavior}</td>
                      <td className="py-3 px-4 font-medium text-emerald-400 whitespace-nowrap">
                        {row.activeState}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-300">
                        <div className="text-sky-300">{row.command}</div>
                        <div className="text-slate-500 mt-0.5">{row.file}</div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Table 2: Generator Logics & Commands */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <h2 className="font-display text-base sm:text-lg font-semibold text-slate-50">
            02. Generator Logics, Features &amp; Commands
          </h2>

          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-lg">
            {(
              [
                'all',
                'Priorities',
                'Solver',
                'Autogen',
                'Class & Catalog',
                'Workbench & Config',
              ] as const
            ).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  categoryFilter === cat
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {cat === 'all' ? `All (${generatorRows.length})` : cat}
              </button>
            ))}
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-950/70 border-b border-slate-800 text-[11px] text-slate-400">
                  <th className="py-3 px-4 font-medium min-w-[130px]">Subsystem</th>
                  <th className="py-3 px-4 font-medium min-w-[210px]">Feature</th>
                  <th className="py-3 px-4 font-medium min-w-[330px]">Generator Logic</th>
                  <th className="py-3 px-4 font-medium min-w-[240px]">Code Command / Function</th>
                  <th className="py-3 px-4 font-medium min-w-[170px]">Source File</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredGenerators.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-8 px-4 text-center text-slate-400">
                      No generator features match the active filter.
                    </td>
                  </tr>
                ) : (
                  filteredGenerators.map((row) => (
                    <tr key={row.feature} className="hover:bg-slate-800/35 align-top">
                      <td className="py-3 px-4 font-medium text-amber-300 whitespace-nowrap">
                        {row.category}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-100">{row.feature}</td>
                      <td className="py-3 px-4 text-slate-300 leading-relaxed">{row.mechanism}</td>
                      <td className="py-3 px-4 font-mono text-[11px] text-sky-300">
                        {row.command}
                      </td>
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-400">
                        {row.source}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Table 3: Live Manual Basis Configuration */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <h2 className="font-display text-base sm:text-lg font-semibold text-slate-50">
            03. Live Manual Config State
          </h2>
          <button
            type="button"
            onClick={() => onSelectTab('database')}
            className="text-xs text-amber-400 hover:text-amber-300 font-medium cursor-pointer"
          >
            Manage Database &amp; Defaults
          </button>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-950/70 border-b border-slate-800 text-[11px] text-slate-400">
                  <th className="py-3 px-4 font-medium min-w-[200px]">Manual Parameter</th>
                  <th className="py-3 px-4 font-medium min-w-[240px]">Current Value</th>
                  <th className="py-3 px-4 font-medium min-w-[180px]">Config Key</th>
                  <th className="py-3 px-4 font-medium text-right min-w-[160px]">Quick Toggle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 tabular-nums">
                <tr className="hover:bg-slate-800/35">
                  <td className="py-3 px-4 font-medium text-slate-100">Hunter System</td>
                  <td className="py-3 px-4 text-slate-300">
                    {basisGenConfig.hunterClass === 'blademaster'
                      ? 'Blademaster'
                      : 'Gunner'}
                  </td>
                  <td className="py-3 px-4 font-mono text-[11px] text-slate-400">hunterClass</td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateBasisGenConfig((prev) => ({
                          ...prev,
                          hunterClass:
                            prev.hunterClass === 'blademaster' ? 'gunner' : 'blademaster',
                        }))
                      }
                      className="px-2.5 py-1 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-md cursor-pointer"
                    >
                      Switch Class
                    </button>
                  </td>
                </tr>
                <tr className="hover:bg-slate-800/35">
                  <td className="py-3 px-4 font-medium text-slate-100">Weapon Dependence</td>
                  <td className="py-3 px-4 text-slate-300">
                    {basisGenConfig.weaponDependence === 'non-weapon'
                      ? 'Non-Weapon Tight (0s)'
                      : `Weapon Dependent (up to ${basisGenConfig.dependentWeaponSlots}s)`}
                  </td>
                  <td className="py-3 px-4 font-mono text-[11px] text-slate-400">weaponDependence</td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateBasisGenConfig((prev) => ({
                          ...prev,
                          weaponDependence:
                            prev.weaponDependence === 'non-weapon'
                              ? 'weapon-dependent'
                              : 'non-weapon',
                        }))
                      }
                      className="px-2.5 py-1 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-md cursor-pointer"
                    >
                      Toggle 0s / 3s
                    </button>
                  </td>
                </tr>
                <tr className="hover:bg-slate-800/35">
                  <td className="py-3 px-4 font-medium text-slate-100">
                    Rarity &amp; Slot Priority Mode
                  </td>
                  <td className="py-3 px-4 text-slate-300">
                    {basisGenConfig.rarityPriorityMode === 'lavish'
                      ? 'Lavish (Max R10 + Highest Def + G/S/U Slots)'
                      : 'Scaling (R9+R10 Top, R6–8 Viable, R1–5 1-Chunk Only)'}
                  </td>
                  <td className="py-3 px-4 font-mono text-[11px] text-slate-400">
                    rarityPriorityMode
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateBasisGenConfig((prev) => ({
                          ...prev,
                          rarityPriorityMode:
                            prev.rarityPriorityMode === 'lavish' ? 'scaling' : 'lavish',
                        }))
                      }
                      className="px-2.5 py-1 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-md cursor-pointer"
                    >
                      {basisGenConfig.rarityPriorityMode === 'lavish'
                        ? 'Switch to Scaling'
                        : 'Switch to Lavish'}
                    </button>
                  </td>
                </tr>
                <tr className="hover:bg-slate-800/35">
                  <td className="py-3 px-4 font-medium text-slate-100">
                    Autogen RNG Exclude Status Effects
                  </td>
                  <td className="py-3 px-4 text-slate-300">
                    {basisGenConfig.excludeStatusEffects
                      ? 'Excluded (Poison/Para/Sleep/Stun/Coatings omitted; Abnormal Sts Atk Up kept)'
                      : 'Included (All Class-Valid Skills Eligible)'}
                  </td>
                  <td className="py-3 px-4 font-mono text-[11px] text-slate-400">
                    excludeStatusEffects
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateBasisGenConfig((prev) => ({
                          ...prev,
                          excludeStatusEffects: !prev.excludeStatusEffects,
                        }))
                      }
                      className="px-2.5 py-1 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-md cursor-pointer"
                    >
                      {basisGenConfig.excludeStatusEffects ? 'Include Status' : 'Exclude Status'}
                    </button>
                  </td>
                </tr>
                <tr className="hover:bg-slate-800/35">
                  <td className="py-3 px-4 font-medium text-slate-100">
                    Same Skill Points Across Ranks
                  </td>
                  <td className="py-3 px-4 text-slate-300">
                    {basisGenConfig.prioritizeSameSkillPoints ? 'Enabled' : 'Disabled'}
                  </td>
                  <td className="py-3 px-4 font-mono text-[11px] text-slate-400">
                    prioritizeSameSkillPoints
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateBasisGenConfig((prev) => ({
                          ...prev,
                          prioritizeSameSkillPoints: !prev.prioritizeSameSkillPoints,
                        }))
                      }
                      className="px-2.5 py-1 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-md cursor-pointer"
                    >
                      Toggle
                    </button>
                  </td>
                </tr>
                <tr className="hover:bg-slate-800/35">
                  <td className="py-3 px-4 font-medium text-slate-100">
                    Rank Pool &amp; Search Budget
                  </td>
                  <td className="py-3 px-4 text-slate-300 font-mono">
                    {basisGenConfig.rankPool.toUpperCase()} · {basisGenConfig.searchTimeBudget}
                  </td>
                  <td className="py-3 px-4 font-mono text-[11px] text-slate-400">
                    rankPool · searchTimeBudget
                  </td>
                  <td className="py-3 px-4 text-right text-slate-400">Set in Solver</td>
                </tr>
                <tr className="hover:bg-slate-800/35">
                  <td className="py-3 px-4 font-medium text-slate-100">
                    Active Targets &amp; Piece Locks
                  </td>
                  <td className="py-3 px-4 text-slate-300">
                    {targetSummary} ({lockCount} locked)
                  </td>
                  <td className="py-3 px-4 font-mono text-[11px] text-slate-400">
                    targets · lockedPieces
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => onSelectTab('piece-search')}
                      className="px-2.5 py-1 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-amber-300 rounded-md cursor-pointer"
                    >
                      Edit Targets
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* Section 04: Saved Armor Builds (relocated out of Top Bar) */}
      <section className="space-y-3 pt-2 border-t border-slate-800">
        <div className="flex items-baseline justify-between gap-4 flex-wrap">
          <div>
            <h2 className="font-display text-base sm:text-lg font-semibold text-slate-50">
              04. Saved Armor Builds
            </h2>
            <p className="text-xs text-slate-400">
              Your locally saved loadouts (also shown after Database). Open any build directly in the Piece Workbench.
            </p>
          </div>
          <span className="text-xs font-mono text-amber-300 tabular-nums">
            {savedBuilds.length} saved
          </span>
        </div>
        <SavedBuildsPanel
          builds={savedBuilds}
          armorCatalog={armorCatalog}
          onLoadBuild={onLoadSavedBuild}
          onDeleteBuild={onDeleteSavedBuild}
        />
      </section>
    </div>
  );
}
