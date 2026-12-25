import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Clock,
  Dices,
  Layers,
  Loader2,
  Lock,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  Search,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Unlock,
  Wrench,
} from 'lucide-react';
import { SKILL_MAP, SKILLS } from '../data/skills';
import {
  analyzeRemainingSlots,
  analyzeSkillBridgeReferences,
  ArmorRankTier,
  AutogenRngCombinedUtilityPreset,
  AutogenSkillRollResult,
  buildPoolFamilyCounts,
  compareArmorPiecesByTierAlpha,
  countFivePointDecos,
  doesArmorPieceMatchQuery,
  generateSimilarBuildVariants,
  getArmorFamiliesForPool,
  getArmorPieceClassRole,
  getArmorRankTier,
  getArmorRankTierLabel,
  getAutogenSkillRngPools,
  getNegativeSkillFixInfo,
  getPiercingAndIncompleteChoicesForPool,
  getSkillSystemType,
  groupSolutionsByRedundancy,
  GunnerWeaponMode,
  isFullSingleFamilySet,
  isPieceAllowedForClass,
  isSkillAllowedForClass,
  isSkillAllowedForGunnerWeapon,
  recommendWeaponSlotUpgrade,
  rollAutogenBasisSkills,
  rollAutogenCombinedUtilities,
  searchArmorSetsAsync,
  searchAutogenWithVariationsAsync,
  SearchGenerationStats,
  SearchProgress,
  SPECIAL_ALL_PIERCINGS_QUERY,
} from '../engine/slotOptimizer';
import {
  BasisGenConfig,
  RankPoolMode,
  SearchTimeBudget,
} from '../engine/genConfig';
import {
  ArmorComposerStep,
  ArmorPiece,
  ArmorRank,
  ArmorSetSolution,
  ArmorSlot,
  ContainerName,
  SimilarBuildVariant,
  WeaponSlotRecommendation,
} from '../types/mhfu';
import { SlotPips } from './SlotPips';

export interface SolverInitialConfig {
  hunterClass: 'blademaster' | 'gunner';
  weaponSlots: 0 | 1 | 2 | 3;
  targets: { skillId: string; points: number }[];
  presetId?: string | null;
  suggestedLocks?: Partial<Record<ArmorSlot, string>>;
}

interface SetSolverViewProps {
  solverMode?: 'piece-search' | 'autogen';
  armorCatalog: ArmorPiece[];
  basisGenConfig: BasisGenConfig;
  onUpdateBasisGenConfig: (
    updater: BasisGenConfig | ((prev: BasisGenConfig) => BasisGenConfig)
  ) => void;
  initialConfig?: SolverInitialConfig | null;
  onOpenInWorkbench: (solution: ArmorSetSolution) => void;
  onSaveBuild: (solution: ArmorSetSolution, label: string) => void;
  savedCount?: number;
  onOpenSaved?: () => void;
}

const SLOT_ORDER: { key: ArmorSlot; label: string }[] = [
  { key: 'head', label: 'Head' },
  { key: 'chest', label: 'Chest' },
  { key: 'arms', label: 'Arms' },
  { key: 'waist', label: 'Waist' },
  { key: 'legs', label: 'Legs' },
];

const DEFAULT_COMPOSER_STEPS: ArmorComposerStep[] = [
  {
    id: 'step-1',
    label: 'First Search',
    familyQuery: 'any',
    selectedSkills: [],
  },
  {
    id: 'step-2',
    label: 'Second',
    familyQuery: 'any',
    selectedSkills: [],
  },
  {
    id: 'step-3',
    label: 'Third',
    familyQuery: 'none',
    selectedSkills: [],
  },
  {
    id: 'step-4',
    label: 'Piercings & Incomplete Sets',
    familyQuery: 'none',
    selectedSkills: [],
  },
];

const AUTOGEN_COMBINED_UTILITIES: {
  id: string;
  label: string;
  hunterClass: 'blademaster' | 'gunner' | 'both';
  targets: { skillId: string; points: number }[];
}[] = [
  {
    id: 'cu-fencing-unsheathe',
    label: 'Fencing + Unsheathe + Constitutn',
    hunterClass: 'blademaster',
    targets: [
      { skillId: 'fencing', points: 10 },
      { skillId: 'unsheathe', points: 10 },
      { skillId: 'constitution', points: 10 },
    ],
  },
  {
    id: 'cu-hge-sharp-expert',
    label: 'HGE + Sharpness+1 + Expert',
    hunterClass: 'blademaster',
    targets: [
      { skillId: 'hearing', points: 15 },
      { skillId: 'handicraft', points: 10 },
      { skillId: 'expert', points: 10 },
    ],
  },
  {
    id: 'cu-hp-const-expert',
    label: 'HearProtct + Constitutn + Expert',
    hunterClass: 'both',
    targets: [
      { skillId: 'hearing', points: 10 },
      { skillId: 'constitution', points: 10 },
      { skillId: 'expert', points: 10 },
    ],
  },
  {
    id: 'cu-wide-gun-prot',
    label: 'Wide-Area+2 + Gunnery + Protection',
    hunterClass: 'both',
    targets: [
      { skillId: 'wide_area', points: 20 },
      { skillId: 'gunnery', points: 10 },
      { skillId: 'protection', points: 10 },
    ],
  },
  {
    id: 'cu-evade-sharp',
    label: 'Evade+2 + Sharpness+1 + Sharpener',
    hunterClass: 'blademaster',
    targets: [
      { skillId: 'evade', points: 15 },
      { skillId: 'handicraft', points: 10 },
      { skillId: 'sharpener', points: 10 },
    ],
  },
  {
    id: 'cu-gun-normal-evade',
    label: 'NormalS Up + Evade+2 + Earplug',
    hunterClass: 'gunner',
    targets: [
      { skillId: 'normal_up', points: 10 },
      { skillId: 'evade', points: 15 },
      { skillId: 'hearing', points: 10 },
    ],
  },
  {
    id: 'cu-gun-pierce-cap',
    label: 'PierceS Up + Evade+1 + Capacity+1',
    hunterClass: 'gunner',
    targets: [
      { skillId: 'pierce_up', points: 10 },
      { skillId: 'evade', points: 10 },
      { skillId: 'loading', points: 10 },
    ],
  },
  {
    id: 'cu-gun-pellet-evade',
    label: 'PelletS Up + Evade+2 + Detect',
    hunterClass: 'gunner',
    targets: [
      { skillId: 'pellet_up', points: 10 },
      { skillId: 'evade', points: 15 },
      { skillId: 'autotracker', points: 10 },
    ],
  },
  {
    id: 'cu-atk20-expert20',
    label: 'Attack Up (L) +20 + Reckless +3 (+20)',
    hunterClass: 'both',
    targets: [
      { skillId: 'attack', points: 20 },
      { skillId: 'expert', points: 20 },
    ],
  },
  {
    id: 'cu-guard20-sharp',
    label: 'Guard+2 (+20) + Sharpness+1',
    hunterClass: 'blademaster',
    targets: [
      { skillId: 'guard', points: 20 },
      { skillId: 'handicraft', points: 10 },
    ],
  },
  {
    id: 'cu-wind20-hge',
    label: 'Dragon Wind +20 + HGE',
    hunterClass: 'both',
    targets: [
      { skillId: 'wind_res', points: 20 },
      { skillId: 'hearing', points: 15 },
    ],
  },
  {
    id: 'cu-recspeed20-wide20',
    label: 'Rec Speed +2 (+20) + Wide-Area +2',
    hunterClass: 'both',
    targets: [
      { skillId: 'rec_speed', points: 20 },
      { skillId: 'wide_area', points: 20 },
    ],
  },
];

const AUTOGEN_QUICK_UTILITY_SKILLS: { skillId: string; points: number; shortLabel: string }[] = [
  { skillId: 'hearing', points: 15, shortLabel: 'HGE / HearProtct' },
  { skillId: 'handicraft', points: 10, shortLabel: 'Sharpness+1' },
  { skillId: 'fencing', points: 10, shortLabel: 'ESP / Fencing' },
  { skillId: 'unsheathe', points: 10, shortLabel: 'Unsheathe' },
  { skillId: 'sharpener', points: 10, shortLabel: 'Sharpener' },
  { skillId: 'normal_up', points: 10, shortLabel: 'NormalS Up' },
  { skillId: 'pierce_up', points: 10, shortLabel: 'PierceS Up' },
  { skillId: 'pellet_up', points: 10, shortLabel: 'PelletS Up' },
  { skillId: 'recoil', points: 10, shortLabel: 'Recoil' },
  { skillId: 'loading', points: 10, shortLabel: 'Capacity+1' },
  { skillId: 'reload', points: 10, shortLabel: 'Reload' },
  { skillId: 'constitution', points: 10, shortLabel: 'Constitutn' },
  { skillId: 'evade', points: 10, shortLabel: 'Evade' },
  { skillId: 'expert', points: 10, shortLabel: 'Expert' },
  { skillId: 'attack', points: 10, shortLabel: 'Attack' },
  { skillId: 'defense', points: 10, shortLabel: 'Defense' },
  { skillId: 'rec_speed', points: 20, shortLabel: 'Rec Speed' },
  { skillId: 'wind_res', points: 15, shortLabel: 'WindPress' },
  { skillId: 'guard', points: 10, shortLabel: 'Guard' },
  { skillId: 'wide_area', points: 20, shortLabel: 'Wide-Area' },
  { skillId: 'gunnery', points: 10, shortLabel: 'Gunnery' },
  { skillId: 'protection', points: 10, shortLabel: 'Protection' },
  { skillId: 'mix_suc_rate', points: 10, shortLabel: 'MixSucRate' },
  { skillId: 'everlasting', points: 10, shortLabel: 'Everlastng' },
];

function formatDurationEstimate(ms: number): string {
  if (ms <= 0) return 'Calculating...';
  if (ms < 100) return '< 0.1s';
  if (ms < 1000) return `~${(ms / 1000).toFixed(1)}s`;
  return `~${(ms / 1000).toFixed(1)}s`;
}

function getSolutionWeaponSlotsUsed(sol: ArmorSetSolution): 0 | 1 | 2 | 3 {
  const used = sol.placements
    .filter((p) => p.container === 'weapon')
    .reduce((sum, p) => sum + p.decoration.slotsRequired, 0);
  if (used <= 0) return 0;
  if (used === 1) return 1;
  if (used === 2) return 2;
  return 3;
}

export function SetSolverView({
  solverMode = 'piece-search',
  armorCatalog,
  basisGenConfig,
  onUpdateBasisGenConfig,
  initialConfig,
  onOpenInWorkbench,
  onSaveBuild,
  savedCount = 0,
  onOpenSaved,
}: SetSolverViewProps) {
  const hunterClass = basisGenConfig.hunterClass;
  const [gunnerWeaponMode, setGunnerWeaponMode] = useState<'bowgun' | 'bow'>('bowgun');
  const [excludedSkillIds, setExcludedSkillIds] = useState<string[]>([]);
  const effectiveGunnerMode: GunnerWeaponMode =
    hunterClass === 'gunner' ? gunnerWeaponMode : 'all';
  const weaponDependence = basisGenConfig.weaponDependence;
  const weaponSlots: 0 | 3 = weaponDependence === 'non-weapon' ? 0 : 3;

  const rankPool = basisGenConfig.rankPool;
  const rarityFocus9 = basisGenConfig.rarityFocus9;
  const minRarity = rarityFocus9 ? 9 : basisGenConfig.minRarity ?? 1;
  const maxRarity = rarityFocus9 ? 10 : basisGenConfig.maxRarity ?? 10;
  const compoundOnly = basisGenConfig.compoundOnly ?? true;
  const rarityPriorityMode = basisGenConfig.rarityPriorityMode || 'scaling';
  const excludeStatusEffects = Boolean(basisGenConfig.excludeStatusEffects);
  const maxUnusedSlots = basisGenConfig.maxUnusedSlots;
  const allowOvershoot = basisGenConfig.allowOvershoot;
  const searchTimeBudget = basisGenConfig.searchTimeBudget;
  const prioritizeSameSkillPoints = basisGenConfig.prioritizeSameSkillPoints;
  const targets = basisGenConfig.targets;
  const lockedPieces = basisGenConfig.lockedPieces;

  const setWeaponDependence = (mode: 'non-weapon' | 'weapon-dependent') =>
    onUpdateBasisGenConfig((prev) => ({
      ...prev,
      weaponDependence: mode,
      dependentWeaponSlots: 3,
    }));
  const setRankPool = (rp: RankPoolMode) =>
    onUpdateBasisGenConfig((prev) => ({ ...prev, rankPool: rp }));
  const setRarityFocus9 = (val: boolean) =>
    onUpdateBasisGenConfig((prev) => ({
      ...prev,
      rarityFocus9: val,
      minRarity: val ? 9 : 1,
      maxRarity: 10,
    }));
  const setMinRarity = (val: number) =>
    onUpdateBasisGenConfig((prev) => ({
      ...prev,
      rarityFocus9: false,
      minRarity: val,
      maxRarity: Math.max(val, prev.maxRarity ?? 10),
    }));
  const setMaxRarity = (val: number) =>
    onUpdateBasisGenConfig((prev) => ({
      ...prev,
      rarityFocus9: false,
      minRarity: Math.min(prev.minRarity ?? 1, val),
      maxRarity: val,
    }));
  const setCompoundOnly = (val: boolean) =>
    onUpdateBasisGenConfig((prev) => ({ ...prev, compoundOnly: val }));
  const setRarityPriorityMode = (mode: 'scaling' | 'lavish') =>
    onUpdateBasisGenConfig((prev) => ({ ...prev, rarityPriorityMode: mode }));
  const setExcludeStatusEffects = (val: boolean) => {
    onUpdateBasisGenConfig((prev) => ({ ...prev, excludeStatusEffects: val }));
    setRngCombinedUtilities(
      rollAutogenCombinedUtilities(hunterClass, val, 6, Math.random, effectiveGunnerMode, excludedSkillIds)
    );
    const nextPools = getAutogenSkillRngPools(hunterClass, val, effectiveGunnerMode, excludedSkillIds);
    const allowedIds = new Set([
      ...nextPools.plusFourOnly.map((p) => p.skillId),
      ...nextPools.plusThree.map((p) => p.skillId),
    ]);
    if (!allowedIds.has(chooserSkill1)) {
      const f1 = nextPools.plusFourOnly[0]?.skillId || nextPools.plusThree[0]?.skillId || 'attack';
      setChooserSkill1(f1);
      setChooserPts1(SKILL_MAP[f1]?.thresholds.find((t) => !t.isNegative)?.points ?? 10);
    }
    if (!allowedIds.has(chooserSkill2)) {
      const f2 = nextPools.plusThree[0]?.skillId || 'expert';
      setChooserSkill2(f2);
      setChooserPts2(SKILL_MAP[f2]?.thresholds.find((t) => !t.isNegative)?.points ?? 10);
    }
  };
  const setMaxUnusedSlots = (val: number) =>
    onUpdateBasisGenConfig((prev) => ({ ...prev, maxUnusedSlots: val }));
  const setAllowOvershoot = (val: boolean) =>
    onUpdateBasisGenConfig((prev) => ({ ...prev, allowOvershoot: val }));
  const setSearchTimeBudget = (b: SearchTimeBudget) =>
    onUpdateBasisGenConfig((prev) => ({ ...prev, searchTimeBudget: b }));
  const setPrioritizeSameSkillPoints = (val: boolean) =>
    onUpdateBasisGenConfig((prev) => ({ ...prev, prioritizeSameSkillPoints: val }));
  const setTargets = (
    updater:
      | { skillId: string; points: number }[]
      | ((prev: { skillId: string; points: number }[]) => { skillId: string; points: number }[])
  ) =>
    onUpdateBasisGenConfig((prev) => ({
      ...prev,
      targets: typeof updater === 'function' ? updater(prev.targets) : updater,
    }));
  const setLockedPieces = (
    updater:
      | Partial<Record<ArmorSlot, string>>
      | ((prev: Partial<Record<ArmorSlot, string>>) => Partial<Record<ArmorSlot, string>>)
  ) =>
    onUpdateBasisGenConfig((prev) => ({
      ...prev,
      lockedPieces: typeof updater === 'function' ? updater(prev.lockedPieces) : updater,
    }));

  const [randomSeed, setRandomSeed] = useState<number>(0);
  const [preferredFamilies, setPreferredFamilies] = useState<string[]>([]);
  const [avoidSkillsInPreferred, setAvoidSkillsInPreferred] = useState<Record<string, string[]>>(
    {}
  );
  const [strictPreferredFamilies, setStrictPreferredFamilies] = useState<boolean>(false);
  const [excludeSpecialAndPiercing, setExcludeSpecialAndPiercing] = useState<boolean>(false);
  const [requiredSpecialQueries, setRequiredSpecialQueries] = useState<string[]>([]);
  const [maxDistinctFamilies, setMaxDistinctFamilies] = useState<number | undefined>(undefined);

  // Step-by-step Search by Pieces (First, Second, optional Third/Wildcard default OFF, + Piercings & Incomplete Sets)
  const [composerSteps, setComposerSteps] = useState<ArmorComposerStep[]>(DEFAULT_COMPOSER_STEPS);
  const [showThirdComposerStep, setShowThirdComposerStep] = useState<boolean>(false);
  const [composerStatusNote, setComposerStatusNote] = useState<string | null>(null);

  // Skill choosing utility filters across all MHFU Skill List trees
  const [skillUtilityTab, setSkillUtilityTab] = useState<
    'all' | 'popular' | 'system' | 'offense' | 'defense' | 'support'
  >('all');
  const [skillUtilityQuery, setSkillUtilityQuery] = useState<string>('');

  // Autogen Pre-Generation 2-Skill RNG & Manual Chooser (+4 slotted skills & +3 decos without +2 counterpart/resists)
  const autogenRngPools = useMemo(
    () =>
      getAutogenSkillRngPools(
        hunterClass,
        excludeStatusEffects,
        effectiveGunnerMode,
        excludedSkillIds
      ),
    [hunterClass, excludeStatusEffects, effectiveGunnerMode, excludedSkillIds]
  );
  const [rngCombinedUtilities, setRngCombinedUtilities] = useState<
    AutogenRngCombinedUtilityPreset[]
  >(() =>
    rollAutogenCombinedUtilities(
      hunterClass,
      excludeStatusEffects,
      6,
      Math.random,
      effectiveGunnerMode,
      excludedSkillIds
    )
  );
  const initialChooser1 = autogenRngPools.plusFourOnly[0]?.skillId || 'handicraft';
  const initialChooser2 = autogenRngPools.plusThree[0]?.skillId || 'expert';
  const skillSupportsMultiTier = (skillId: string): boolean => {
    const pos = (SKILL_MAP[skillId]?.thresholds || []).filter((t) => !t.isNegative);
    return pos.some((t) => t.points === 10) && pos.some((t) => t.points >= 15);
  };
  const [chooserSkill1, setChooserSkill1] = useState<string>(initialChooser1);
  const [chooserPts1, setChooserPts1] = useState<number>(() =>
    skillSupportsMultiTier(initialChooser1)
      ? -1
      : (SKILL_MAP[initialChooser1]?.thresholds.find((t) => !t.isNegative)?.points ?? 10)
  );
  const [chooserSkill2, setChooserSkill2] = useState<string>(initialChooser2);
  const [chooserPts2, setChooserPts2] = useState<number>(() =>
    skillSupportsMultiTier(initialChooser2)
      ? -1
      : (SKILL_MAP[initialChooser2]?.thresholds.find((t) => !t.isNegative)?.points ?? 10)
  );
  const [allModeSkillIds, setAllModeSkillIds] = useState<string[]>(() =>
    targets.filter((t) => skillSupportsMultiTier(t.skillId)).map((t) => t.skillId)
  );
  const [enableAutogenVariations, setEnableAutogenVariations] = useState<boolean>(true);
  const [variationFilter, setVariationFilter] = useState<string>('all');

  const [newSkillId, setNewSkillId] = useState<string>('evade');
  const [expandedWhatIfId, setExpandedWhatIfId] = useState<string | null>(null);
  const [expandedRedundantIds, setExpandedRedundantIds] = useState<Record<string, boolean>>({});
  const [weaponSlotFilter, setWeaponSlotFilter] = useState<'all' | 0 | 1 | 2 | 3>('all');
  const [openSlotFilter, setOpenSlotFilter] = useState<'all' | 'bonus' | 'priority' | 'five'>('all');
  const [compoundResultFilter, setCompoundResultFilter] = useState<'all' | 'compound' | 'full'>('all');
  const [allPointFilters, setAllPointFilters] = useState<Record<string, number | 'all'>>({});
  const [searchedAllSkillIds, setSearchedAllSkillIds] = useState<string[]>([]);
  const [visibleResultLimit, setVisibleResultLimit] = useState<number>(20);
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  // Async solver state with manual start (never auto-runs on mount or config edits)
  const [solutions, setSolutions] = useState<ArmorSetSolution[]>([]);
  const [weaponRecommendation, setWeaponRecommendation] =
    useState<WeaponSlotRecommendation | null>(null);
  const [isSearching, setIsSearching] = useState<boolean>(false);
  const [showLoadingPage, setShowLoadingPage] = useState<boolean>(false);
  const [hasCompletedOnce, setHasCompletedOnce] = useState<boolean>(false);
  const [wasStoppedEarly, setWasStoppedEarly] = useState<boolean>(false);
  const [lastSolveMs, setLastSolveMs] = useState<number>(0);
  const [progressInfo, setProgressInfo] = useState<SearchProgress | null>(null);
  const [lastGenStats, setLastGenStats] = useState<SearchGenerationStats | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const searchRunIdRef = useRef<number>(0);
  const wasStoppedRef = useRef<boolean>(false);
  const minLoadTimerRef = useRef<number | null>(null);

  // If mounted from a preset/discovered entry, ensure initialConfig is applied once
  const appliedInitialRef = useRef<SolverInitialConfig | null>(null);
  const manualSidebarSkillIdsRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (initialConfig && appliedInitialRef.current !== initialConfig) {
      appliedInitialRef.current = initialConfig;
      manualSidebarSkillIdsRef.current = new Set(initialConfig.targets.map((t) => t.skillId));
    }
  }, [initialConfig]);

  const applyWeaponSlotsFromValue = (ws: 0 | 1 | 2 | 3) => {
    onUpdateBasisGenConfig((prev) => ({
      ...prev,
      weaponDependence: ws === 0 ? 'non-weapon' : 'weapon-dependent',
      dependentWeaponSlots: 3,
    }));
  };

  const handleSelectHunterClass = (nextCls: 'blademaster' | 'gunner') => {
    if (nextCls === hunterClass) return;

    // Cancel active search & clear stale results from the opposite class
    searchRunIdRef.current += 1;
    wasStoppedRef.current = false;
    setWasStoppedEarly(false);
    abortRef.current?.abort();
    if (minLoadTimerRef.current !== null) {
      window.clearTimeout(minLoadTimerRef.current);
      minLoadTimerRef.current = null;
    }
    setIsSearching(false);
    setShowLoadingPage(false);
    setSolutions([]);
    setWeaponRecommendation(null);
    setProgressInfo(null);
    setLastGenStats(null);
    setHasCompletedOnce(false);
    setExpandedWhatIfId(null);
    setExpandedRedundantIds({});
    setWeaponSlotFilter('all');
    setOpenSlotFilter('all');
    setVariationFilter('all');
    setVisibleResultLimit(20);

    const nextFamilies = new Set(
      getArmorFamiliesForPool(armorCatalog, nextCls, allowedRanks).map((f) => f.family)
    );
    const nextBar4 = getPiercingAndIncompleteChoicesForPool(armorCatalog, nextCls, allowedRanks);
    const nextBar4Set = new Set([
      SPECIAL_ALL_PIERCINGS_QUERY,
      ...nextBar4.piercings.map((p) => p.query),
      ...nextBar4.incompleteSets.map((p) => p.query),
    ]);

    setComposerSteps((prev) =>
      prev.map((step, idx) => {
        const isKeepSpecial = step.familyQuery === 'none' || step.familyQuery === 'any';
        const famOk =
          isKeepSpecial ||
          (idx === 3 ? nextBar4Set.has(step.familyQuery) : nextFamilies.has(step.familyQuery));
        return {
          ...step,
          familyQuery: famOk ? step.familyQuery : idx <= 1 ? 'any' : 'none',
          selectedSkills: famOk
            ? step.selectedSkills.filter((sk) => isSkillAllowedForClass(sk, nextCls))
            : [],
        };
      })
    );

    if (!isSkillAllowedForClass(newSkillId, nextCls)) {
      setNewSkillId(nextCls === 'gunner' ? 'normal_up' : 'evade');
    }

    // Keep only BG ('both') or matching-class locked pieces; B negates G and G negates B
    onUpdateBasisGenConfig((prev) => {
      const cleanedLocks: Partial<Record<ArmorSlot, string>> = {};
      for (const slot of ['head', 'chest', 'arms', 'waist', 'legs'] as ArmorSlot[]) {
        const pieceId = prev.lockedPieces[slot];
        if (!pieceId) continue;
        const found = armorCatalog.find((p) => p.id === pieceId);
        if (found && isPieceAllowedForClass(found, nextCls)) {
          cleanedLocks[slot] = pieceId;
        }
      }
      const cleanedTargets = prev.targets.filter((t) =>
        isSkillAllowedForClass(t.skillId, nextCls)
      );
      const nextTargets =
        cleanedTargets.length > 0
          ? cleanedTargets
          : nextCls === 'gunner'
          ? [
              { skillId: 'normal_up', points: 10 },
              { skillId: 'evade', points: 10 },
            ]
          : [
              { skillId: 'fencing', points: 10 },
              { skillId: 'unsheathe', points: 10 },
              { skillId: 'constitution', points: 10 },
            ];
      return {
        ...prev,
        hunterClass: nextCls,
        lockedPieces: cleanedLocks,
        targets: nextTargets,
      };
    });
    setPreferredFamilies([]);
    setAvoidSkillsInPreferred({});
    setStrictPreferredFamilies(false);
    setExcludeSpecialAndPiercing(false);
    setRequiredSpecialQueries([]);
    setMaxDistinctFamilies(undefined);
    setComposerStatusNote(null);
    manualSidebarSkillIdsRef.current.clear();
    const nextGunnerMode: GunnerWeaponMode = nextCls === 'gunner' ? 'bowgun' : 'all';
    setGunnerWeaponMode('bowgun');
    setRngCombinedUtilities(
      rollAutogenCombinedUtilities(
        nextCls,
        excludeStatusEffects,
        6,
        Math.random,
        nextGunnerMode,
        excludedSkillIds
      )
    );
    const nextPools = getAutogenSkillRngPools(
      nextCls,
      excludeStatusEffects,
      nextGunnerMode,
      excludedSkillIds
    );
    const first4 = nextPools.plusFourOnly[0]?.skillId || nextPools.plusThree[0]?.skillId || 'attack';
    const first3 = nextPools.plusThree[0]?.skillId || 'expert';
    setChooserSkill1(first4);
    setChooserPts1(
      skillSupportsMultiTier(first4)
        ? -1
        : (SKILL_MAP[first4]?.thresholds.find((t) => !t.isNegative)?.points ?? 10)
    );
    setChooserSkill2(first3);
    setChooserPts2(
      skillSupportsMultiTier(first3)
        ? -1
        : (SKILL_MAP[first3]?.thresholds.find((t) => !t.isNegative)?.points ?? 10)
    );
  };

  const handleSelectGunnerWeaponMode = (nextMode: 'bowgun' | 'bow') => {
    if (hunterClass !== 'gunner' || nextMode === gunnerWeaponMode) return;
    setGunnerWeaponMode(nextMode);
    if (!isSkillAllowedForGunnerWeapon(newSkillId, 'gunner', nextMode)) {
      setNewSkillId('normal_up');
    }
    setComposerSteps((prev) =>
      prev.map((step) => ({
        ...step,
        selectedSkills: step.selectedSkills.filter((sk) =>
          isSkillAllowedForGunnerWeapon(sk, 'gunner', nextMode)
        ),
      }))
    );
    onUpdateBasisGenConfig((prev) => ({
      ...prev,
      targets: prev.targets.filter((t) =>
        isSkillAllowedForGunnerWeapon(t.skillId, 'gunner', nextMode)
      ),
    }));
    setRngCombinedUtilities(
      rollAutogenCombinedUtilities(
        'gunner',
        excludeStatusEffects,
        6,
        Math.random,
        nextMode,
        excludedSkillIds
      )
    );
    const nextPools = getAutogenSkillRngPools(
      'gunner',
      excludeStatusEffects,
      nextMode,
      excludedSkillIds
    );
    const allowedPoolIds = new Set([
      ...nextPools.plusFourOnly.map((p) => p.skillId),
      ...nextPools.plusThree.map((p) => p.skillId),
    ]);
    if (!allowedPoolIds.has(chooserSkill1)) {
      const f1 = nextPools.plusFourOnly[0]?.skillId || nextPools.plusThree[0]?.skillId || 'normal_up';
      setChooserSkill1(f1);
      setChooserPts1(
        skillSupportsMultiTier(f1)
          ? -1
          : (SKILL_MAP[f1]?.thresholds.find((t) => !t.isNegative)?.points ?? 10)
      );
    }
    if (!allowedPoolIds.has(chooserSkill2)) {
      const f2 = nextPools.plusThree[0]?.skillId || nextPools.plusFourOnly[0]?.skillId || 'evade';
      setChooserSkill2(f2);
      setChooserPts2(
        skillSupportsMultiTier(f2)
          ? -1
          : (SKILL_MAP[f2]?.thresholds.find((t) => !t.isNegative)?.points ?? 10)
      );
    }
  };

  const toggleExcludedSkill = (skillId: string) => {
    const isCurrentlyExcluded = excludedSkillIds.includes(skillId);
    const nextExcluded = isCurrentlyExcluded
      ? excludedSkillIds.filter((id) => id !== skillId)
      : [...excludedSkillIds, skillId];
    setExcludedSkillIds(nextExcluded);

    if (!isCurrentlyExcluded) {
      setAllModeSkillIds((prev) => prev.filter((id) => id !== skillId));
      setTargets((prev) => prev.filter((t) => t.skillId !== skillId));
      setComposerSteps((prev) =>
        prev.map((step) => ({
          ...step,
          selectedSkills: step.selectedSkills.filter((sk) => sk !== skillId),
        }))
      );
    }

    setRngCombinedUtilities(
      rollAutogenCombinedUtilities(
        hunterClass,
        excludeStatusEffects,
        6,
        Math.random,
        effectiveGunnerMode,
        nextExcluded
      )
    );
    const nextPools = getAutogenSkillRngPools(
      hunterClass,
      excludeStatusEffects,
      effectiveGunnerMode,
      nextExcluded
    );
    const allowedPoolIds = new Set([
      ...nextPools.plusFourOnly.map((p) => p.skillId),
      ...nextPools.plusThree.map((p) => p.skillId),
    ]);
    if (!allowedPoolIds.has(chooserSkill1)) {
      const f1 = nextPools.plusFourOnly[0]?.skillId || nextPools.plusThree[0]?.skillId || 'attack';
      setChooserSkill1(f1);
      setChooserPts1(
        skillSupportsMultiTier(f1)
          ? -1
          : (SKILL_MAP[f1]?.thresholds.find((t) => !t.isNegative)?.points ?? 10)
      );
    }
    if (!allowedPoolIds.has(chooserSkill2)) {
      const f2 = nextPools.plusThree[0]?.skillId || nextPools.plusFourOnly[0]?.skillId || 'expert';
      setChooserSkill2(f2);
      setChooserPts2(
        skillSupportsMultiTier(f2)
          ? -1
          : (SKILL_MAP[f2]?.thresholds.find((t) => !t.isNegative)?.points ?? 10)
      );
    }
  };

  const allowedRanks: ArmorRank[] = useMemo(() => {
    if (rankPool === 'g') return ['g'];
    if (rankPool === 'high-g') return ['high', 'g'];
    if (rankPool === 'hr-lr') return ['low', 'high'];
    if (rankPool === 'lr') return ['low'];
    return ['low', 'high', 'g'];
  }, [rankPool]);

  const familyCatalog = useMemo(
    () => getArmorFamiliesForPool(armorCatalog, hunterClass, allowedRanks),
    [armorCatalog, hunterClass, allowedRanks]
  );

  const piercingAndIncomplete = useMemo(
    () => getPiercingAndIncompleteChoicesForPool(armorCatalog, hunterClass, allowedRanks),
    [armorCatalog, hunterClass, allowedRanks]
  );

  const poolFamilyCounts = useMemo(
    () => buildPoolFamilyCounts(armorCatalog, hunterClass, allowedRanks),
    [armorCatalog, hunterClass, allowedRanks]
  );

  const bridgeReference = useMemo(() => {
    if (solverMode !== 'autogen' || targets.length === 0) {
      return { priorityTargets: [], supportTargets: [], bridgeSkills: [], highValueBonuses: [] };
    }
    return analyzeSkillBridgeReferences(armorCatalog, {
      hunterClass,
      allowedRanks,
      minRarity,
      maxRarity,
      targets,
    });
  }, [solverMode, armorCatalog, hunterClass, allowedRanks, minRarity, maxRarity, targets]);

  // Cleanup running search on unmount or tab mode switch (manual start only — zero auto-generation)
  useEffect(() => {
    abortRef.current?.abort();
    if (minLoadTimerRef.current !== null) {
      window.clearTimeout(minLoadTimerRef.current);
      minLoadTimerRef.current = null;
    }
    setIsSearching(false);
    setShowLoadingPage(false);
    setSolutions([]);
    setWeaponRecommendation(null);
    setProgressInfo(null);
    setHasCompletedOnce(false);
    return () => {
      abortRef.current?.abort();
      if (minLoadTimerRef.current !== null) {
        window.clearTimeout(minLoadTimerRef.current);
        minLoadTimerRef.current = null;
      }
    };
  }, [solverMode]);

  const startManualSearch = (overrides?: {
    hunterClass?: 'blademaster' | 'gunner';
    gunnerWeaponMode?: GunnerWeaponMode;
    targets?: { skillId: string; points: number }[];
    lockedPieces?: Partial<Record<ArmorSlot, string>>;
    preferredFamilies?: string[];
    avoidSkillsInPreferred?: Record<string, string[]>;
    strictPreferredFamilies?: boolean;
    excludeSpecialAndPiercing?: boolean;
    requiredSpecialQueries?: string[];
    maxDistinctFamilies?: number;
    randomSeed?: number;
    allModeSkillIds?: string[];
    compoundOnly?: boolean;
  }) => {
    const activeClass = overrides?.hunterClass ?? hunterClass;
    const activeGunnerMode: GunnerWeaponMode =
      activeClass === 'gunner' ? overrides?.gunnerWeaponMode ?? gunnerWeaponMode : 'all';
    const rawTargets = overrides?.targets ?? targets;
    const activeTargets = rawTargets.filter((t) =>
      isSkillAllowedForGunnerWeapon(t.skillId, activeClass, activeGunnerMode)
    );
    const activeAllSkillIds = overrides?.allModeSkillIds ?? allModeSkillIds;
    abortRef.current?.abort();
    if (minLoadTimerRef.current !== null) {
      window.clearTimeout(minLoadTimerRef.current);
      minLoadTimerRef.current = null;
    }

    if (activeTargets.length === 0) {
      setSolutions([]);
      setWeaponRecommendation(null);
      setIsSearching(false);
      setShowLoadingPage(false);
      setProgressInfo(null);
      setHasCompletedOnce(true);
      return;
    }

    const rawLocks = overrides?.lockedPieces ?? lockedPieces;
    const activeLocks: Partial<Record<ArmorSlot, string>> = {};
    for (const slot of ['head', 'chest', 'arms', 'waist', 'legs'] as ArmorSlot[]) {
      const pid = rawLocks[slot];
      if (!pid) continue;
      const found = armorCatalog.find((p) => p.id === pid);
      if (found && isPieceAllowedForClass(found, activeClass)) {
        activeLocks[slot] = pid;
      }
    }
    const activePreferred = overrides?.preferredFamilies ?? preferredFamilies;
    const activeAvoid = overrides?.avoidSkillsInPreferred ?? avoidSkillsInPreferred;
    const activeStrict = overrides?.strictPreferredFamilies ?? strictPreferredFamilies;
    const activeExcludeSpecial =
      overrides?.excludeSpecialAndPiercing ?? excludeSpecialAndPiercing;
    const activeRequiredSpecial = overrides?.requiredSpecialQueries ?? requiredSpecialQueries;
    const activeMaxDistinct =
      overrides && 'maxDistinctFamilies' in overrides
        ? overrides.maxDistinctFamilies
        : maxDistinctFamilies;
    const activeSeed = overrides?.randomSeed ?? randomSeed;

    const runId = ++searchRunIdRef.current;
    wasStoppedRef.current = false;
    setWasStoppedEarly(false);
    const controller = new AbortController();
    abortRef.current = controller;
    setIsSearching(true);
    setShowLoadingPage(true);
    setWeaponRecommendation(null);
    setLastGenStats(null);
    setWeaponSlotFilter('all');
    setOpenSlotFilter('all');
    setVariationFilter('all');
    setVisibleResultLimit(20);
    setProgressInfo({
      phase: 'scanning',
      progress: 0.06,
      evaluated: 0,
      estimatedTotal: 0,
      foundCount: 0,
      elapsedMs: 0,
      etaMs: 0,
    });

    const maxEvals =
      searchTimeBudget === 'deep' ? 5200 : searchTimeBudget === 'extended' ? 3200 : 1600;
    const t0 = performance.now();
    const searchOpts = {
      hunterClass: activeClass,
      gunnerWeaponMode: activeGunnerMode,
      excludedSkillIds,
      allowedRanks,
      minRarity,
      maxRarity,
      weaponSlots,
      tightNonWeapon: weaponDependence === 'non-weapon',
      rarityPriorityMode,
      randomSeed: activeSeed,
      targets: activeTargets,
      maxUnusedSlots,
      allowPointOvershoot: allowOvershoot,
      lockedPieces: activeLocks,
      preferredFamilies: activePreferred,
      avoidSkillsInPreferred: activeAvoid,
      strictPreferredFamilies: activeStrict,
      excludeSpecialAndPiercing: activeExcludeSpecial,
      requiredSpecialQueries: activeRequiredSpecial,
      maxDistinctFamilies: activeMaxDistinct,
      extendedTime: searchTimeBudget !== 'standard',
      prioritizeSameSkillPoints,
      compoundOnly: overrides?.compoundOnly ?? compoundOnly,
      maxEvals,
      flexibleBudget: true,
      maxResults: Number.POSITIVE_INFINITY,
    };

    setSearchedAllSkillIds(activeAllSkillIds);
    setAllPointFilters({});

    const useVariationsRunner = solverMode === 'autogen' || activeAllSkillIds.length > 0;
    const runnerPromise = useVariationsRunner
      ? searchAutogenWithVariationsAsync(
          armorCatalog,
          {
            ...searchOpts,
            allThresholdSkillIds: activeAllSkillIds,
            enableAutogenVariations:
              solverMode === 'autogen' ? enableAutogenVariations : activeAllSkillIds.length > 0,
          },
          {
            signal: controller.signal,
            onProgress: (info) => {
              if (!controller.signal.aborted) {
                setProgressInfo(info);
                if (info.stats) {
                  setLastGenStats(info.stats);
                }
              }
            },
          }
        )
      : searchArmorSetsAsync(armorCatalog, searchOpts, {
            signal: controller.signal,
            onProgress: (info) => {
              if (!controller.signal.aborted) {
                setProgressInfo(info);
                if (info.stats) {
                  setLastGenStats(info.stats);
                }
              }
            },
          });

    runnerPromise.then((res) => {
      if (runId !== searchRunIdRef.current) return;
      const stoppedEarly = wasStoppedRef.current || controller.signal.aborted;
      const elapsed = performance.now() - t0;
      const finalize = () => {
        if (runId !== searchRunIdRef.current) return;
        setSolutions(res);
        setLastSolveMs(elapsed);
        setWasStoppedEarly(stoppedEarly);
        setIsSearching(false);
        setShowLoadingPage(false);
        setHasCompletedOnce(true);

        if (!stoppedEarly) {
          setTimeout(() => {
            if (runId !== searchRunIdRef.current || controller.signal.aborted) return;
            const rec = recommendWeaponSlotUpgrade(armorCatalog, searchOpts, res);
            if (runId === searchRunIdRef.current && !controller.signal.aborted) {
              setWeaponRecommendation(rec);
            }
          }, 120);
        }
      };

      if (stoppedEarly) {
        finalize();
        return;
      }

      const minVisualMs = 260;
      if (elapsed < minVisualMs) {
        minLoadTimerRef.current = window.setTimeout(finalize, minVisualMs - elapsed);
      } else {
        finalize();
      }
    });
  };

  const handleCancelSearch = () => {
    wasStoppedRef.current = true;
    abortRef.current?.abort();
    if (minLoadTimerRef.current !== null) {
      window.clearTimeout(minLoadTimerRef.current);
      minLoadTimerRef.current = null;
    }
    // Safety fallback in case the runner hasn't yielded yet
    const stoppedRunId = searchRunIdRef.current;
    window.setTimeout(() => {
      if (searchRunIdRef.current === stoppedRunId && wasStoppedRef.current) {
        setIsSearching(false);
        setShowLoadingPage(false);
      }
    }, 250);
  };

  const getPositiveThresholds = (skillId: string) =>
    (SKILL_MAP[skillId]?.thresholds || [])
      .filter((t) => !t.isNegative)
      .sort((a, b) => a.points - b.points);

  const supportsTenAndFifteen = (skillId: string) => {
    const pos = getPositiveThresholds(skillId);
    return pos.some((t) => t.points === 10) && pos.some((t) => t.points >= 15);
  };

  const toggleAllModeForSkill = (skillId: string) => {
    if (!supportsTenAndFifteen(skillId)) return;
    const isActive = allModeSkillIds.includes(skillId);
    if (isActive) {
      setAllModeSkillIds((prev) => prev.filter((id) => id !== skillId));
    } else {
      setAllModeSkillIds((prev) => [...prev, skillId]);
      const fifteenPt = getPositiveThresholds(skillId).find((t) => t.points >= 15)?.points ?? 15;
      setTargets((prev) =>
        prev.map((t) => (t.skillId === skillId && t.points < 15 ? { ...t, points: fifteenPt } : t))
      );
    }
  };

  const handleApplyTwoChosenSkills = (andGenerate: boolean) => {
    const pickedTargets: { skillId: string; points: number }[] = [];
    const nextAllIds: string[] = [];
    if (
      chooserSkill1 &&
      isSkillAllowedForGunnerWeapon(chooserSkill1, hunterClass, effectiveGunnerMode)
    ) {
      if (chooserPts1 === -1 && supportsTenAndFifteen(chooserSkill1)) {
        const fifteenPt =
          getPositiveThresholds(chooserSkill1).find((t) => t.points >= 15)?.points ?? 15;
        pickedTargets.push({ skillId: chooserSkill1, points: fifteenPt });
        nextAllIds.push(chooserSkill1);
      } else {
        pickedTargets.push({
          skillId: chooserSkill1,
          points: chooserPts1 > 0 ? chooserPts1 : getPositiveThresholds(chooserSkill1)[0]?.points ?? 10,
        });
      }
    }
    if (
      chooserSkill2 &&
      chooserSkill2 !== chooserSkill1 &&
      isSkillAllowedForGunnerWeapon(chooserSkill2, hunterClass, effectiveGunnerMode)
    ) {
      if (chooserPts2 === -1 && supportsTenAndFifteen(chooserSkill2)) {
        const fifteenPt =
          getPositiveThresholds(chooserSkill2).find((t) => t.points >= 15)?.points ?? 15;
        pickedTargets.push({ skillId: chooserSkill2, points: fifteenPt });
        nextAllIds.push(chooserSkill2);
      } else {
        pickedTargets.push({
          skillId: chooserSkill2,
          points: chooserPts2 > 0 ? chooserPts2 : getPositiveThresholds(chooserSkill2)[0]?.points ?? 10,
        });
      }
    }
    if (pickedTargets.length === 0) return;

    setAllModeSkillIds(nextAllIds);
    setPreferredFamilies([]);
    setAvoidSkillsInPreferred({});
    setStrictPreferredFamilies(false);
    setExcludeSpecialAndPiercing(false);
    setRequiredSpecialQueries([]);
    setMaxDistinctFamilies(undefined);
    setLockedPieces({});
    manualSidebarSkillIdsRef.current.clear();
    setTargets(pickedTargets);
    if (andGenerate) {
      setRandomSeed(0);
      startManualSearch({
        targets: pickedTargets,
        lockedPieces: {},
        preferredFamilies: [],
        avoidSkillsInPreferred: {},
        strictPreferredFamilies: false,
        excludeSpecialAndPiercing: false,
        requiredSpecialQueries: [],
        maxDistinctFamilies: undefined,
        randomSeed: 0,
        allModeSkillIds: nextAllIds,
      });
    }
  };

  const handleRollAutogenRng = (andGenerate: boolean) => {
    const roll = rollAutogenBasisSkills(
      hunterClass,
      excludeStatusEffects,
      Math.random,
      effectiveGunnerMode,
      excludedSkillIds
    );
    if (roll.picked[0]) {
      setChooserSkill1(roll.picked[0].skillId);
      setChooserPts1(
        skillSupportsMultiTier(roll.picked[0].skillId) ? -1 : roll.picked[0].defaultPoints
      );
    }
    if (roll.picked[1]) {
      setChooserSkill2(roll.picked[1].skillId);
      setChooserPts2(
        skillSupportsMultiTier(roll.picked[1].skillId) ? -1 : roll.picked[1].defaultPoints
      );
    }
    setPreferredFamilies([]);
    setAvoidSkillsInPreferred({});
    setStrictPreferredFamilies(false);
    setExcludeSpecialAndPiercing(false);
    setRequiredSpecialQueries([]);
    setMaxDistinctFamilies(undefined);
    setLockedPieces({});
    manualSidebarSkillIdsRef.current.clear();
    setTargets(roll.targets);
    if (andGenerate) {
      const nextSeed = Math.floor(Date.now() % 900000) + Math.floor(Math.random() * 9000) + 1;
      setRandomSeed(nextSeed);
      startManualSearch({
        targets: roll.targets,
        lockedPieces: {},
        preferredFamilies: [],
        avoidSkillsInPreferred: {},
        strictPreferredFamilies: false,
        excludeSpecialAndPiercing: false,
        requiredSpecialQueries: [],
        maxDistinctFamilies: undefined,
        randomSeed: nextSeed,
      });
    }
  };

  const handleRegenerate = () => {
    const nextSeed = Math.floor(Date.now() % 900000) + Math.floor(Math.random() * 9000) + 1;
    setRandomSeed(nextSeed);
    if (solverMode === 'piece-search') {
      runComposerCompound(nextSeed);
      return;
    }
    startManualSearch({ randomSeed: nextSeed });
  };

  const isStepHeadPiercing = (step: ArmorComposerStep, stepIdx: number): boolean => {
    if (stepIdx !== 3 || !step.familyQuery || step.familyQuery === 'any' || step.familyQuery === 'none') {
      return false;
    }
    if (step.familyQuery === SPECIAL_ALL_PIERCINGS_QUERY) return true;
    return piercingAndIncomplete.piercings.some((p) => p.query === step.familyQuery);
  };

  const skillsByFamilyCache = useMemo(() => {
    const cache = new Map<string, string[]>();
    const activeQueries = new Set(
      composerSteps
        .map((s) => s.familyQuery)
        .filter((f) => Boolean(f) && f !== 'any' && f !== 'none')
    );
    for (const familyQuery of activeQueries) {
      const matchingPieces = armorCatalog.filter(
        (p) =>
          isPieceAllowedForClass(p, hunterClass) &&
          allowedRanks.includes(p.rank) &&
          doesArmorPieceMatchQuery(p, familyQuery, poolFamilyCounts)
      );
      const skillPoints = new Map<string, number>();
      for (const p of matchingPieces) {
        for (const [sk, pts] of Object.entries(p.skills)) {
          if (pts > 0 && isSkillAllowedForGunnerWeapon(sk, hunterClass, effectiveGunnerMode)) {
            skillPoints.set(sk, (skillPoints.get(sk) || 0) + pts);
          }
        }
      }
      cache.set(
        familyQuery,
        Array.from(skillPoints.keys()).sort((a, b) => {
          if (a === 'everlasting' && b !== 'everlasting') return 1;
          if (b === 'everlasting' && a !== 'everlasting') return -1;
          if (a === 'hearing' && b !== 'hearing') return -1;
          if (b === 'hearing' && a !== 'hearing') return 1;
          return (skillPoints.get(b) || 0) - (skillPoints.get(a) || 0);
        })
      );
    }
    return cache;
  }, [composerSteps, armorCatalog, hunterClass, effectiveGunnerMode, allowedRanks, poolFamilyCounts]);

  const getSkillsForStepFamily = (familyQuery: string): string[] => {
    if (!familyQuery || familyQuery === 'any' || familyQuery === 'none') return [];
    const cached = skillsByFamilyCache.get(familyQuery);
    if (cached) return cached;
    const matchingPieces = armorCatalog.filter(
      (p) =>
        isPieceAllowedForClass(p, hunterClass) &&
        allowedRanks.includes(p.rank) &&
        doesArmorPieceMatchQuery(p, familyQuery, poolFamilyCounts)
    );
    const skillPoints = new Map<string, number>();
    for (const p of matchingPieces) {
      for (const [sk, pts] of Object.entries(p.skills)) {
        if (pts > 0 && isSkillAllowedForGunnerWeapon(sk, hunterClass, effectiveGunnerMode)) {
          skillPoints.set(sk, (skillPoints.get(sk) || 0) + pts);
        }
      }
    }
    return Array.from(skillPoints.keys()).sort((a, b) => {
      if (a === 'everlasting' && b !== 'everlasting') return 1;
      if (b === 'everlasting' && a !== 'everlasting') return -1;
      if (a === 'hearing' && b !== 'hearing') return -1;
      if (b === 'hearing' && a !== 'hearing') return 1;
      return (skillPoints.get(b) || 0) - (skillPoints.get(a) || 0);
    });
  };

  const getDefaultThresholdForSkill = (skillId: string): number => {
    const pos = getPositiveThresholds(skillId);
    if (skillId === 'hearing' && pos.some((t) => t.points === 15)) return 15;
    return pos[0]?.points ?? 10;
  };

  const collectComposerSkillMap = (
    steps: ArmorComposerStep[],
    thirdVisible: boolean
  ): Map<string, number> => {
    const map = new Map<string, number>();
    for (const st of steps) {
      if (!thirdVisible && st.id === 'step-3') continue;
      const origIdx = steps.findIndex((cs) => cs.id === st.id);
      const skillsToApply = isStepHeadPiercing(st, origIdx)
        ? st.selectedSkills.slice(0, 1)
        : st.selectedSkills;
      for (const sk of skillsToApply) {
        const chosenPts = st.selectedSkillPoints?.[sk] ?? getDefaultThresholdForSkill(sk);
        const prevPts = map.get(sk) ?? 0;
        if (chosenPts > prevPts) {
          map.set(sk, chosenPts);
        }
      }
    }
    return map;
  };

  const syncTargetsFromComposer = (
    nextSteps: ArmorComposerStep[],
    thirdVisible: boolean,
    droppedSkills: Set<string>,
    resetNonManual = false
  ) => {
    const activeMap = collectComposerSkillMap(nextSteps, thirdVisible);
    for (const sk of droppedSkills) {
      if (!activeMap.has(sk)) {
        manualSidebarSkillIdsRef.current.delete(sk);
      }
    }
    setTargets((prev) => {
      const merged = new Map<string, number>();
      for (const t of prev) {
        if (activeMap.has(t.skillId)) continue;
        if (droppedSkills.has(t.skillId)) continue;
        const isManual = manualSidebarSkillIdsRef.current.has(t.skillId);
        if (resetNonManual && !isManual) continue;
        merged.set(t.skillId, t.points);
      }
      for (const [sk, pts] of activeMap.entries()) {
        merged.set(sk, pts);
      }
      return Array.from(merged.entries()).map(([skillId, points]) => ({ skillId, points }));
    });
  };

  const inferInnateTargetsForFamilies = (
    families: string[]
  ): { skillId: string; points: number }[] => {
    if (families.length === 0) return [];
    const skillTotals = new Map<string, number>();
    for (const p of armorCatalog) {
      if (!isPieceAllowedForClass(p, hunterClass)) continue;
      if (!allowedRanks.includes(p.rank)) continue;
      if (!families.some((fq) => doesArmorPieceMatchQuery(p, fq, poolFamilyCounts))) continue;
      for (const [sk, pts] of Object.entries(p.skills)) {
        if (pts <= 0 || !isSkillAllowedForGunnerWeapon(sk, hunterClass, effectiveGunnerMode)) continue;
        skillTotals.set(sk, (skillTotals.get(sk) || 0) + pts);
      }
    }
    const ranked = Array.from(skillTotals.entries())
      .filter(([, total]) => total >= 3)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3);
    return ranked.map(([skillId, total]) => {
      const pos = getPositiveThresholds(skillId);
      const best =
        [...pos].reverse().find((t) => t.points <= total + 3) ??
        pos[0] ?? { points: 10 };
      return { skillId, points: best.points };
    });
  };

  const updateComposerStepFamily = (stepId: string, familyQuery: string) => {
    const validSkills = getSkillsForStepFamily(familyQuery);
    const prevAllSelected = new Set(composerSteps.flatMap((cs) => cs.selectedSkills));
    const nextSteps = composerSteps.map((s, idx) => {
      if (s.id !== stepId) return s;
      const filtered = s.selectedSkills.filter((sk) => validSkills.includes(sk));
      // Head Piercing (Bar 4) is single-head-slot equipment: keep at most 1 non-stackable skill
      const isHeadPiercing =
        idx === 3 &&
        (familyQuery === SPECIAL_ALL_PIERCINGS_QUERY ||
          piercingAndIncomplete.piercings.some((p) => p.query === familyQuery));
      const nextSkills = isHeadPiercing ? filtered.slice(0, 1) : filtered;
      const nextPts: Record<string, number> = {};
      for (const sk of nextSkills) {
        nextPts[sk] = s.selectedSkillPoints?.[sk] ?? getDefaultThresholdForSkill(sk);
      }
      return {
        ...s,
        familyQuery,
        selectedSkills: nextSkills,
        selectedSkillPoints: nextPts,
      };
    });
    const nextAllSelected = new Set(nextSteps.flatMap((cs) => cs.selectedSkills));
    const dropped = new Set<string>();
    for (const sk of prevAllSelected) {
      if (!nextAllSelected.has(sk)) dropped.add(sk);
    }
    setComposerSteps(nextSteps);
    setComposerStatusNote(null);
    syncTargetsFromComposer(nextSteps, showThirdComposerStep, dropped, true);
  };

  const toggleComposerStepSkill = (stepId: string, skillId: string) => {
    const hadAnySelectedBefore =
      collectComposerSkillMap(composerSteps, showThirdComposerStep).size > 0;
    const dropped = new Set<string>();
    const nextSteps = composerSteps.map((s, idx) => {
      if (s.id !== stepId) return s;
      const exists = s.selectedSkills.includes(skillId);
      const curPts = { ...(s.selectedSkillPoints || {}) };
      // Bar 4 Head Piercings (especially All Piercings) occupy the single Head slot — NOT stackable
      if (isStepHeadPiercing(s, idx)) {
        if (exists) dropped.add(skillId);
        else s.selectedSkills.forEach((oldSk) => dropped.add(oldSk));
        return {
          ...s,
          selectedSkills: exists ? [] : [skillId],
          selectedSkillPoints: exists
            ? {}
            : { [skillId]: curPts[skillId] ?? getDefaultThresholdForSkill(skillId) },
        };
      }
      if (exists) {
        delete curPts[skillId];
        dropped.add(skillId);
      } else if (!curPts[skillId]) {
        curPts[skillId] = getDefaultThresholdForSkill(skillId);
      }
      return {
        ...s,
        selectedSkills: exists
          ? s.selectedSkills.filter((x) => x !== skillId)
          : [...s.selectedSkills, skillId],
        selectedSkillPoints: curPts,
      };
    });
    setComposerSteps(nextSteps);
    syncTargetsFromComposer(nextSteps, showThirdComposerStep, dropped, !hadAnySelectedBefore);
  };

  const setComposerStepSkillPoints = (stepId: string, skillId: string, points: number) => {
    const nextSteps = composerSteps.map((s) => {
      if (s.id !== stepId) return s;
      return {
        ...s,
        selectedSkillPoints: {
          ...(s.selectedSkillPoints || {}),
          [skillId]: points,
        },
      };
    });
    setComposerSteps(nextSteps);
    syncTargetsFromComposer(nextSteps, showThirdComposerStep, new Set(), false);
  };

  const runComposerCompound = (seedOverride?: number) => {
    const activeSteps = composerSteps.filter(
      (st) => showThirdComposerStep || st.id !== 'step-3'
    );

    const activeFamilies = activeSteps
      .map((s) => s.familyQuery)
      .filter((f) => f && f !== 'any' && f !== 'none');

    const step1 = composerSteps[0];
    const step2 = composerSteps[1];
    const step3 = showThirdComposerStep ? composerSteps[2] : null;
    const step4 = composerSteps[3];
    const setSteps = [step1, step2, ...(step3 ? [step3] : [])];

    const specificSetCount = setSteps.filter(
      (st) => st.familyQuery !== 'any' && st.familyQuery !== 'none'
    ).length;
    const openSetCount = setSteps.filter((st) => st.familyQuery === 'any').length;
    const hasStep4Special = step4.familyQuery !== 'none' && step4.familyQuery !== 'any';

    const nextStrictPreferred = specificSetCount > 0 && openSetCount === 0;
    const nextExcludeSpecial = !hasStep4Special;
    const nextRequiredSpecial = hasStep4Special ? [step4.familyQuery] : [];
    const nextMaxDistinct =
      !showThirdComposerStep && !nextStrictPreferred && specificSetCount > 0
        ? Math.min(4, specificSetCount + openSetCount + (hasStep4Special ? 1 : 0))
        : undefined;

    const skillPointsMap = collectComposerSkillMap(composerSteps, showThirdComposerStep);

    let nextTargets: { skillId: string; points: number }[];
    if (skillPointsMap.size > 0) {
      const merged = Array.from(skillPointsMap.entries()).map(([skillId, points]) => ({
        skillId,
        points,
      }));
      for (const t of targets) {
        if (!skillPointsMap.has(t.skillId) && manualSidebarSkillIdsRef.current.has(t.skillId)) {
          merged.push(t);
        }
      }
      nextTargets = merged;
    } else {
      const manualOnly = targets.filter((t) => manualSidebarSkillIdsRef.current.has(t.skillId));
      if (manualOnly.length > 0) {
        nextTargets = manualOnly;
      } else {
        const inferred = inferInnateTargetsForFamilies(activeFamilies);
        nextTargets =
          inferred.length > 0
            ? inferred
            : [
                {
                  skillId: hunterClass === 'gunner' ? 'normal_up' : 'hearing',
                  points: hunterClass === 'gunner' ? 10 : 15,
                },
              ];
      }
    }

    const readableFamilies = activeFamilies.map((f) =>
      f === SPECIAL_ALL_PIERCINGS_QUERY ? 'All Piercings (Head)' : f
    );

    const lockModeText = nextStrictPreferred
      ? 'Strict Selected Sets Only'
      : showThirdComposerStep
      ? 'Wildcard Enabled'
      : 'Wildcard OFF';
    const specialText = nextExcludeSpecial ? 'No Piercing/Torso Inc/<4' : 'Special Active';

    setComposerStatusNote(
      `Searching ${readableFamilies.join(' + ') || 'Open Sets'} (${lockModeText} · ${specialText} · ${
        rarityPriorityMode === 'scaling' ? 'Scaling R9/R10' : 'Lavish R10'
      }).`
    );

    const nextSeed = typeof seedOverride === 'number' ? seedOverride : 0;
    setLockedPieces({});
    setPreferredFamilies(activeFamilies);
    setAvoidSkillsInPreferred({});
    setStrictPreferredFamilies(nextStrictPreferred);
    setExcludeSpecialAndPiercing(nextExcludeSpecial);
    setRequiredSpecialQueries(nextRequiredSpecial);
    setMaxDistinctFamilies(nextMaxDistinct);
    setTargets(nextTargets);
    setRandomSeed(nextSeed);
    startManualSearch({
      targets: nextTargets,
      lockedPieces: {},
      preferredFamilies: activeFamilies,
      avoidSkillsInPreferred: {},
      strictPreferredFamilies: nextStrictPreferred,
      excludeSpecialAndPiercing: nextExcludeSpecial,
      requiredSpecialQueries: nextRequiredSpecial,
      maxDistinctFamilies: nextMaxDistinct,
      randomSeed: nextSeed,
    });
  };

  const addTargetSkill = () => {
    manualSidebarSkillIdsRef.current.add(newSkillId);
    if (targets.some((t) => t.skillId === newSkillId)) return;
    const pos = getPositiveThresholds(newSkillId);
    if (supportsTenAndFifteen(newSkillId)) {
      const fifteenPt = pos.find((t) => t.points >= 15)?.points ?? 15;
      setAllModeSkillIds((prev) => (prev.includes(newSkillId) ? prev : [...prev, newSkillId]));
      setTargets((prev) => [...prev, { skillId: newSkillId, points: fifteenPt }]);
    } else {
      const firstThresh = pos[0]?.points ?? 10;
      setTargets((prev) => [...prev, { skillId: newSkillId, points: firstThresh }]);
    }
  };

  const updateTargetThreshold = (skillId: string, points: number) => {
    setTargets((prev) =>
      prev.map((t) => (t.skillId === skillId ? { ...t, points } : t))
    );
  };

  const removeTarget = (skillId: string) => {
    manualSidebarSkillIdsRef.current.delete(skillId);
    setTargets((prev) => prev.filter((t) => t.skillId !== skillId));
    setComposerSteps((prev) =>
      prev.map((st) => {
        if (!st.selectedSkills.includes(skillId)) return st;
        const nextPts = { ...(st.selectedSkillPoints || {}) };
        delete nextPts[skillId];
        return {
          ...st,
          selectedSkills: st.selectedSkills.filter((sk) => sk !== skillId),
          selectedSkillPoints: nextPts,
        };
      })
    );
  };

  const lockPieceFromSolution = (slot: ArmorSlot, pieceId: string) => {
    setLockedPieces((prev) => {
      if (prev[slot] === pieceId) {
        const next = { ...prev };
        delete next[slot];
        return next;
      }
      return { ...prev, [slot]: pieceId };
    });
  };

  const availableArmorBySlot = useMemo(() => {
    const result: Record<ArmorSlot, ArmorPiece[]> = {
      head: [],
      chest: [],
      arms: [],
      waist: [],
      legs: [],
    };
    for (const { key: slot } of SLOT_ORDER) {
      const seen = new Set<string>();
      result[slot] = armorCatalog
        .filter((p) => {
          if (p.slot !== slot) return false;
          if (!isPieceAllowedForClass(p, hunterClass)) return false;
          if (!allowedRanks.includes(p.rank)) return false;
          const sig = `${p.name}|${p.hunterClass}|${p.rank}|${p.defense}|${p.slots}`;
          if (seen.has(sig) && lockedPieces[slot] !== p.id) return false;
          seen.add(sig);
          return true;
        })
        .sort(compareArmorPiecesByTierAlpha);
    }
    return result;
  }, [armorCatalog, hunterClass, allowedRanks, lockedPieces]);

  const rankTiersOrder: ArmorRankTier[] = [0, 1, 2, 3];

  const { slotBucketCounts, slotBucketBestRank, topOverallSlotBucket } = useMemo(() => {
    const counts: Record<0 | 1 | 2 | 3, number> = { 0: 0, 1: 0, 2: 0, 3: 0 };
    const bestRank: Record<0 | 1 | 2 | 3, number | null> = {
      0: null,
      1: null,
      2: null,
      3: null,
    };
    let topBucket: 0 | 1 | 2 | 3 | null = null;
    solutions.forEach((sol, idx) => {
      const ws = getSolutionWeaponSlotsUsed(sol);
      counts[ws] += 1;
      if (bestRank[ws] === null) bestRank[ws] = idx + 1;
      if (idx === 0) topBucket = ws;
    });
    return {
      slotBucketCounts: counts,
      slotBucketBestRank: bestRank,
      topOverallSlotBucket: topBucket,
    };
  }, [solutions]);

  const activeWeaponSlotFilter: 'all' | 0 | 1 | 2 | 3 =
    weaponSlotFilter !== 'all' && slotBucketCounts[weaponSlotFilter] === 0
      ? 'all'
      : weaponSlotFilter;

  const variationBuckets = useMemo(() => {
    const counts = new Map<string, number>();
    let primaryCount = 0;
    for (const sol of solutions) {
      if (sol.variationLabel) {
        counts.set(sol.variationLabel, (counts.get(sol.variationLabel) || 0) + 1);
      } else {
        primaryCount += 1;
      }
    }
    return {
      primaryCount,
      labels: Array.from(counts.entries()).map(([label, count]) => ({ label, count })),
    };
  }, [solutions]);

  const activeVariationFilter =
    variationFilter !== 'all' &&
    variationFilter !== 'primary' &&
    !variationBuckets.labels.some((v) => v.label === variationFilter)
      ? 'all'
      : variationFilter;

  const openSlotStatsById = useMemo(() => {
    const map = new Map<string, { hasBonus: boolean; hasPriority: boolean; hasFive: boolean }>();
    let bonusCount = 0;
    let prioCount = 0;
    let fiveCount = 0;
    for (const sol of solutions) {
      const hasFive = sol.unusedSlots >= 5;
      let hasBonus = false;
      let hasPriority = false;
      if (sol.unusedSlots > 0) {
        const opts = analyzeRemainingSlots(
          sol.remainingContainers,
          sol.finalPoints,
          sol.torsoIncMultiplier,
          hunterClass,
          effectiveGunnerMode,
          excludedSkillIds
        );
        hasBonus = opts.some((o) => o.categoryGroup === 'support');
        hasPriority = opts.some((o) => o.categoryGroup === 'priority');
      }
      if (hasBonus) bonusCount += 1;
      if (hasPriority) prioCount += 1;
      if (hasFive) fiveCount += 1;
      map.set(sol.id, { hasBonus, hasPriority, hasFive });
    }
    return { map, bonusCount, prioCount, fiveCount };
  }, [solutions, hunterClass, effectiveGunnerMode, excludedSkillIds]);

  const compoundStats = useMemo(() => {
    let compoundCount = 0;
    let fullCount = 0;
    for (const s of solutions) {
      if (isFullSingleFamilySet(s)) fullCount += 1;
      else compoundCount += 1;
    }
    return { compoundCount, fullCount };
  }, [solutions]);

  const activeCompoundResultFilter =
    compoundOnly && compoundStats.fullCount === 0 ? 'all' : compoundResultFilter;

  const allPointFilterSpecs = useMemo(() => {
    const activeIds = searchedAllSkillIds.filter((id) => supportsTenAndFifteen(id));
    if (activeIds.length === 0 || solutions.length === 0) return [];
    return activeIds.map((skillId) => {
      const tiers = getPositiveThresholds(skillId)
        .filter((t) => t.points >= 10)
        .map((t) => t.points);
      const counts = new Map<number, number>();
      for (const pts of tiers) counts.set(pts, 0);
      for (const sol of solutions) {
        const val = sol.finalPoints[skillId] || 0;
        let matchedTier: number | null = null;
        for (const pts of tiers) {
          if (val >= pts) matchedTier = pts;
        }
        if (matchedTier !== null) {
          counts.set(matchedTier, (counts.get(matchedTier) || 0) + 1);
        }
      }
      return {
        skillId,
        skillName: SKILL_MAP[skillId]?.name || skillId,
        tiers: tiers.map((pts) => ({ pts, count: counts.get(pts) || 0 })),
      };
    });
  }, [searchedAllSkillIds, solutions]);

  const filteredSolutions = useMemo(() => {
    const activeTierFilters = allPointFilterSpecs
      .map((spec) => ({
        skillId: spec.skillId,
        ptsList: spec.tiers.map((t) => t.pts),
        selected: allPointFilters[spec.skillId] ?? 'all',
      }))
      .filter((f) => f.selected !== 'all');

    return solutions.filter((s) => {
      if (activeWeaponSlotFilter !== 'all' && getSolutionWeaponSlotsUsed(s) !== activeWeaponSlotFilter) {
        return false;
      }
      if (activeVariationFilter === 'primary' && Boolean(s.variationLabel)) {
        return false;
      }
      if (
        activeVariationFilter !== 'all' &&
        activeVariationFilter !== 'primary' &&
        s.variationLabel !== activeVariationFilter
      ) {
        return false;
      }
      if (activeCompoundResultFilter === 'compound' && isFullSingleFamilySet(s)) {
        return false;
      }
      if (activeCompoundResultFilter === 'full' && !isFullSingleFamilySet(s)) {
        return false;
      }
      if (activeTierFilters.length > 0) {
        for (const tf of activeTierFilters) {
          const val = s.finalPoints[tf.skillId] || 0;
          let matchedTier: number | null = null;
          for (const pts of tf.ptsList) {
            if (val >= pts) matchedTier = pts;
          }
          if (matchedTier !== tf.selected) return false;
        }
      }
      if (openSlotFilter !== 'all') {
        const info = openSlotStatsById.map.get(s.id);
        if (openSlotFilter === 'bonus' && !info?.hasBonus) return false;
        if (openSlotFilter === 'priority' && !info?.hasPriority) return false;
        if (openSlotFilter === 'five' && !info?.hasFive) return false;
      }
      return true;
    });
  }, [
    solutions,
    activeWeaponSlotFilter,
    activeVariationFilter,
    activeCompoundResultFilter,
    allPointFilterSpecs,
    allPointFilters,
    openSlotFilter,
    openSlotStatsById,
  ]);

  const redundancyGroups = useMemo(
    () => groupSolutionsByRedundancy(filteredSolutions, Object.keys(lockedPieces).length),
    [filteredSolutions, lockedPieces]
  );
  const displayedGroups = redundancyGroups;
  const visibleGroups = useMemo(
    () => displayedGroups.slice(0, visibleResultLimit),
    [displayedGroups, visibleResultLimit]
  );
  const totalRedundantCount = filteredSolutions.length - redundancyGroups.length;

  const toggleAutogenUtilitySkill = (skillId: string, defaultPoints: number) => {
    const exists = targets.some((t) => t.skillId === skillId);
    if (exists) {
      setAllModeSkillIds((prev) => prev.filter((id) => id !== skillId));
      setTargets((prev) => prev.filter((t) => t.skillId !== skillId));
      return;
    }
    if (excludedSkillIds.includes(skillId)) {
      setExcludedSkillIds((prev) => prev.filter((id) => id !== skillId));
    }
    if (supportsTenAndFifteen(skillId)) {
      const fifteenPt =
        getPositiveThresholds(skillId).find((t) => t.points >= 15)?.points ?? 15;
      setAllModeSkillIds((prev) => (prev.includes(skillId) ? prev : [...prev, skillId]));
      setTargets((prev) => [...prev, { skillId, points: fifteenPt }]);
    } else {
      setTargets((prev) => [...prev, { skillId, points: defaultPoints }]);
    }
  };

  const applyAutogenCombinedUtility = (
    comboTargets: { skillId: string; points: number }[],
    preferredClass: 'blademaster' | 'gunner' | 'both'
  ) => {
    manualSidebarSkillIdsRef.current.clear();
    onUpdateBasisGenConfig((prev) => {
      const nextClass = preferredClass !== 'both' ? preferredClass : prev.hunterClass;
      return {
        ...prev,
        hunterClass: nextClass,
        lockedPieces: nextClass !== prev.hunterClass ? {} : prev.lockedPieces,
        targets: comboTargets.map((t) => ({ ...t })),
      };
    });
    setPreferredFamilies([]);
    setAvoidSkillsInPreferred({});
    setRandomSeed(0);
  };

  const pct = Math.round((progressInfo?.progress ?? 0) * 100);

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5 sm:py-8 grid grid-cols-1 lg:grid-cols-[330px_1fr] gap-6 lg:gap-8 items-start">
      {/* Mobile Filter Drawer Toggle + Mobile Saved Builds Button */}
      <div className="lg:hidden flex items-center gap-2">
        <button
          type="button"
          onClick={() => setMobileFiltersOpen((v) => !v)}
          className="flex-1 min-w-0 flex items-center justify-between px-4 py-3 bg-slate-900 border border-slate-800 rounded-xl text-xs font-semibold text-slate-100 cursor-pointer min-h-[44px]"
        >
          <span className="flex items-center gap-2 truncate">
            <SlidersHorizontal className="w-4 h-4 text-amber-400 shrink-0" />
            <span className="truncate">
              Solver Params ({targets.length} · {hunterClass === 'blademaster' ? 'BM' : 'GN'} · {weaponSlots}s)
            </span>
          </span>
          {mobileFiltersOpen ? (
            <ChevronUp className="w-4 h-4 text-slate-400 shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
          )}
        </button>
        {onOpenSaved && (
          <button
            type="button"
            onClick={onOpenSaved}
            className="px-3.5 py-3 bg-slate-900 border border-slate-800 hover:border-amber-500/60 text-amber-300 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer tabular-nums min-h-[44px]"
          >
            Saved ({savedCount})
          </button>
        )}
      </div>

      {/* Left Configuration Sidebar (Primary Hunter Type + Loaded Pieces First) */}
      <aside
        className={`${
          mobileFiltersOpen ? 'block' : 'hidden'
        } lg:block space-y-6 bg-slate-900 border border-slate-800 rounded-xl p-5`}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-50">
              Autogen Basis Config
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Shared basis config (+2/+3/+4 deco logic &amp; B/G/BG rules) used by Search &amp; Autogen.
            </p>
          </div>
          <button
            type="button"
            onClick={handleRegenerate}
            title="Regenerate randomized viable pieces"
            className="px-2.5 py-1.5 text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg flex items-center gap-1 shrink-0 cursor-pointer whitespace-nowrap"
          >
            <RotateCw className={`w-3.5 h-3.5 ${isSearching ? 'animate-spin' : ''}`} />
            Re-gen
          </button>
        </div>

        {/* Primary Hunter Class FIRST (B negates G; G negates B; BG fits both) */}
        <div className="space-y-2 pt-2 border-t border-slate-800">
          <label className="block text-xs font-semibold text-amber-300">
            1. Hunter Type
          </label>
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-950 rounded-lg border border-slate-800">
            {(
              [
                { id: 'blademaster', label: 'Blademaster' },
                { id: 'gunner', label: 'Gunner' },
              ] as const
            ).map((cls) => (
              <button
                key={cls.id}
                type="button"
                onClick={() => handleSelectHunterClass(cls.id)}
                className={`py-2 px-2 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer min-h-[36px] ${
                  hunterClass === cls.id
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {cls.label}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-slate-400 leading-snug">
            {hunterClass === 'blademaster'
              ? 'Blademaster armor & shared headpieces (Gunner body pieces excluded).'
              : 'Gunner armor & shared headpieces (Blademaster body pieces excluded).'}
          </p>
          {hunterClass === 'gunner' && (
            <div className="space-y-1.5 pt-1">
              <div className="text-[11px] font-medium text-sky-300">Gunner Weapon Pool</div>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-950 rounded-lg border border-slate-800">
                {(
                  [
                    { id: 'bowgun', label: 'Bowgun' },
                    { id: 'bow', label: 'Bow' },
                  ] as const
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => handleSelectGunnerWeaponMode(mode.id)}
                    className={`py-1.5 px-2 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer min-h-[32px] ${
                      gunnerWeaponMode === mode.id
                        ? 'bg-sky-500 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-slate-400 leading-snug">
                {gunnerWeaponMode === 'bowgun'
                  ? 'Hides Coating Add & ShortCharg.'
                  : 'Hides Recoil & Ammo Add. Precision won’t auto-fill.'}
              </p>
            </div>
          )}
        </div>

        {/* Pre-Gen Rank Pool, Rarity, Piercings & Build Mix (Directly below Blademaster / Gunner) */}
        <div className="space-y-2.5 pt-2 border-t border-slate-800">
          <label className="block text-xs font-semibold text-amber-300">
            2. Rank, Rarity &amp; Pre-Gen Pool
          </label>
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-950 rounded-lg border border-slate-800">
            {[
              { id: 'all', label: 'G & Below' },
              { id: 'hr-lr', label: 'HR & Below' },
              { id: 'lr', label: 'LR Only' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRankPool(opt.id as RankPoolMode)}
                className={`py-2 px-1.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer min-h-[34px] ${
                  rankPool === opt.id
                    ? 'bg-slate-800 text-amber-400 font-semibold'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-950 rounded-lg border border-slate-800">
            {[
              { id: 'g', label: 'G-Rank Only' },
              { id: 'high-g', label: 'G + HR Only' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setRankPool(opt.id as RankPoolMode)}
                className={`py-1.5 px-2 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer min-h-[30px] ${
                  rankPool === opt.id
                    ? 'bg-slate-800 text-amber-400 font-semibold'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-2 pt-0.5">
            <label className="space-y-1 text-[11px] text-slate-400">
              <span>Min Rarity</span>
              <select
                value={minRarity}
                onChange={(e) => setMinRarity(Number(e.target.value))}
                className="w-full bg-slate-950 border border-slate-800 rounded-md px-2 py-1.5 text-xs font-mono text-slate-200"
              >
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((r) => (
                  <option key={r} value={r}>
                    R{r}
                  </option>
                ))}
              </select>
            </label>
            <label className="space-y-1 text-[11px] text-slate-400">
              <span>Max Rarity</span>
              <select
                value={maxRarity}
                onChange={(e) => setMaxRarity(Number(e.target.value))}
                className="w-full bg-slate-950 border border-slate-800 rounded-md px-2 py-1.5 text-xs font-mono text-slate-200"
              >
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((r) => (
                  <option key={r} value={r}>
                    R{r}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none min-h-[26px]">
            <input
              type="checkbox"
              checked={rarityFocus9}
              onChange={(e) => {
                setRarityFocus9(e.target.checked);
                if (e.target.checked) setRankPool('g');
              }}
              className="rounded border-slate-700 bg-slate-950 text-amber-500 focus:ring-amber-500"
            />
            <span>Rarity 9–10 G-Rank focus only</span>
          </label>

          <label className="flex items-start gap-2 text-xs text-emerald-200 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={compoundOnly}
              onChange={(e) => setCompoundOnly(e.target.checked)}
              className="mt-0.5 rounded border-slate-700 bg-slate-950 text-emerald-500"
            />
            <span>Compound armors only (hides 5/5 full sets)</span>
          </label>

          <label className="flex items-start gap-2 text-xs text-slate-200 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={!excludeSpecialAndPiercing}
              onChange={(e) => setExcludeSpecialAndPiercing(!e.target.checked)}
              className="mt-0.5 rounded border-slate-700 bg-slate-950 text-amber-500"
            />
            <span>Include piercings, solo &amp; &lt;4-piece sets</span>
          </label>

          <label className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
            <span>Max Distinct Families</span>
            <select
              value={maxDistinctFamilies ?? ''}
              onChange={(e) =>
                setMaxDistinctFamilies(e.target.value ? Number(e.target.value) : undefined)
              }
              className="bg-slate-950 border border-slate-800 rounded-md px-2 py-1 text-xs text-slate-200"
            >
              <option value="">Any mix</option>
              <option value="2">≤ 2 families</option>
              <option value="3">≤ 3 families</option>
              <option value="4">≤ 4 families</option>
            </select>
          </label>
        </div>

        {/* Loaded / Locked Armor Pieces */}
        <div className="space-y-2.5 pt-2 border-t border-slate-800">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-amber-400" />
              Loaded Armor Pieces ({Object.keys(lockedPieces).length}/5)
            </span>
            {Object.keys(lockedPieces).length > 0 && (
              <button
                type="button"
                onClick={() => setLockedPieces({})}
                className="text-xs text-slate-400 hover:text-amber-400 flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Unlock All
              </button>
            )}
          </div>
          {SLOT_ORDER.map(({ key, label }) => {
            const list = availableArmorBySlot[key];
            return (
              <div key={key} className="grid grid-cols-[54px_1fr] items-center gap-2">
                <span className="text-xs text-slate-400">{label}</span>
                <select
                  value={lockedPieces[key] || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    setLockedPieces((prev) => {
                      const next = { ...prev };
                      if (val) next[key] = val;
                      else delete next[key];
                      return next;
                    });
                  }}
                  className={`w-full min-w-0 bg-slate-950 border rounded-lg px-2 py-2 text-xs truncate ${
                    lockedPieces[key]
                      ? 'border-amber-500/60 text-amber-200 font-medium'
                      : 'border-slate-800 text-slate-200'
                  }`}
                >
                  <option value="">Any {label}</option>
                  {rankTiersOrder.map((tier) => {
                    const groupPieces = list.filter(
                      (p) => getArmorRankTier(p.name, p.rank, p.rarity) === tier
                    );
                    if (groupPieces.length === 0) return null;
                    return (
                      <optgroup key={tier} label={getArmorRankTierLabel(tier)}>
                        {groupPieces.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.name} ({p.slots > 0 ? 'O'.repeat(p.slots) : '-'} · R{p.rarity}
                            {p.torsoInc ? ' · Torso Inc' : ''})
                          </option>
                        ))}
                      </optgroup>
                    );
                  })}
                </select>
              </div>
            );
          })}
        </div>

        {/* Weapon Slot Dependence Switch Rectangle */}
        <div className="space-y-2">
          <label className="block text-xs font-medium text-slate-300">
            Weapon Slot Dependence
          </label>
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-950 rounded-lg border border-slate-800">
            <button
              type="button"
              onClick={() => setWeaponDependence('non-weapon')}
              className={`py-2 px-2 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer min-h-[36px] ${
                weaponDependence === 'non-weapon'
                  ? 'bg-emerald-500 text-slate-950 font-semibold'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Non-Weapon (Tight · 0s)
            </button>
            <button
              type="button"
              onClick={() => setWeaponDependence('weapon-dependent')}
              className={`py-2 px-2 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer min-h-[36px] ${
                weaponDependence === 'weapon-dependent'
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Weapon Dependent (3s)
            </button>
          </div>
          <div className="text-[11px] text-slate-400 leading-snug">
            {weaponDependence === 'weapon-dependent'
              ? 'Weapon Dependent (3s): prioritizes slot-efficient sets using more armor points than decos, leaving open slots.'
              : 'Tight non-weapon mode (0s): prefers 0–1 unused armor slots.'}
          </div>
        </div>

        {/* Search Time / Depth Budget */}
        <div className="space-y-2">
          <label className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
            <Clock className="w-3.5 h-3.5 text-slate-400" />
            Solver Time &amp; Depth Budget
          </label>
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-950 rounded-lg border border-slate-800">
            {[
              { id: 'standard', label: 'Auto (1.6k+)' },
              { id: 'extended', label: 'Extra (3.2k+)' },
              { id: 'deep', label: 'Deep (5.2k+)' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSearchTimeBudget(opt.id as SearchTimeBudget)}
                className={`py-2 px-2 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer min-h-[36px] ${
                  searchTimeBudget === opt.id
                    ? 'bg-slate-800 text-amber-400 font-semibold'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>


        {/* Rarity Priority Mode (Scaling vs Lavish) */}
        <div className="space-y-2">
          <label className="block text-xs font-medium text-slate-300">
            Rarity &amp; Slot Priority Mode
          </label>
          <div className="grid grid-cols-2 gap-1 p-1 bg-slate-950 rounded-lg border border-slate-800">
            <button
              type="button"
              onClick={() => setRarityPriorityMode('scaling')}
              className={`py-2 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer min-h-[36px] ${
                rarityPriorityMode === 'scaling'
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Scaling (R9/R10)
            </button>
            <button
              type="button"
              onClick={() => setRarityPriorityMode('lavish')}
              className={`py-2 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer min-h-[36px] ${
                rarityPriorityMode === 'lavish'
                  ? 'bg-sky-500 text-slate-950 font-semibold'
                  : 'text-slate-400 hover:text-slate-100'
              }`}
            >
              Lavish (Max R10)
            </button>
          </div>
          <p className="text-[11px] text-slate-400 leading-snug">
            {rarityPriorityMode === 'scaling'
              ? 'Scaling: When R9 is used, R9–10 rank top; R6–8 stay viable; R1–5 lowest (allows 1 value chunk/Torso Inc).'
              : 'Lavish: Prioritizes R10 & highest defense G/S/U slot/point pieces while checking standout chunks across rarities.'}
          </p>
        </div>

        {/* Untouched Slot Priority */}
        <div className="space-y-2">
          <label className="block text-xs font-medium text-slate-300">
            Unused Slot Tolerance
          </label>
          <div className="grid grid-cols-3 gap-1 p-1 bg-slate-950 rounded-lg border border-slate-800">
            {[
              { val: 0, label: '0 Left' },
              { val: 1, label: '0–1 Left' },
              { val: 99, label: 'Any' },
            ].map((opt) => (
              <button
                key={opt.val}
                type="button"
                onClick={() => setMaxUnusedSlots(opt.val)}
                className={`py-2 px-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer min-h-[36px] ${
                  maxUnusedSlots === opt.val
                    ? 'bg-slate-800 text-emerald-400 font-semibold'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Optimization Rules */}
        <div className="space-y-2.5 pt-1 border-t border-slate-800">
          <label className="flex items-start gap-2 text-xs text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={prioritizeSameSkillPoints}
              onChange={(e) => setPrioritizeSameSkillPoints(e.target.checked)}
              className="mt-0.5 rounded border-slate-700 bg-slate-950 text-amber-500"
            />
            <span>Prioritise same skill points across all equipment for nomination</span>
          </label>
          <label className="flex items-start gap-2 text-xs text-slate-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={allowOvershoot}
              onChange={(e) => setAllowOvershoot(e.target.checked)}
              className="mt-0.5 rounded border-slate-700 bg-slate-950 text-amber-500"
            />
            <span>Allow skill point overshoot (e.g. 11/10 or 16/15) if all targets activate</span>
          </label>
        </div>

        {/* Target Skills */}
        <div className="space-y-3 pt-3 border-t border-slate-800">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-200">
              Target Compound Skills ({targets.length})
            </span>
            {targets.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  manualSidebarSkillIdsRef.current.clear();
                  setTargets([]);
                  setComposerSteps((prev) =>
                    prev.map((st) => ({
                      ...st,
                      selectedSkills: [],
                      selectedSkillPoints: {},
                    }))
                  );
                }}
                className="text-xs text-slate-400 hover:text-rose-400 cursor-pointer"
              >
                Clear
              </button>
            )}
          </div>

          <div className="space-y-2">
            {targets.map((t) => {
              const def = SKILL_MAP[t.skillId];
              const posThresholds =
                def?.thresholds.filter((th) => !th.isNegative).sort((a, b) => a.points - b.points) ||
                [];
              return (
                <div
                  key={t.skillId}
                  className="flex items-center justify-between gap-2 bg-slate-950 border border-slate-800 rounded-lg px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-100 truncate">
                      {def?.name || t.skillId}
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">
                      {posThresholds.find((th) => th.points === t.points)?.label || `${t.points} pts`}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {supportsTenAndFifteen(t.skillId) && (
                      <button
                        type="button"
                        onClick={() => toggleAllModeForSkill(t.skillId)}
                        title="All (+10/+15/+20): explore every valid tier and filter results by points"
                        className={`px-1.5 py-1 text-[10px] font-semibold rounded border cursor-pointer ${
                          allModeSkillIds.includes(t.skillId)
                            ? 'bg-violet-500/25 border-violet-400/70 text-violet-200'
                            : 'bg-slate-900 border-slate-700 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        All
                      </button>
                    )}
                    <select
                      value={t.points}
                      onChange={(e) => {
                        setAllModeSkillIds((prev) => prev.filter((id) => id !== t.skillId));
                        updateTargetThreshold(t.skillId, Number(e.target.value));
                      }}
                      className="bg-slate-900 border border-slate-700 rounded px-1.5 py-1.5 text-xs font-mono text-amber-400 tabular-nums"
                    >
                      {posThresholds.map((th) => (
                        <option key={th.points} value={th.points}>
                          +{th.points}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={() => removeTarget(t.skillId)}
                      aria-label={`Remove ${def?.name || t.skillId}`}
                      className="p-1.5 text-slate-500 hover:text-rose-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex gap-2">
            <select
              value={newSkillId}
              onChange={(e) => setNewSkillId(e.target.value)}
              className="flex-1 min-w-0 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 text-xs text-slate-200 min-h-[38px]"
            >
              <optgroup
                label={`${
                  hunterClass === 'blademaster'
                    ? 'Blademaster'
                    : gunnerWeaponMode === 'bow'
                    ? 'Bow'
                    : gunnerWeaponMode === 'bowgun'
                    ? 'Bowgun'
                    : 'Gunner'
                } & Shared MHFU Skills`}
              >
                {SKILLS.filter((sk) =>
                  isSkillAllowedForGunnerWeapon(sk.id, hunterClass, effectiveGunnerMode)
                ).map(
                  (sk) => {
                    const sys = getSkillSystemType(sk.id);
                    const sysTag = sys === 'blademaster' ? ' [BM]' : sys === 'gunner' ? ' [GN]' : '';
                    return (
                      <option key={sk.id} value={sk.id}>
                        {sk.name}
                        {sysTag} (
                        {sk.thresholds
                          .filter((t) => !t.isNegative)
                          .map((t) => t.points)
                          .join('/')}
                        )
                      </option>
                    );
                  }
                )}
              </optgroup>
            </select>
            <button
              type="button"
              onClick={addTargetSkill}
              className="px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-lg text-xs font-medium flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer min-h-[38px]"
            >
              <Plus className="w-3.5 h-3.5" />
              Add
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Viewport */}
      <main className="space-y-5 min-w-0">
        {/* Top Tab Workspace Header & Weapon Slot Dependence Switch Rectangle */}
        <section className="bg-slate-900 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                {solverMode === 'piece-search' && (
                  <Layers className="w-4 h-4 text-amber-400 shrink-0" />
                )}
                <h1 className="font-display text-lg sm:text-xl font-semibold text-slate-50">
                  {solverMode === 'piece-search' ? 'Search by Pieces (1–4)' : 'Autogen'}
                </h1>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                {solverMode === 'piece-search'
                  ? 'Pick armor families 1–4 sorted G-Rank Z/X, G-Rank, High Rank S/U, then Low Rank (A–Z within each tier). Relevance puts slot-efficient builds first, then highest defense.'
                  : 'Randomizes viable mixed armor combinations across diverse families (including Obituary Feet, Shinobi, Golden/Carnage Shin & Conga Z) and ranks slot-efficient builds first, then highest defense.'}
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap shrink-0">
              {/* Primary Blademaster / Gunner Selector FIRST on both Piece Search & Autogen */}
              <div className="flex items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-lg">
                {(
                  [
                    { id: 'blademaster', label: 'Blademaster' },
                    { id: 'gunner', label: 'Gunner' },
                  ] as const
                ).map((cls) => (
                  <button
                    key={cls.id}
                    type="button"
                    onClick={() => handleSelectHunterClass(cls.id)}
                    className={`px-2.5 py-1.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      hunterClass === cls.id
                        ? 'bg-amber-500 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {cls.label}
                  </button>
                ))}
              </div>

              {/* Weapon Slot Dependence Switch Rectangle (Collapsed Whole 0s vs 3s) */}
              <div className="flex items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => setWeaponDependence('non-weapon')}
                  className={`px-2.5 py-1.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    weaponDependence === 'non-weapon'
                      ? 'bg-emerald-500 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  Non-Weapon (Tight · 0s)
                </button>
                <button
                  type="button"
                  onClick={() => setWeaponDependence('weapon-dependent')}
                  className={`px-2.5 py-1.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    weaponDependence === 'weapon-dependent'
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  Weapon Dependent (3s)
                </button>
              </div>

              {/* Rarity Priority Mode (Scaling vs Lavish) */}
              <div className="flex items-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-lg">
                <button
                  type="button"
                  onClick={() => setRarityPriorityMode('scaling')}
                  title="Scaling: R9+R10 priority, R6–R8 viable, R1–R5 least (1 chunk ok)"
                  className={`px-2.5 py-1.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    rarityPriorityMode === 'scaling'
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  Scaling
                </button>
                <button
                  type="button"
                  onClick={() => setRarityPriorityMode('lavish')}
                  title="Lavish: Max R10 & defense with G/S/U slot & point priority"
                  className={`px-2.5 py-1.5 text-[11px] font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    rarityPriorityMode === 'lavish'
                      ? 'bg-sky-500 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  Lavish
                </button>
              </div>

              {/* Pre-Gen Compound Armor Only Toggle (Default ON across Search & Autogen) */}
              <button
                type="button"
                onClick={() => setCompoundOnly(!compoundOnly)}
                title="Default ON: show only compound/mixed armor sets (>=2 families) to minimize negative skills"
                className={`px-2.5 py-2 text-[11px] font-medium rounded-lg border transition-colors whitespace-nowrap cursor-pointer ${
                  compoundOnly
                    ? 'bg-emerald-500/20 border-emerald-500/60 text-emerald-200 font-semibold'
                    : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-100'
                }`}
              >
                {compoundOnly ? 'Compound Only: ON' : 'Compound Only: OFF'}
              </button>

              <button
                type="button"
                onClick={() =>
                  solverMode === 'piece-search'
                    ? runComposerCompound()
                    : startManualSearch({
                        preferredFamilies: [],
                        strictPreferredFamilies: false,
                        excludeSpecialAndPiercing: false,
                        requiredSpecialQueries: [],
                        maxDistinctFamilies: undefined,
                        randomSeed: 0,
                      })
                }
                className="px-3.5 py-2 text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                {solverMode === 'piece-search' ? (
                  <>
                    <Search className="w-3.5 h-3.5" />
                    Search Sets
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5" />
                    Generate Sets
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Pre-Gen Rank Pool, Rarity, Piercing & Build Mix Strip directly below Blademaster / Gunner */}
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 pt-2 border-t border-slate-800/80 text-[11px]">
            {hunterClass === 'gunner' && (
              <div className="flex items-center gap-1.5 shrink-0 pr-3 border-r border-slate-800/80">
                <span className="font-semibold text-sky-300 whitespace-nowrap">Gunner Weapon:</span>
                <div className="flex items-center gap-1 p-0.5 bg-slate-950 border border-slate-800 rounded-lg">
                  {(
                    [
                      { id: 'bowgun', label: 'Bowgun' },
                      { id: 'bow', label: 'Bow' },
                    ] as const
                  ).map((mode) => (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => handleSelectGunnerWeaponMode(mode.id)}
                      title={
                        mode.id === 'bowgun'
                          ? 'Bowgun mode: hides Coating Add & ShortCharg'
                          : 'Bow mode: hides Recoil & Ammo Add; keeps Precision manual-only (no auto-fill)'
                      }
                      className={`px-2 py-1 rounded-md font-medium whitespace-nowrap cursor-pointer transition-colors ${
                        gunnerWeaponMode === mode.id
                          ? 'bg-sky-500 text-slate-950 font-semibold'
                          : 'text-slate-400 hover:text-slate-100'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="flex items-center gap-1.5 shrink-0">
              <span className="font-semibold text-slate-400 whitespace-nowrap">Rank Pool:</span>
              <div className="flex items-center gap-1 p-0.5 bg-slate-950 border border-slate-800 rounded-lg">
                {(
                  [
                    { id: 'all', label: 'G & Below' },
                    { id: 'hr-lr', label: 'HR & Below' },
                    { id: 'lr', label: 'LR Only' },
                    { id: 'g', label: 'G Only' },
                    { id: 'high-g', label: 'G + HR' },
                  ] as { id: RankPoolMode; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setRankPool(opt.id)}
                    className={`px-2 py-1 rounded-md font-medium whitespace-nowrap cursor-pointer transition-colors ${
                      rankPool === opt.id
                        ? 'bg-slate-800 text-amber-300 font-semibold'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-1.5 text-slate-400 shrink-0">
              <span>Rarity</span>
              <select
                value={minRarity}
                onChange={(e) => setMinRarity(Number(e.target.value))}
                className="bg-slate-950 border border-slate-800 rounded-md px-1.5 py-1 font-mono text-slate-200"
                aria-label="Minimum rarity"
              >
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((r) => (
                  <option key={r} value={r}>
                    R{r}
                  </option>
                ))}
              </select>
              <span>–</span>
              <select
                value={maxRarity}
                onChange={(e) => setMaxRarity(Number(e.target.value))}
                className="bg-slate-950 border border-slate-800 rounded-md px-1.5 py-1 font-mono text-slate-200"
                aria-label="Maximum rarity"
              >
                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((r) => (
                  <option key={r} value={r}>
                    R{r}
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => setExcludeSpecialAndPiercing(!excludeSpecialAndPiercing)}
              className={`px-2 py-1 rounded-md border font-medium whitespace-nowrap cursor-pointer transition-colors shrink-0 ${
                !excludeSpecialAndPiercing
                  ? 'bg-amber-500/15 border-amber-500/50 text-amber-200'
                  : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-100'
              }`}
            >
              Piercings &amp; &lt;4-pc: {!excludeSpecialAndPiercing ? 'ON' : 'OFF'}
            </button>

            <label className="flex items-center gap-1.5 text-slate-400 shrink-0">
              <span>Build Mix</span>
              <select
                value={maxDistinctFamilies ?? ''}
                onChange={(e) =>
                  setMaxDistinctFamilies(e.target.value ? Number(e.target.value) : undefined)
                }
                className="bg-slate-950 border border-slate-800 rounded-md px-1.5 py-1 text-slate-200"
              >
                <option value="">Any</option>
                <option value="2">≤2 Fam</option>
                <option value="3">≤3 Fam</option>
                <option value="4">≤4 Fam</option>
              </select>
            </label>
          </div>

          {solverMode === 'autogen' && (
            <div className="space-y-3 pt-2 border-t border-slate-800">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-semibold text-amber-300">
                    RNG Combined Utility Skill List (60% +4-Only / 40% +3 + Prio +3)
                  </div>
                  <p className="text-[11px] text-slate-400">
                    {hunterClass === 'blademaster'
                      ? 'Blademaster active. '
                      : gunnerWeaponMode === 'bow'
                      ? 'Gunner (Bow) active — Recoil/Ammo Add hidden, Precision not auto-filled. '
                      : gunnerWeaponMode === 'bowgun'
                      ? 'Gunner (Bowgun) active — Coating Add & ShortCharg hidden. '
                      : 'Gunner active. '}
                    Pick a rolled 2-skill preset below or re-roll fresh utility combinations.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setRngCombinedUtilities(
                      rollAutogenCombinedUtilities(
                        hunterClass,
                        excludeStatusEffects,
                        6,
                        Math.random,
                        effectiveGunnerMode,
                        excludedSkillIds
                      )
                    )
                  }
                  className="px-2.5 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-amber-300 rounded-lg cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5"
                >
                  <Dices className="w-3.5 h-3.5" />
                  Re-roll Utility List
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {rngCombinedUtilities.map((cu) => {
                  const isMatch =
                    cu.targets.length === targets.length &&
                    cu.targets.every((ct) =>
                      targets.some((t) => t.skillId === ct.skillId && t.points === ct.points)
                    );
                  return (
                    <button
                      key={cu.id}
                      type="button"
                      onClick={() => applyAutogenCombinedUtility(cu.targets, cu.hunterClass)}
                      title={
                        cu.mode === 'four-plus-3'
                          ? '60% +4-Only + Priority +3'
                          : '40% +3 + Priority +3'
                      }
                      className={`px-2.5 py-1.5 text-[11px] font-medium rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                        isMatch
                          ? 'bg-amber-500/20 border-amber-500/70 text-amber-200'
                          : cu.mode === 'four-plus-3'
                          ? 'bg-slate-950 border-amber-500/30 text-slate-200 hover:border-amber-400/70'
                          : 'bg-slate-950 border-sky-500/30 text-slate-200 hover:border-sky-400/70'
                      }`}
                    >
                      {cu.label}
                    </button>
                  );
                })}
              </div>

              {/* Autogen Best Fit placed BEFORE Standard MHFU Skill List */}
              {targets.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-950/90 border border-emerald-500/35 rounded-lg px-3 py-2">
                  <div className="text-[11px] text-slate-300 truncate">
                    <span className="font-semibold text-emerald-300">Active Targets:</span>{' '}
                    {targets
                      .map((t) => `${SKILL_MAP[t.skillId]?.name || t.skillId} +${t.points}`)
                      .join(' · ')}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setRandomSeed(0);
                      setPreferredFamilies([]);
                      setStrictPreferredFamilies(false);
                      setExcludeSpecialAndPiercing(false);
                      setRequiredSpecialQueries([]);
                      setMaxDistinctFamilies(undefined);
                      startManualSearch({
                        preferredFamilies: [],
                        strictPreferredFamilies: false,
                        excludeSpecialAndPiercing: false,
                        requiredSpecialQueries: [],
                        maxDistinctFamilies: undefined,
                        randomSeed: 0,
                      });
                    }}
                    className="px-3 py-1.5 text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-lg cursor-pointer whitespace-nowrap shrink-0 flex items-center gap-1.5"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Autogen Best Fit
                  </button>
                </div>
              )}

              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-[11px] text-slate-400">
                    Standard MHFU Skill List ({hunterClass === 'blademaster' ? 'Blademaster + Shared' : gunnerWeaponMode === 'bow' ? 'Bow + Shared' : gunnerWeaponMode === 'bowgun' ? 'Bowgun + Shared' : 'Gunner + Shared'}) — select any skill &amp; pick +10 / +15 / +20 points:
                  </div>
                  {targets.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        manualSidebarSkillIdsRef.current.clear();
                        setAllModeSkillIds([]);
                        setTargets([]);
                        setComposerSteps((prev) =>
                          prev.map((st) => ({
                            ...st,
                            selectedSkills: [],
                            selectedSkillPoints: {},
                          }))
                        );
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-slate-950 border border-slate-800 hover:border-rose-500/60 hover:text-rose-300 text-slate-300 rounded-md cursor-pointer whitespace-nowrap"
                    >
                      <Trash2 className="w-3 h-3" />
                      Clear All ({targets.length})
                    </button>
                  )}
                </div>

                {/* Activated Skills List with Trash Option */}
                {targets.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 bg-slate-950/70 border border-slate-800 rounded-lg px-2.5 py-2">
                    <span className="text-[11px] font-medium text-slate-400 mr-1">
                      Activated ({targets.length}):
                    </span>
                    {targets.map((t) => {
                      const def = SKILL_MAP[t.skillId];
                      const activeLabel =
                        def?.thresholds.find((th) => !th.isNegative && th.points === t.points)?.label ||
                        `+${t.points}`;
                      return (
                        <div
                          key={`active-list-${t.skillId}`}
                          className="inline-flex items-center gap-1.5 bg-slate-900 border border-emerald-500/40 rounded-md pl-2 pr-1 py-0.5 text-[11px]"
                        >
                          <span className="text-emerald-200 font-medium">
                            {def?.name || t.skillId}
                          </span>
                          <span className="font-mono text-[10px] text-amber-300 tabular-nums">
                            +{t.points}
                          </span>
                          <span className="text-[10px] text-slate-400 hidden sm:inline">
                            ({activeLabel})
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setAllModeSkillIds((prev) => prev.filter((id) => id !== t.skillId));
                              removeTarget(t.skillId);
                            }}
                            aria-label={`Remove ${def?.name || t.skillId}`}
                            title={`Remove ${def?.name || t.skillId}`}
                            className="p-1 text-slate-400 hover:text-rose-400 cursor-pointer rounded hover:bg-slate-800"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Excluded Skills Strip */}
                {excludedSkillIds.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 bg-rose-950/30 border border-rose-500/30 rounded-lg px-2.5 py-2">
                    <span className="text-[11px] font-medium text-rose-300 mr-1">
                      Excluded ({excludedSkillIds.length}):
                    </span>
                    {excludedSkillIds.map((exId) => {
                      const def = SKILL_MAP[exId];
                      return (
                        <div
                          key={`excluded-list-${exId}`}
                          className="inline-flex items-center gap-1 bg-slate-900 border border-rose-500/40 rounded-md pl-2 pr-1 py-0.5 text-[11px]"
                        >
                          <span className="text-rose-200 line-through">
                            {def?.name || exId}
                          </span>
                          <button
                            type="button"
                            onClick={() => toggleExcludedSkill(exId)}
                            aria-label={`Un-exclude ${def?.name || exId}`}
                            title={`Un-exclude ${def?.name || exId}`}
                            className="p-0.5 text-rose-300/80 hover:text-slate-100 cursor-pointer rounded hover:bg-slate-800"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      );
                    })}
                    <button
                      type="button"
                      onClick={() => {
                        setExcludedSkillIds([]);
                        setRngCombinedUtilities(
                          rollAutogenCombinedUtilities(
                            hunterClass,
                            excludeStatusEffects,
                            6,
                            Math.random,
                            effectiveGunnerMode,
                            []
                          )
                        );
                      }}
                      className="ml-auto px-2 py-0.5 text-[10px] font-medium text-rose-200 hover:text-slate-100 border border-rose-500/40 rounded cursor-pointer"
                    >
                      Clear Excluded
                    </button>
                  </div>
                )}

                {/* Category / System Filter Tabs + Search */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1">
                    {(
                      [
                        {
                          id: 'all',
                          label: `All (${
                            SKILLS.filter((sk) =>
                              isSkillAllowedForGunnerWeapon(sk.id, hunterClass, effectiveGunnerMode)
                            ).length
                          })`,
                        },
                        { id: 'popular', label: 'Popular' },
                        {
                          id: 'system',
                          label:
                            hunterClass === 'blademaster'
                              ? 'Blademaster Only'
                              : 'Gunner Only',
                        },
                        { id: 'offense', label: 'Offense' },
                        { id: 'defense', label: 'Defense & Res' },
                        { id: 'support', label: 'Support & Util' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setSkillUtilityTab(tab.id)}
                        className={`px-2 py-1 text-[11px] font-medium rounded border cursor-pointer whitespace-nowrap ${
                          skillUtilityTab === tab.id
                            ? 'bg-amber-500/20 border-amber-500/70 text-amber-200'
                            : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                  <input
                    type="text"
                    value={skillUtilityQuery}
                    onChange={(e) => setSkillUtilityQuery(e.target.value)}
                    placeholder="Filter MHFU skills (e.g. Artisan, NormalS, Reload)..."
                    className="w-full sm:w-64 bg-slate-950 border border-slate-800 rounded-md px-2.5 py-1 text-xs text-slate-200 placeholder:text-slate-500"
                  />
                </div>

                <div className="max-h-60 overflow-y-auto pr-1 flex flex-wrap gap-1.5 content-start">
                  {SKILLS.filter((sk) => {
                    if (
                      !isSkillAllowedForGunnerWeapon(sk.id, hunterClass, effectiveGunnerMode)
                    ) {
                      return false;
                    }
                    const sys = getSkillSystemType(sk.id);
                    if (skillUtilityTab === 'popular') {
                      const isPop = AUTOGEN_QUICK_UTILITY_SKILLS.some((q) => q.skillId === sk.id);
                      if (!isPop) return false;
                    } else if (skillUtilityTab === 'system') {
                      if (sys === 'shared') return false;
                    } else if (skillUtilityTab === 'offense') {
                      if (sk.category !== 'offense' && sk.category !== 'gunner') return false;
                    } else if (skillUtilityTab === 'defense') {
                      if (sk.category !== 'defense') return false;
                    } else if (skillUtilityTab === 'support') {
                      if (sk.category !== 'support' && sk.category !== 'utility') return false;
                    }
                    const q = skillUtilityQuery.trim().toLowerCase();
                    if (!q) return true;
                    return (
                      sk.name.toLowerCase().includes(q) ||
                      sk.id.toLowerCase().includes(q) ||
                      sk.thresholds.some((t) => !t.isNegative && t.label.toLowerCase().includes(q))
                    );
                  })
                    .sort((a, b) => a.name.localeCompare(b.name))
                    .map((sk) => {
                    const activeTarget = targets.find((t) => t.skillId === sk.id);
                    const isExcluded = excludedSkillIds.includes(sk.id);
                    const posThresholds = getPositiveThresholds(sk.id);
                    const defaultPts =
                      AUTOGEN_QUICK_UTILITY_SKILLS.find((q) => q.skillId === sk.id)?.points ??
                      posThresholds[0]?.points ??
                      10;
                    const sys = getSkillSystemType(sk.id);
                    const threshTitles = posThresholds
                      .map((t) => `+${t.points} ${t.label}`)
                      .join(' / ');
                    return (
                      <div
                        key={sk.id}
                        title={`${sk.name}: ${threshTitles} — ${sk.description}`}
                        className={`inline-flex items-center rounded border overflow-hidden ${
                          isExcluded
                            ? 'border-rose-500/50 bg-rose-950/30'
                            : 'border-slate-800 bg-slate-950'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => toggleAutogenUtilitySkill(sk.id, defaultPts)}
                          className={`px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap flex items-center gap-1 ${
                            activeTarget
                              ? 'bg-emerald-500/20 text-emerald-200'
                              : isExcluded
                              ? 'text-rose-200/80 line-through hover:text-rose-100'
                              : 'text-slate-300 hover:text-slate-100'
                          }`}
                        >
                          <span>{sk.name}</span>
                          {sys !== 'shared' && (
                            <span
                              className={`font-mono text-[9px] px-1 rounded ${
                                sys === 'blademaster'
                                  ? 'bg-amber-500/15 text-amber-300'
                                  : 'bg-sky-500/15 text-sky-300'
                              }`}
                            >
                              {sys === 'blademaster' ? 'BM' : 'GN'}
                            </span>
                          )}
                        </button>
                        {activeTarget && posThresholds.length > 0 && (
                          <div className="flex items-center border-l border-slate-800 bg-slate-900">
                            {posThresholds.map((th) => (
                              <button
                                key={th.points}
                                type="button"
                                onClick={() => {
                                  setAllModeSkillIds((prev) => prev.filter((id) => id !== sk.id));
                                  updateTargetThreshold(sk.id, th.points);
                                }}
                                className={`px-1.5 py-1 text-[10px] font-mono tabular-nums cursor-pointer ${
                                  activeTarget.points === th.points && !allModeSkillIds.includes(sk.id)
                                    ? 'bg-amber-500 text-slate-950 font-semibold'
                                    : 'text-slate-400 hover:text-slate-100'
                                }`}
                              >
                                +{th.points}
                              </button>
                            ))}
                            {supportsTenAndFifteen(sk.id) && (
                              <button
                                type="button"
                                onClick={() => toggleAllModeForSkill(sk.id)}
                                title="All (+10/+15/+20): explore every valid tier and filter results by points"
                                className={`px-1.5 py-1 text-[10px] font-semibold cursor-pointer border-l border-slate-800 ${
                                  allModeSkillIds.includes(sk.id)
                                    ? 'bg-violet-500 text-slate-950'
                                    : 'text-violet-300/80 hover:text-violet-200'
                                }`}
                              >
                                All
                              </button>
                            )}
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => toggleExcludedSkill(sk.id)}
                          title={
                            isExcluded
                              ? `Un-exclude ${sk.name}`
                              : `Exclude ${sk.name} from auto-fill, RNG, leftover scoring & open-slot suggestions`
                          }
                          aria-label={isExcluded ? `Un-exclude ${sk.name}` : `Exclude ${sk.name}`}
                          className={`px-1.5 py-1 text-[10px] font-mono font-semibold border-l cursor-pointer transition-colors ${
                            isExcluded
                              ? 'border-rose-500/50 bg-rose-500 text-slate-950 hover:bg-rose-400'
                              : 'border-slate-800 bg-slate-900/70 text-rose-300/75 hover:bg-rose-500/20 hover:text-rose-200'
                          }`}
                        >
                          ex
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {solverMode === 'piece-search' && (
            <div className="space-y-3 pt-2 border-t border-slate-800">
              <div
                className={`grid grid-cols-1 gap-2.5 ${
                  showThirdComposerStep
                    ? 'md:grid-cols-2 xl:grid-cols-4'
                    : 'md:grid-cols-3'
                }`}
              >
                {composerSteps.map((step, stepIdx) => {
                  if (!showThirdComposerStep && step.id === 'step-3') return null;
                  const isThird = step.id === 'step-3';
                  const isBar4 = stepIdx === 3;
                  const isHeadPiercing = isStepHeadPiercing(step, stepIdx);
                  const availableSkills = getSkillsForStepFamily(step.familyQuery);
                  return (
                    <div
                      key={step.id}
                      className="rounded-lg border border-slate-800 bg-slate-950/70 p-3 space-y-2.5 flex flex-col justify-between"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`text-[11px] font-semibold uppercase tracking-wide ${
                              isBar4 ? 'text-sky-400' : 'text-amber-400'
                            }`}
                          >
                            {isBar4 ? 'Piercings & Incomplete' : isThird ? 'Third (Optional)' : step.label}
                          </span>
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] text-slate-500">
                              {isBar4 ? 'Head / <4' : `Piece ${stepIdx + 1}`}
                            </span>
                            {isThird && (
                              <button
                                type="button"
                                onClick={() => {
                                  const step3Skills = new Set(
                                    composerSteps.find((cs) => cs.id === 'step-3')?.selectedSkills || []
                                  );
                                  const nextSteps = composerSteps.map((cs) =>
                                    cs.id === 'step-3'
                                      ? {
                                          ...cs,
                                          familyQuery: 'none',
                                          selectedSkills: [],
                                          selectedSkillPoints: {},
                                        }
                                      : cs
                                  );
                                  setShowThirdComposerStep(false);
                                  setComposerSteps(nextSteps);
                                  syncTargetsFromComposer(nextSteps, false, step3Skills, false);
                                }}
                                className="text-[11px] text-slate-400 hover:text-rose-300 cursor-pointer"
                              >
                                Remove
                              </button>
                            )}
                          </div>
                        </div>

                        {isBar4 ? (
                          <select
                            value={step.familyQuery}
                            onChange={(e) => updateComposerStepFamily(step.id, e.target.value)}
                            className="w-full bg-slate-900 border border-slate-700 rounded-md px-2.5 py-1.5 text-xs text-slate-100"
                          >
                            <option value="none">None (Exclude Piercings &amp; &lt;4 / Torso Inc)</option>
                            <optgroup label="All Head Piercings (1 Head Slot · Not Stackable)">
                              <option value={SPECIAL_ALL_PIERCINGS_QUERY}>
                                All Piercings (Head Only · 1 Skill Max)
                              </option>
                            </optgroup>
                            {(['g', 'high', 'low'] as const).map((rankKey) => {
                              const rankLabel =
                                rankKey === 'g'
                                  ? 'G-Rank'
                                  : rankKey === 'high'
                                  ? 'High Rank'
                                  : 'Low Rank';
                              const rankPiercings = piercingAndIncomplete.piercings.filter(
                                (sc) => sc.rank === rankKey
                              );
                              if (rankPiercings.length === 0) return null;
                              return (
                                <optgroup
                                  key={`pierce-${rankKey}`}
                                  label={`${rankLabel} · Head Piercings`}
                                >
                                  {rankPiercings.map((sc) => (
                                    <option key={sc.query} value={sc.query}>
                                      {sc.label}
                                    </option>
                                  ))}
                                </optgroup>
                              );
                            })}
                            {(['g', 'high', 'low'] as const).map((rankKey) => {
                              const rankLabel =
                                rankKey === 'g'
                                  ? 'G-Rank'
                                  : rankKey === 'high'
                                  ? 'High Rank'
                                  : 'Low Rank';
                              const rankIncomplete = piercingAndIncomplete.incompleteSets.filter(
                                (sc) => sc.rank === rankKey
                              );
                              if (rankIncomplete.length === 0) return null;
                              return (
                                <optgroup
                                  key={`inc-${rankKey}`}
                                  label={`${rankLabel} · Incomplete & Torso Inc (<4 Pcs)`}
                                >
                                  {rankIncomplete.map((sc) => (
                                    <option key={sc.query} value={sc.query}>
                                      {sc.label}
                                    </option>
                                  ))}
                                </optgroup>
                              );
                            })}
                          </select>
                        ) : (
                          <select
                            value={step.familyQuery}
                            onChange={(e) => updateComposerStepFamily(step.id, e.target.value)}
                            className="w-full bg-slate-900 border border-slate-700 rounded-md px-2.5 py-1.5 text-xs text-slate-100"
                          >
                            {stepIdx > 0 && (
                              <option value="none">None — Selected Sets Only</option>
                            )}
                            <option value="any">
                              {stepIdx === 0
                                ? 'Any (Open Slots)'
                                : 'Any (Allow 1 Open Armor Family)'}
                            </option>
                            {rankTiersOrder.map((tier) => {
                              const tierFamilies = familyCatalog.filter((f) => f.rankTier === tier);
                              if (tierFamilies.length === 0) return null;
                              return (
                                <optgroup key={tier} label={getArmorRankTierLabel(tier)}>
                                  {tierFamilies.map((f) => (
                                    <option key={f.family} value={f.family}>
                                      {f.displayName}
                                    </option>
                                  ))}
                                </optgroup>
                              );
                            })}
                          </select>
                        )}

                        {step.familyQuery === 'none' ? (
                          <div className="text-[11px] text-slate-400 leading-relaxed pt-1">
                            {isBar4
                              ? 'Excluded: Piercings, solo pieces, Torso Inc, and <4 incomplete sets will NOT appear.'
                              : 'None selected: stays strictly inside your chosen set(s) with no outside wildcard armor.'}
                          </div>
                        ) : step.familyQuery === 'any' ? (
                          <div className="text-[11px] text-slate-400 leading-relaxed pt-1">
                            {isBar4
                              ? 'Optional: lock a Head Piercing (1 skill only) or <4-piece incomplete / Torso Inc set.'
                              : 'Open armor slot solved for highest active-skill & decoration efficiency.'}
                          </div>
                        ) : availableSkills.length === 0 ? (
                          <div className="text-[11px] text-slate-500 pt-1">
                            {isBar4
                              ? 'Torso Inc / open-slot special piece (doubles Chest points & slots).'
                              : 'No pieces in current hunter/rank pool.'}
                          </div>
                        ) : (
                          <div className="space-y-1">
                            <div className="text-[11px] text-slate-400">
                              {isHeadPiercing
                                ? 'Head slot — choose 1 skill (not stackable):'
                                : 'Choose utility / skill:'}
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              {availableSkills.map((sk) => {
                                const selected = step.selectedSkills.includes(sk);
                                const def = SKILL_MAP[sk];
                                const posThresholds = getPositiveThresholds(sk);
                                const chosenPts =
                                  step.selectedSkillPoints?.[sk] ?? getDefaultThresholdForSkill(sk);
                                return (
                                  <div
                                    key={sk}
                                    className={`inline-flex items-center rounded border overflow-hidden ${
                                      selected
                                        ? isHeadPiercing
                                          ? 'border-sky-400/70 bg-sky-500/15'
                                          : 'border-amber-500/70 bg-amber-500/15'
                                        : 'border-slate-800 bg-slate-900'
                                    }`}
                                  >
                                    <button
                                      type="button"
                                      onClick={() => toggleComposerStepSkill(step.id, sk)}
                                      className={`px-2 py-1 text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                                        selected
                                          ? isHeadPiercing
                                            ? 'text-sky-200'
                                            : 'text-amber-200'
                                          : 'text-slate-300 hover:text-slate-100'
                                      }`}
                                    >
                                      {def?.name || sk}
                                    </button>
                                    {selected && posThresholds.length > 1 && (
                                      <div className="flex items-center border-l border-slate-800 bg-slate-950/90">
                                        {posThresholds.map((th) => (
                                          <button
                                            key={th.points}
                                            type="button"
                                            onClick={() =>
                                              setComposerStepSkillPoints(step.id, sk, th.points)
                                            }
                                            className={`px-1.5 py-1 text-[10px] font-mono tabular-nums cursor-pointer ${
                                              chosenPts === th.points
                                                ? 'bg-amber-500 text-slate-950 font-semibold'
                                                : 'text-slate-400 hover:text-slate-100'
                                            }`}
                                          >
                                            +{th.points}
                                          </button>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex items-center justify-between gap-3 flex-wrap pt-1">
                <div className="text-[11px] text-slate-400">
                  {composerStatusNote ? (
                    <span className="text-emerald-300">{composerStatusNote}</span>
                  ) : (
                    <span>
                      Unified Basis Config (+2/+3/+4 deco logic · {hunterClass === 'blademaster' ? 'Blademaster' : 'Gunner'} · active-skill priority &amp; +10/+15/+20 tiers).
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2 flex-wrap shrink-0">
                  {!showThirdComposerStep && (
                    <button
                      type="button"
                      onClick={() => setShowThirdComposerStep(true)}
                      className="px-2.5 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-amber-300 rounded-lg cursor-pointer whitespace-nowrap flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Add 3rd / Wildcard
                    </button>
                  )}
                  {preferredFamilies.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setPreferredFamilies([]);
                        setAvoidSkillsInPreferred({});
                        setComposerStatusNote(null);
                        setComposerSteps(DEFAULT_COMPOSER_STEPS);
                        setShowThirdComposerStep(false);
                        manualSidebarSkillIdsRef.current.clear();
                        setTargets([]);
                      }}
                      className="px-2.5 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg cursor-pointer whitespace-nowrap"
                    >
                      Clear Family Filter
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => runComposerCompound()}
                    className="px-4 py-1.5 text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg cursor-pointer whitespace-nowrap flex items-center gap-1.5"
                  >
                    <Search className="w-3.5 h-3.5" />
                    Search Sets
                  </button>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Live Async Progress Bar (when inline-updating without full loading page) */}
        {isSearching && progressInfo && !showLoadingPage && hasCompletedOnce && (
          <section className="bg-slate-900 border border-amber-500/40 rounded-xl p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2 text-xs font-medium text-slate-100">
                <Loader2 className="w-4 h-4 text-amber-400 animate-spin shrink-0" />
                <span>
                  {progressInfo.phase === 'scanning'
                    ? 'Scanning piece combinations & active-skill fits'
                    : 'Finalizing clean active-skill builds'}
                </span>
              </div>
              <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
                <span className="text-amber-400 font-semibold">{pct}%</span>
                <span className="text-slate-400">
                  Est. finish: <span className="text-slate-100">{formatDurationEstimate(progressInfo.etaMs)}</span>
                </span>
                <button
                  type="button"
                  onClick={handleCancelSearch}
                  className="px-2 py-0.5 text-[11px] font-sans bg-slate-800 hover:bg-slate-700 text-slate-300 rounded cursor-pointer"
                >
                  Stop
                </button>
              </div>
            </div>
            <div className="h-1.5 w-full bg-slate-950 rounded-full overflow-hidden">
              <div
                className="h-full bg-amber-500 transition-transform duration-150 origin-left"
                style={{ transform: `scaleX(${Math.max(0.04, progressInfo.progress)})` }}
              />
            </div>
            <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono tabular-nums">
              <span>
                Evaluated {progressInfo.evaluated}
                {progressInfo.estimatedTotal > 0 ? ` / ${progressInfo.estimatedTotal}` : ''} sets
              </span>
              <span>{progressInfo.foundCount} valid combinations found so far</span>
            </div>
          </section>
        )}

        {/* Autogen Pre-Generation 2-Skill Chooser & RNG (ONLY in Autogen mode — removed on Piece Search) */}
        {solverMode === 'autogen' && (
          <section className="bg-slate-900 border border-slate-800 rounded-xl p-4 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="space-y-0.5 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <Dices className="w-4 h-4 text-amber-400 shrink-0" />
                  <span className="text-xs font-semibold text-slate-100">
                    2-Skill Autogen Chooser &amp; RNG Basis
                  </span>
                  <span className="text-[11px] font-mono text-amber-300">
                    60% +4-Only/+3 Split · 40% +3/+3
                  </span>
                </div>
                <p className="text-[11px] text-slate-400">
                  Choose 2 skills directly (+4 slotted skills &amp; +3 decos) or roll RNG manually before starting generation.
                </p>
              </div>
              <div className="flex items-center gap-2 flex-wrap shrink-0">
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-200 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={enableAutogenVariations}
                    onChange={(e) => setEnableAutogenVariations(e.target.checked)}
                    className="rounded border-slate-700 bg-slate-950 text-violet-500"
                  />
                  <span>20/15/10 &amp; +Skill Variations</span>
                </label>
                <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-200 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={excludeStatusEffects}
                    onChange={(e) => setExcludeStatusEffects(e.target.checked)}
                    className="rounded border-slate-700 bg-slate-950 text-amber-500"
                  />
                  <span>Exclude Status Effects</span>
                </label>
                <button
                  type="button"
                  onClick={() => handleRollAutogenRng(false)}
                  className="px-3 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Dices className="w-3.5 h-3.5 text-amber-400" />
                  Roll 2 RNG Skills
                </button>
                <button
                  type="button"
                  onClick={() => handleRollAutogenRng(true)}
                  className="px-3 py-1.5 text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5" />
                  Roll RNG &amp; Generate
                </button>
              </div>
            </div>

            {/* Direct 2-Skill Chooser (+4 Slotted Skills & +3 Deco Pool) */}
            <div className="grid grid-cols-1 md:grid-cols-[1fr_1fr_auto] gap-2.5 items-end bg-slate-950/70 border border-slate-800 rounded-lg p-3">
              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-amber-300">
                  Skill 1 (+4 Slotted / +3 Deco)
                </label>
                <div className="flex gap-1.5">
                  <select
                    value={chooserSkill1}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setChooserSkill1(nextId);
                      if (supportsTenAndFifteen(nextId)) {
                        setChooserPts1(-1);
                      } else {
                        const firstPt = getPositiveThresholds(nextId)[0]?.points ?? 10;
                        setChooserPts1(firstPt);
                      }
                    }}
                    className="flex-1 min-w-0 bg-slate-900 border border-slate-700 rounded-md px-2 py-1.5 text-xs text-slate-100"
                  >
                    <optgroup label={`+4 Slotted Skills (${autogenRngPools.plusFourOnly.length})`}>
                      {autogenRngPools.plusFourOnly.map((sk) => (
                        <option key={`p4-${sk.skillId}`} value={sk.skillId}>
                          {sk.skillName} ({sk.decoBadge})
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label={`+3 Deco Skills (${autogenRngPools.plusThree.length})`}>
                      {autogenRngPools.plusThree.map((sk) => (
                        <option key={`p3-a-${sk.skillId}`} value={sk.skillId}>
                          {sk.skillName} ({sk.decoBadge})
                        </option>
                      ))}
                    </optgroup>
                  </select>
                  <select
                    value={
                      chooserPts1 === -1 && !supportsTenAndFifteen(chooserSkill1)
                        ? getPositiveThresholds(chooserSkill1)[0]?.points ?? 10
                        : chooserPts1
                    }
                    onChange={(e) => setChooserPts1(Number(e.target.value))}
                    className="w-24 bg-slate-900 border border-slate-700 rounded-md px-1.5 py-1.5 text-xs font-mono text-amber-300 tabular-nums"
                  >
                    {supportsTenAndFifteen(chooserSkill1) && (
                      <option value={-1}>
                        All ({getPositiveThresholds(chooserSkill1).map((t) => t.points).join('/')})
                      </option>
                    )}
                    {getPositiveThresholds(chooserSkill1).map((th) => (
                      <option key={th.points} value={th.points}>
                        +{th.points}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-sky-300">
                  Skill 2 (+3 Deco Pool)
                </label>
                <div className="flex gap-1.5">
                  <select
                    value={chooserSkill2}
                    onChange={(e) => {
                      const nextId = e.target.value;
                      setChooserSkill2(nextId);
                      if (supportsTenAndFifteen(nextId)) {
                        setChooserPts2(-1);
                      } else {
                        const firstPt = getPositiveThresholds(nextId)[0]?.points ?? 10;
                        setChooserPts2(firstPt);
                      }
                    }}
                    className="flex-1 min-w-0 bg-slate-900 border border-slate-700 rounded-md px-2 py-1.5 text-xs text-slate-100"
                  >
                    <optgroup label={`+3 Deco Skills (${autogenRngPools.plusThree.length})`}>
                      {autogenRngPools.plusThree.map((sk) => (
                        <option key={`p3-b-${sk.skillId}`} value={sk.skillId}>
                          {sk.skillName} ({sk.decoBadge})
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label={`+4 Slotted Skills (${autogenRngPools.plusFourOnly.length})`}>
                      {autogenRngPools.plusFourOnly.map((sk) => (
                        <option key={`p4-b-${sk.skillId}`} value={sk.skillId}>
                          {sk.skillName} ({sk.decoBadge})
                        </option>
                      ))}
                    </optgroup>
                  </select>
                  <select
                    value={
                      chooserPts2 === -1 && !supportsTenAndFifteen(chooserSkill2)
                        ? getPositiveThresholds(chooserSkill2)[0]?.points ?? 10
                        : chooserPts2
                    }
                    onChange={(e) => setChooserPts2(Number(e.target.value))}
                    className="w-24 bg-slate-900 border border-slate-700 rounded-md px-1.5 py-1.5 text-xs font-mono text-sky-300 tabular-nums"
                  >
                    {supportsTenAndFifteen(chooserSkill2) && (
                      <option value={-1}>
                        All ({getPositiveThresholds(chooserSkill2).map((t) => t.points).join('/')})
                      </option>
                    )}
                    {getPositiveThresholds(chooserSkill2).map((th) => (
                      <option key={th.points} value={th.points}>
                        +{th.points}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleApplyTwoChosenSkills(false)}
                  className="px-2.5 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-md cursor-pointer whitespace-nowrap"
                >
                  Apply 2 Skills
                </button>
                <button
                  type="button"
                  onClick={() => handleApplyTwoChosenSkills(true)}
                  className="px-3 py-1.5 text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-md flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Play className="w-3.5 h-3.5" />
                  Generate
                </button>
              </div>
            </div>

            {targets.length > 0 &&
              (bridgeReference.bridgeSkills.length > 0 ||
                bridgeReference.highValueBonuses.length > 0) && (
                <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[11px] text-slate-400">
                  {bridgeReference.bridgeSkills.map((b) => (
                    <span key={b.skillId}>
                      <span className="text-emerald-300 font-medium">
                        {b.skillName} Bridge{b.isSupport ? ' (Support)' : ''}:
                      </span>{' '}
                      links {b.connectedFamilies.join(' · ')}
                    </span>
                  ))}
                  {bridgeReference.highValueBonuses.length > 0 && (
                    <span>
                      <span className="text-slate-300 font-medium">Notable Base Chunks:</span>{' '}
                      {bridgeReference.highValueBonuses
                        .slice(0, 3)
                        .map((hb) => `${hb.skillName} +${hb.maxChunk} (${hb.samplePiece})`)
                        .join(' · ')}
                    </span>
                  )}
                </div>
              )}
          </section>
        )}

        {/* Recommended Tight / Weapon Dependence Banner */}
        {!isSearching && !showLoadingPage && weaponRecommendation && (
          <section
            className={`bg-slate-900 border rounded-xl px-4 py-3 flex items-center justify-between gap-4 flex-wrap ${
              weaponRecommendation.recommendedSlots === 0
                ? 'border-emerald-500/45'
                : 'border-amber-500/45'
            }`}
          >
            <div className="text-xs space-y-0.5 min-w-0">
              <div
                className={`font-semibold ${
                  weaponRecommendation.recommendedSlots === 0
                    ? 'text-emerald-300'
                    : 'text-amber-300'
                }`}
              >
                {weaponRecommendation.recommendedSlots === 0
                  ? 'Recommended: Non-Weapon Tight (0-Slot Weapon)'
                  : 'Recommended: Weapon Dependent (3-Slot Weapon · OOO)'}
              </div>
              <div className="text-slate-300">{weaponRecommendation.reason}</div>
            </div>
            <button
              type="button"
              onClick={() => applyWeaponSlotsFromValue(weaponRecommendation.recommendedSlots)}
              className={`px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[36px] ${
                weaponRecommendation.recommendedSlots === 0
                  ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
                  : 'bg-amber-500 hover:bg-amber-400 text-slate-950'
              }`}
            >
              {weaponRecommendation.recommendedSlots === 0
                ? 'Switch to Non-Weapon (Tight · 0s)'
                : 'Switch to Weapon Dependent (3s)'}
            </button>
          </section>
        )}

        {/* Results Header with Re-gen + Extra Time */}
        <div className="flex items-center justify-between gap-3 flex-wrap px-1">
          <div className="text-sm text-slate-300 tabular-nums">
            <span className="font-semibold text-slate-50">
              {isSearching && showLoadingPage ? '…' : displayedGroups.length}
            </span>{' '}
            {displayedGroups.length === 1 ? 'relevant set' : 'relevant sets'}
            {!(isSearching && showLoadingPage) && filteredSolutions.length > 0 && (
              <span className="text-xs text-slate-400 ml-1">
                ({filteredSolutions.length} total generated
                {displayedGroups.length > visibleGroups.length
                  ? ` · showing ${visibleGroups.length}/${displayedGroups.length}`
                  : ''}
                )
              </span>
            )}
            {totalRedundantCount > 0 && !(isSearching && showLoadingPage) && (
              <span className="text-xs text-slate-400 ml-1">
                · {totalRedundantCount} redundant under Show more
              </span>
            )}
            <span className="text-slate-500 mx-2">·</span>
            <span className="text-xs font-medium text-amber-300">
              {hunterClass === 'blademaster' ? 'Blademaster' : 'Gunner'}
            </span>
            <span className="text-slate-500 mx-2">·</span>
            <span className="text-xs font-medium text-emerald-400">
              {weaponDependence === 'non-weapon'
                ? 'Non-Weapon Tight (0s)'
                : `Weapon Dependent (${weaponSlots}s)`}
            </span>
            {randomSeed > 0 ? (
              <>
                <span className="text-slate-500 mx-2">·</span>
                <span className="text-xs font-mono text-amber-300">
                  Mix #{randomSeed % 10000}
                </span>
              </>
            ) : (
              <>
                <span className="text-slate-500 mx-2">·</span>
                <span className="text-xs text-slate-400">
                  Sorted: Efficient → Highest Def
                </span>
              </>
            )}
            <span className="text-slate-500 mx-2">·</span>
            <span className="text-xs text-slate-400">
              {solutions.filter((s) => s.unusedSlots <= 1).length} with 0–1 unused slots
            </span>
            {!isSearching && lastSolveMs > 0 && (
              <>
                <span className="text-slate-500 mx-2">·</span>
                <span className="text-xs font-mono text-slate-400">
                  {wasStoppedEarly
                    ? `Stopped at ${(lastSolveMs / 1000).toFixed(2)}s (partial results)`
                    : `Finished in ${(lastSolveMs / 1000).toFixed(2)}s`}
                </span>
              </>
            )}
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() =>
                setSearchTimeBudget(
                  searchTimeBudget === 'standard'
                    ? 'extended'
                    : searchTimeBudget === 'extended'
                    ? 'deep'
                    : 'standard'
                )
              }
              className="px-2.5 py-1.5 text-xs font-medium bg-slate-900 border border-slate-800 hover:border-slate-700 text-slate-300 rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Clock className="w-3.5 h-3.5 text-slate-400" />
              {searchTimeBudget === 'deep'
                ? 'Budget: Deep Flex (5.2k+)'
                : searchTimeBudget === 'extended'
                ? 'Budget: Extra Flex (3.2k+)'
                : 'Budget: Auto Flex (1.6k+)'}
            </button>
            <button
              type="button"
              onClick={handleRegenerate}
              className="px-3 py-1.5 text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RotateCw className={`w-3.5 h-3.5 ${isSearching ? 'animate-spin' : ''}`} />
              Re-gen
            </button>
          </div>
        </div>

        {/* Total Checked Viable Sets & Efficiency Numbers */}
        {!isSearching && hasCompletedOnce && lastGenStats && (
          <section className="bg-slate-900/90 border border-slate-800 rounded-xl px-4 py-2.5 grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs tabular-nums">
            <div className="space-y-0.5">
              <div className="text-[11px] text-slate-400">Checked / Viable Total</div>
              <div className="font-mono font-semibold text-slate-100">
                {lastGenStats.totalViableSets.toLocaleString()} viable{' '}
                <span className="text-slate-400 font-normal">
                  / {lastGenStats.checkedSets.toLocaleString()} checked ({lastGenStats.viableRatePct.toFixed(0)}%)
                </span>
              </div>
            </div>
            <div className="space-y-0.5">
              <div className="text-[11px] text-slate-400">Avg Deco Efficiency</div>
              <div className="font-mono font-semibold text-amber-300">
                {lastGenStats.avgSlotEfficiency.toFixed(2)} pts/slot{' '}
                <span className="text-slate-400 font-normal">
                  ({lastGenStats.multiPointDecoPct.toFixed(0)}% multi-pt)
                </span>
              </div>
            </div>
            <div className="space-y-0.5">
              <div className="text-[11px] text-slate-400">Unused Slot Tightness</div>
              <div className="font-mono font-semibold text-emerald-400">
                {lastGenStats.exactFitSets} exact · {lastGenStats.tightFitSets} ≤1s{' '}
                <span className="text-slate-400 font-normal">
                  (avg {lastGenStats.avgUnusedSlots.toFixed(1)} left)
                </span>
              </div>
            </div>
            <div className="space-y-0.5">
              <div className="text-[11px] text-slate-400">Active Skills / Unbuilt</div>
              <div className="font-mono font-semibold text-sky-300">
                {lastGenStats.avgActiveSkills.toFixed(1)} active/set{' '}
                <span className="text-slate-400 font-normal">
                  ({lastGenStats.extraActiveSets} w/ extra · {lastGenStats.avgUnbuildablePts.toFixed(1)} unbuilt)
                </span>
              </div>
            </div>
          </section>
        )}

        {/* Post-Generation Weapon-Slot Filter Tabs (highlights which 0/1/2/3s bucket top results belong to) */}
        {!isSearching && hasCompletedOnce && solutions.length > 0 && (
          <div className="flex items-center justify-between gap-3 flex-wrap bg-slate-900/80 border border-slate-800 rounded-xl px-4 py-2.5">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-medium text-slate-300">
                Filter by Weapon Slots Used (0s → 3s):
              </span>
              {topOverallSlotBucket !== null && (
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded border border-amber-500/50 bg-amber-500/15 text-amber-300 tabular-nums">
                  Top #1 Result in {topOverallSlotBucket}-Slot
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setWeaponSlotFilter('all');
                  setVisibleResultLimit(20);
                }}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer tabular-nums ${
                  activeWeaponSlotFilter === 'all'
                    ? 'bg-amber-500 text-slate-950 font-semibold'
                    : 'bg-slate-950 border border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                All ({solutions.length})
              </button>
              {([0, 1, 2, 3] as const).map((ws) => {
                const count = slotBucketCounts[ws];
                if (count === 0) return null;
                const bestRank = slotBucketBestRank[ws];
                const isTopOverall = topOverallSlotBucket === ws;
                const isTopThreeBucket = bestRank !== null && bestRank <= 3;
                const label = ws === 0 ? '0-Slot' : `Show ${ws}-Slot`;
                return (
                  <button
                    key={ws}
                    type="button"
                    onClick={() => {
                      setWeaponSlotFilter(ws);
                      setVisibleResultLimit(20);
                    }}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg transition-colors cursor-pointer tabular-nums inline-flex items-center gap-1.5 ${
                      activeWeaponSlotFilter === ws
                        ? 'bg-emerald-500 text-slate-950 font-semibold'
                        : isTopOverall
                        ? 'bg-amber-500/15 border border-amber-400/70 text-amber-200 hover:border-amber-300'
                        : isTopThreeBucket
                        ? 'bg-slate-950 border border-emerald-500/50 text-emerald-200 hover:border-emerald-400'
                        : 'bg-slate-950 border border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    <span>
                      {label} ({count})
                    </span>
                    {bestRank !== null && (
                      <span
                        className={`text-[10px] font-mono px-1.5 py-0.2 rounded ${
                          activeWeaponSlotFilter === ws
                            ? 'bg-slate-950/20 text-slate-950 font-bold'
                            : isTopOverall
                            ? 'bg-amber-400 text-slate-950 font-bold'
                            : 'bg-slate-800 text-emerald-300'
                        }`}
                      >
                        {isTopOverall ? 'Top #1' : `#${bestRank}`}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Open-Slot Potential Filters: Bonus Skill Possible, Priority Possible, 5+ Open Slots */}
        {!isSearching && hasCompletedOnce && solutions.length > 0 && (
          <div className="flex items-center justify-between gap-3 flex-wrap bg-slate-900/80 border border-slate-800 rounded-xl px-4 py-2">
            <span className="text-xs font-medium text-slate-300">
              Open-Slot Potential ({compoundOnly ? 'Compound Armors Only' : 'Compound + Full Sets'}):
            </span>
            <div className="flex items-center gap-1.5 flex-wrap">
              {(
                [
                  { id: 'all', label: `All (${solutions.length})`, activeCls: 'bg-amber-500 text-slate-950' },
                  {
                    id: 'bonus',
                    label: `Bonus Skill Possible (${openSlotStatsById.bonusCount})`,
                    activeCls: 'bg-emerald-500 text-slate-950',
                  },
                  {
                    id: 'priority',
                    label: `Priority Possible (${openSlotStatsById.prioCount})`,
                    activeCls: 'bg-sky-500 text-slate-950',
                  },
                  {
                    id: 'five',
                    label: `5+ Open Slots (${openSlotStatsById.fiveCount})`,
                    activeCls: 'bg-amber-400 text-slate-950',
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setOpenSlotFilter(opt.id);
                    setVisibleResultLimit(20);
                  }}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer tabular-nums ${
                    openSlotFilter === opt.id
                      ? `${opt.activeCls} font-semibold`
                      : 'bg-slate-950 border border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Set Composition Filter when Compound Only is OFF (or full sets appear in results) */}
        {!isSearching &&
          hasCompletedOnce &&
          solutions.length > 0 &&
          (!compoundOnly || compoundStats.fullCount > 0) && (
            <div className="flex items-center justify-between gap-3 flex-wrap bg-slate-900/80 border border-slate-800 rounded-xl px-4 py-2">
              <span className="text-xs font-medium text-slate-300">
                Set Composition:
              </span>
              <div className="flex items-center gap-1.5 flex-wrap">
                {(
                  [
                    {
                      id: 'all',
                      label: `All (${solutions.length})`,
                      activeCls: 'bg-amber-500 text-slate-950',
                    },
                    {
                      id: 'compound',
                      label: `Compound (${compoundStats.compoundCount})`,
                      activeCls: 'bg-emerald-500 text-slate-950',
                    },
                    {
                      id: 'full',
                      label: `Full Sets (${compoundStats.fullCount})`,
                      activeCls: 'bg-sky-500 text-slate-950',
                    },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setCompoundResultFilter(opt.id);
                      setVisibleResultLimit(20);
                    }}
                    className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer tabular-nums ${
                      activeCompoundResultFilter === opt.id
                        ? `${opt.activeCls} font-semibold`
                        : 'bg-slate-950 border border-slate-800 text-slate-300 hover:border-slate-700'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

        {/* Per-Skill Point Tier Filters for All (+10/+15/+20) Mode */}
        {!isSearching && hasCompletedOnce && allPointFilterSpecs.length > 0 && (
          <div className="bg-slate-900/80 border border-violet-500/30 rounded-xl px-4 py-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-xs font-medium text-violet-300">
                Point Tier Filters (All Mode):
              </span>
              {allPointFilterSpecs.some((spec) => (allPointFilters[spec.skillId] ?? 'all') !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setAllPointFilters({});
                    setVisibleResultLimit(20);
                  }}
                  className="text-[11px] font-medium text-slate-400 hover:text-slate-100 cursor-pointer"
                >
                  Reset Tiers
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {allPointFilterSpecs.map((spec) => {
                const selected = allPointFilters[spec.skillId] ?? 'all';
                return (
                  <div key={spec.skillId} className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[11px] font-semibold text-slate-200">
                      {spec.skillName}:
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setAllPointFilters((prev) => ({ ...prev, [spec.skillId]: 'all' }));
                        setVisibleResultLimit(20);
                      }}
                      className={`px-2 py-0.5 text-[11px] font-medium rounded-md cursor-pointer tabular-nums ${
                        selected === 'all'
                          ? 'bg-violet-500 text-slate-950 font-semibold'
                          : 'bg-slate-950 border border-slate-800 text-slate-300 hover:border-slate-700'
                      }`}
                    >
                      All ({solutions.length})
                    </button>
                    {spec.tiers.map((tier) => (
                      <button
                        key={tier.pts}
                        type="button"
                        onClick={() => {
                          setAllPointFilters((prev) => ({ ...prev, [spec.skillId]: tier.pts }));
                          setVisibleResultLimit(20);
                        }}
                        className={`px-2 py-0.5 text-[11px] font-mono font-medium rounded-md cursor-pointer tabular-nums ${
                          selected === tier.pts
                            ? 'bg-amber-500 text-slate-950 font-semibold'
                            : tier.count > 0
                            ? 'bg-slate-950 border border-violet-500/40 text-violet-200 hover:border-violet-400'
                            : 'bg-slate-950 border border-slate-800 text-slate-500'
                        }`}
                      >
                        +{tier.pts} ({tier.count})
                      </button>
                    ))}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Variation Filter Tabs when 15+15+Bonus or 15A+10B / 10A+15B variations exist */}
        {!isSearching && hasCompletedOnce && variationBuckets.labels.length > 0 && (
          <div className="flex items-center justify-between gap-2 flex-wrap bg-slate-900/80 border border-violet-500/30 rounded-xl px-4 py-2">
            <span className="text-xs font-medium text-violet-300">
              Autogen Threshold &amp; Bonus Variations:
            </span>
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => {
                  setVariationFilter('all');
                  setVisibleResultLimit(20);
                }}
                className={`px-2.5 py-1 text-[11px] font-medium rounded-md cursor-pointer tabular-nums ${
                  activeVariationFilter === 'all'
                    ? 'bg-violet-500 text-slate-950 font-semibold'
                    : 'bg-slate-950 border border-slate-800 text-slate-300 hover:border-slate-700'
                }`}
              >
                All ({solutions.length})
              </button>
              {variationBuckets.primaryCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setVariationFilter('primary');
                    setVisibleResultLimit(20);
                  }}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md cursor-pointer tabular-nums ${
                    activeVariationFilter === 'primary'
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'bg-slate-950 border border-slate-800 text-slate-300 hover:border-slate-700'
                  }`}
                >
                  Primary ({variationBuckets.primaryCount})
                </button>
              )}
              {variationBuckets.labels.map((vb) => (
                <button
                  key={vb.label}
                  type="button"
                  onClick={() => {
                    setVariationFilter(vb.label);
                    setVisibleResultLimit(20);
                  }}
                  className={`px-2.5 py-1 text-[11px] font-medium rounded-md cursor-pointer tabular-nums ${
                    activeVariationFilter === vb.label
                      ? 'bg-violet-500 text-slate-950 font-semibold'
                      : 'bg-slate-950 border border-violet-500/40 text-violet-200 hover:border-violet-400'
                  }`}
                >
                  {vb.label} ({vb.count})
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Manual Start Ready State OR Loading Page OR Results */}
        {isSearching && showLoadingPage ? (
          <div className="space-y-4">
            <section className="bg-slate-900 border border-amber-500/50 rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-4 flex-wrap">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-amber-500/15 border border-amber-500/40 flex items-center justify-center shrink-0">
                    <Loader2 className="w-5 h-5 text-amber-400 animate-spin" />
                  </div>
                  <div>
                    <div className="font-display text-base font-semibold text-slate-50">
                      {solverMode === 'piece-search'
                        ? 'Searching Matching Armor Sets'
                        : 'Autogen Generating Viable Armor Combinations'}
                    </div>
                    <div className="text-xs text-slate-400 mt-0.5">
                      {weaponDependence === 'non-weapon'
                        ? 'Sampling tight non-weapon (0s) mixed sets across armor families…'
                        : `Sampling weapon-dependent (${weaponSlots}-slot) mixed sets & decoration fits…`}
                      {randomSeed > 0 ? ` (Random Seed #${randomSeed % 10000})` : ''}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
                  <span className="text-amber-400 text-sm font-semibold">{pct}%</span>
                  <span className="text-slate-400">
                    Est. finish:{' '}
                    <span className="text-slate-100">
                      {formatDurationEstimate(progressInfo?.etaMs ?? 0)}
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={handleCancelSearch}
                    className="px-2.5 py-1 text-xs font-sans bg-slate-800 hover:bg-slate-700 text-slate-200 rounded cursor-pointer"
                  >
                    Stop
                  </button>
                </div>
              </div>

              <div className="h-2 w-full bg-slate-950 rounded-full overflow-hidden border border-slate-800">
                <div
                  className="h-full bg-amber-500 transition-transform duration-150 origin-left"
                  style={{
                    transform: `scaleX(${Math.max(0.06, progressInfo?.progress ?? 0.08)})`,
                  }}
                />
              </div>

              <div className="flex items-center justify-between text-xs text-slate-400 font-mono tabular-nums flex-wrap gap-2">
                <span>
                  {progressInfo?.phase === 'optimizing'
                    ? 'Ranking active-skill efficiency & filtering cluttered partial builds'
                    : 'Exploring head/chest/arms/waist/legs family combinations'}
                </span>
                <span>
                  Evaluated {progressInfo?.evaluated ?? 0}
                  {progressInfo && progressInfo.estimatedTotal > 0
                    ? ` / ${progressInfo.estimatedTotal}`
                    : ''}{' '}
                  sets · {progressInfo?.foundCount ?? 0} viable found
                </span>
              </div>
            </section>

            {[0, 1, 2].map((skeletonIdx) => (
              <div
                key={skeletonIdx}
                className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4 animate-pulse"
              >
                <div className="flex items-center justify-between gap-4">
                  <div className="space-y-2 w-2/3">
                    <div className="h-4 bg-slate-800 rounded w-3/4" />
                    <div className="h-3 bg-slate-800 rounded w-1/2" />
                  </div>
                  <div className="h-8 bg-slate-800 rounded w-28" />
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                  <div className="space-y-2">
                    <div className="h-6 bg-slate-950 rounded" />
                    <div className="h-6 bg-slate-950 rounded" />
                    <div className="h-6 bg-slate-950 rounded" />
                  </div>
                  <div className="space-y-2">
                    <div className="h-6 bg-slate-950 rounded" />
                    <div className="h-6 bg-slate-950 rounded" />
                    <div className="h-6 bg-slate-950 rounded" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : !hasCompletedOnce ? (
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-10 text-center space-y-3">
            {solverMode === 'piece-search' ? (
              <>
                <Search className="w-6 h-6 text-amber-400 mx-auto" />
                <div className="text-sm font-semibold text-slate-100">
                  Ready for Manual Search
                </div>
                <p className="text-xs text-slate-400 max-w-lg mx-auto">
                  Search bars start at Any. Choose any OG armor families, Head Piercing, or Incomplete Set (or leave at Any) and set your target skills, then click Search Sets.
                </p>
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => runComposerCompound()}
                    className="px-4 py-2 text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Search className="w-3.5 h-3.5" />
                    Search Sets
                  </button>
                </div>
              </>
            ) : (
              <>
                <Dices className="w-6 h-6 text-amber-400 mx-auto" />
                <div className="text-sm font-semibold text-slate-100">
                  Ready for Manual Autogen
                </div>
                <p className="text-xs text-slate-400 max-w-lg mx-auto">
                  Use the Skill RNG Chooser above (60% +4-Only/+3 split · 40% +3/+3 pair) to pick a 2-skill basis or adjust your targets, then start generation manually.
                </p>
                <div className="flex items-center justify-center gap-2 pt-1 flex-wrap">
                  <button
                    type="button"
                    onClick={() => handleRollAutogenRng(false)}
                    className="px-3.5 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Dices className="w-3.5 h-3.5 text-amber-400" />
                    Roll 2 RNG Skills
                  </button>
                  <button
                    type="button"
                    onClick={() => startManualSearch({ randomSeed: 0 })}
                    className="px-4 py-2 text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Generate Sets
                  </button>
                </div>
              </>
            )}
          </div>
        ) : targets.length === 0 ? (
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-10 text-center space-y-2">
            <Search className="w-6 h-6 text-slate-500 mx-auto" />
            <div className="text-sm font-medium text-slate-200">
              Select at least one target skill or compound preset
            </div>
            <p className="text-xs text-slate-400 max-w-md mx-auto">
              Add skills from the Autogen sidebar or load a build from the Compound Table tab to generate optimized top-to-bottom armor combinations.
            </p>
          </div>
        ) : !isSearching && solutions.length === 0 ? (
          <div className="bg-slate-900 border border-slate-800 rounded-xl p-10 text-center space-y-3">
            <div className="text-sm font-semibold text-amber-400">
              No armor + decoration combination satisfies all constraints
            </div>
            <p className="text-xs text-slate-400 max-w-lg mx-auto">
              Try switching to Weapon Dependent (3s), enabling High/Low Rank pieces (e.g. Torso Inc or Chakra 3-slot fillers), or unlocking a piece.
            </p>
            <div className="flex items-center justify-center gap-2 pt-1 flex-wrap">
              {compoundOnly && (
                <button
                  type="button"
                  onClick={() => {
                    setCompoundOnly(false);
                    startManualSearch({ compoundOnly: false });
                  }}
                  className="px-3.5 py-2 text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-lg cursor-pointer"
                >
                  Include Full Sets &amp; Re-Search
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setRankPool('all');
                  setRarityFocus9(false);
                  setMaxUnusedSlots(99);
                }}
                className="px-3.5 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-lg cursor-pointer"
              >
                Expand to All Ranks &amp; Slots
              </button>
            </div>
          </div>
        ) : (
          <div className={`space-y-5 transition-opacity duration-150 ${isSearching ? 'opacity-65' : 'opacity-100'}`}>
            {visibleGroups.map((group, idx) => {
              const sol = group.primary;
              const isExpanded = expandedWhatIfId === sol.id;
              const isRedundantOpen = Boolean(expandedRedundantIds[sol.id]);
              const placementsByContainer = (container: ContainerName) =>
                sol.placements.filter((p) => p.container === container);

              return (
                <article
                  key={sol.id}
                  className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden"
                >
                  {/* Card Header */}
                  <div className="px-4 sm:px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-4 flex-wrap">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <span className="font-mono text-xs font-semibold text-amber-400 tabular-nums">
                          #{idx + 1}
                        </span>
                        {(() => {
                          const wsUsed = getSolutionWeaponSlotsUsed(sol);
                          return (
                            <span
                              className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded border tabular-nums ${
                                wsUsed === 0
                                  ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                                  : wsUsed === 1
                                  ? 'border-sky-500/50 bg-sky-500/15 text-sky-300'
                                  : wsUsed === 2
                                  ? 'border-amber-500/50 bg-amber-500/15 text-amber-300'
                                  : 'border-purple-500/50 bg-purple-500/15 text-purple-300'
                              }`}
                            >
                              {wsUsed}-Slot
                            </span>
                          );
                        })()}
                        <h3 className="font-display text-sm font-semibold text-slate-50">
                          {sol.activatedSkills.map((s) => s.activeLabel).join(' · ')}
                        </h3>
                        {sol.variationLabel && (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded border border-violet-500/50 bg-violet-500/15 text-violet-200">
                            {sol.variationLabel}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-xs text-slate-400 tabular-nums flex-wrap">
                        <span
                          className={
                            placementsByContainer('weapon').length === 0
                              ? 'text-emerald-400 font-medium'
                              : 'text-amber-300 font-medium'
                          }
                        >
                          {sol.weaponSlots === 0
                            ? 'Non-Weapon Tight (0s)'
                            : placementsByContainer('weapon').length === 0
                            ? `Non-Weapon Viable (0/${sol.weaponSlots}s used)`
                            : `Weapon Dependent (${placementsByContainer('weapon').reduce(
                                (s, d) => s + d.decoration.slotsRequired,
                                0
                              )}/${sol.weaponSlots}s used)`}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1">
                          <Shield className="w-3.5 h-3.5 text-slate-500" />
                          Def {sol.totalDefense}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          Slots {sol.usedSlots}/{sol.totalSlots} used
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono text-amber-300">
                          {(sol.usedSlots > 0
                            ? sol.placements.reduce((sum, p) => sum + p.effectivePoints, 0) /
                              sol.usedSlots
                            : 2.0
                          ).toFixed(2)}{' '}
                          pts/slot
                        </span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            sol.unusedSlots === 0
                              ? 'text-emerald-400 font-medium'
                              : sol.unusedSlots === 1
                              ? 'text-amber-300 font-medium'
                              : 'text-slate-400'
                          }
                        >
                          {sol.unusedSlots === 0
                            ? '0 slots untouched (Exact Fit)'
                            : `${sol.unusedSlots} ${
                                sol.unusedSlots === 1 ? 'slot' : 'slots'
                              } untouched`}
                        </span>
                        {sol.torsoIncMultiplier > 1 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-sky-400 font-medium">
                              Chest {sol.torsoIncMultiplier}x (Torso Inc)
                            </span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span
                          className={
                            countFivePointDecos(sol) === 0
                              ? 'text-emerald-400 font-medium'
                              : 'text-slate-400'
                          }
                        >
                          {countFivePointDecos(sol)}x +5 decos
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedWhatIfId(isExpanded ? null : sol.id)
                        }
                        className="px-3 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer min-h-[36px]"
                      >
                        {isExpanded ? 'Hide Slot Math' : 'Slot & Weapon Math'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenInWorkbench(sol)}
                        className="px-3 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-amber-300 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer min-h-[36px]"
                      >
                        <Wrench className="w-3.5 h-3.5" />
                        Workbench
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onSaveBuild(
                            sol,
                            sol.activatedSkills
                              .map((s) => s.activeLabel || s.skillName)
                              .join(' + ')
                          )
                        }
                        className="px-3 py-2 text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg transition-colors whitespace-nowrap cursor-pointer min-h-[36px]"
                      >
                        Save
                      </button>
                    </div>
                  </div>

                  {/* Body Grid: Top-to-Bottom Pieces + Skill Points */}
                  <div className="grid grid-cols-1 xl:grid-cols-[1.35fr_1fr] divide-y xl:divide-y-0 xl:divide-x divide-slate-800">
                    {/* Pieces Table */}
                    <div className="p-4 overflow-x-auto">
                      <table className="w-full text-left border-collapse min-w-[460px]">
                        <thead>
                          <tr className="text-[11px] text-slate-400 border-b border-slate-800">
                            <th className="pb-2 font-medium w-16">Part</th>
                            <th className="pb-2 font-medium">Armor Piece</th>
                            <th className="pb-2 font-medium w-20">Slots</th>
                            <th className="pb-2 font-medium">Slotted Decorations</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/60 text-xs">
                          {SLOT_ORDER.map(({ key, label }) => {
                            const piece = sol.pieces[key];
                            const decos = placementsByContainer(key);
                            const usedInPiece = decos.reduce(
                              (s, d) => s + d.decoration.slotsRequired,
                              0
                            );
                            const isLocked = lockedPieces[key] === piece.id;
                            return (
                              <tr key={key} className="hover:bg-slate-800/30">
                                <td className="py-2 text-slate-400 font-medium">
                                  {label}
                                </td>
                                <td className="py-2 pr-3">
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        lockPieceFromSolution(key, piece.id)
                                      }
                                      title={
                                        isLocked
                                          ? 'Unlock this piece'
                                          : 'Lock this piece for future searches'
                                      }
                                      className={`cursor-pointer p-1 ${
                                        isLocked
                                          ? 'text-amber-400'
                                          : 'text-slate-600 hover:text-slate-300'
                                      }`}
                                    >
                                      {isLocked ? (
                                        <Lock className="w-3.5 h-3.5" />
                                      ) : (
                                        <Unlock className="w-3.5 h-3.5" />
                                      )}
                                    </button>
                                    <div>
                                      <div className="font-medium text-slate-100 flex items-center gap-1.5 flex-wrap">
                                        <span>{piece.name}</span>
                                        {(() => {
                                          const role = getArmorPieceClassRole(piece, armorCatalog);
                                          const isBgHead =
                                            piece.slot === 'head' && piece.hunterClass === 'both';
                                          const badgeLabel =
                                            role === 'blademaster'
                                              ? isBgHead
                                                ? 'B·BG'
                                                : 'B'
                                              : role === 'gunner'
                                              ? isBgHead
                                                ? 'G·BG'
                                                : 'G'
                                              : 'BG';
                                          const badgeTitle =
                                            role === 'blademaster'
                                              ? isBgHead
                                                ? 'Blademaster armor headpiece (BG equippable)'
                                                : 'Blademaster armor'
                                              : role === 'gunner'
                                              ? isBgHead
                                                ? 'Gunner armor headpiece (BG equippable)'
                                                : 'Gunner armor'
                                              : 'Shared BG / Level-2 armor';
                                          return (
                                            <span
                                              title={badgeTitle}
                                              className={`font-mono text-[10px] px-1 py-0.2 rounded border ${
                                                role === 'blademaster'
                                                  ? 'border-amber-500/50 text-amber-300 bg-amber-500/10'
                                                  : role === 'gunner'
                                                  ? 'border-sky-500/50 text-sky-300 bg-sky-500/10'
                                                  : 'border-slate-700 text-slate-400 bg-slate-900'
                                              }`}
                                            >
                                              {badgeLabel}
                                            </span>
                                          );
                                        })()}
                                      </div>
                                      <div className="text-[11px] text-slate-400 tabular-nums">
                                        {piece.rank === 'g'
                                          ? 'G-Rank'
                                          : piece.rank === 'high'
                                          ? 'High Rank'
                                          : 'Low Rank'}{' '}
                                        · R{piece.rarity} · Def {piece.defense}
                                      </div>
                                      {piece.torsoInc ? (
                                        <div className="text-[11px] font-medium text-sky-400 mt-0.5">
                                          Torso Inc (Chest 2x)
                                        </div>
                                      ) : (
                                        (() => {
                                          const pieceSkills = Object.entries(piece.skills)
                                            .filter(([, pts]) => pts !== 0)
                                            .sort((a, b) => {
                                              if (a[1] > 0 && b[1] <= 0) return -1;
                                              if (a[1] <= 0 && b[1] > 0) return 1;
                                              return Math.abs(b[1]) - Math.abs(a[1]);
                                            });
                                          if (pieceSkills.length === 0) return null;
                                          return (
                                            <div className="flex flex-wrap gap-x-2 gap-y-0.5 text-[11px] tabular-nums mt-0.5">
                                              {pieceSkills.map(([sk, pts]) => (
                                                <span
                                                  key={sk}
                                                  className={
                                                    pts > 0
                                                      ? 'text-emerald-300/90'
                                                      : 'text-rose-400/80'
                                                  }
                                                >
                                                  {SKILL_MAP[sk]?.name || sk}{' '}
                                                  <span className="font-mono">
                                                    {pts > 0 ? `+${pts}` : pts}
                                                  </span>
                                                </span>
                                              ))}
                                            </div>
                                          );
                                        })()
                                      )}
                                    </div>
                                  </div>
                                </td>
                                <td className="py-2">
                                  <SlotPips total={piece.slots} used={usedInPiece} />
                                </td>
                                <td className="py-2 text-slate-300">
                                  {decos.length === 0 ? (
                                    <span className="text-slate-600">
                                      {piece.slots > 0 ? 'Open' : '—'}
                                    </span>
                                  ) : (
                                    <div className="flex flex-wrap gap-x-2 gap-y-0.5">
                                      {decos.map((d, i) => (
                                        <span key={`${d.decoration.id}-${i}`} className="tabular-nums">
                                          {d.decoration.name}{' '}
                                          <span className="text-amber-400 font-mono text-[11px]">
                                            ({d.decoration.slotsRequired}s, +{d.effectivePoints})
                                          </span>
                                        </span>
                                      ))}
                                    </div>
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                          {/* Weapon Row */}
                          <tr className="hover:bg-slate-800/30">
                            <td className="py-2 text-slate-400 font-medium">Weapon</td>
                            <td className="py-2 pr-3 text-slate-300">
                              {sol.weaponSlots}-Slot Weapon
                            </td>
                            <td className="py-2">
                              <SlotPips
                                total={sol.weaponSlots}
                                used={placementsByContainer('weapon').reduce(
                                  (s, d) => s + d.decoration.slotsRequired,
                                  0
                                )}
                              />
                            </td>
                            <td className="py-2 text-slate-300">
                              {placementsByContainer('weapon').length === 0 ? (
                                <span className="text-slate-600">
                                  {sol.weaponSlots > 0 ? 'Open' : '—'}
                                </span>
                              ) : (
                                <div className="flex flex-wrap gap-x-2 gap-y-0.5">
                                  {placementsByContainer('weapon').map((d, i) => (
                                    <span key={`${d.decoration.id}-${i}`} className="tabular-nums">
                                      {d.decoration.name}{' '}
                                      <span className="text-amber-400 font-mono text-[11px]">
                                        ({d.decoration.slotsRequired}s, +{d.effectivePoints})
                                      </span>
                                    </span>
                                  ))}
                                </div>
                              )}
                            </td>
                          </tr>
                        </tbody>
                      </table>

                      {/* Useful Equipment Points (ignores useless unactivated partial points) */}
                      {(() => {
                        const activeOrNegIds = new Set([
                          ...sol.activatedSkills.map((a) => a.skillId),
                          ...sol.negativeSkills.map((n) => n.skillId),
                        ]);
                        const equipEntries = Object.entries(sol.basePoints)
                          .filter(([id, pts]) => pts !== 0 && activeOrNegIds.has(id))
                          .sort((a, b) => {
                            if (a[1] > 0 && b[1] <= 0) return -1;
                            if (a[1] <= 0 && b[1] > 0) return 1;
                            return Math.abs(b[1]) - Math.abs(a[1]);
                          });
                        const usefulEquipSum = equipEntries.reduce(
                          (sum, [, pts]) => (pts > 0 ? sum + pts : sum),
                          0
                        );
                        if (equipEntries.length === 0) return null;
                        return (
                          <div className="mt-3 pt-2.5 border-t border-slate-800/80 space-y-1">
                            <div className="flex items-center justify-between text-[11px] text-slate-400">
                              <span className="font-medium text-slate-300">
                                Useful Equipment Points
                                {sol.torsoIncMultiplier > 1
                                  ? ` (incl. Chest ${sol.torsoIncMultiplier}x)`
                                  : ''}
                              </span>
                              <span className="font-mono text-amber-300 tabular-nums">
                                +{usefulEquipSum} useful pts
                              </span>
                            </div>
                            <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] tabular-nums">
                              {equipEntries.map(([id, pts]) => (
                                <span
                                  key={id}
                                  className={
                                    pts >= 10
                                      ? 'text-emerald-300 font-medium'
                                      : pts > 0
                                      ? 'text-slate-300'
                                      : 'text-rose-400/80'
                                  }
                                >
                                  {SKILL_MAP[id]?.name || id}{' '}
                                  <span className="font-mono">{pts > 0 ? `+${pts}` : pts}</span>
                                </span>
                              ))}
                            </div>
                          </div>
                        );
                      })()}
                    </div>

                    {/* Skill Ledger */}
                    <div className="p-4 space-y-3">
                      <div className="text-[11px] font-medium text-slate-400 border-b border-slate-800 pb-2 flex justify-between">
                        <span>Activated Skill Ledger</span>
                        <span>Base + Deco = Total</span>
                      </div>
                      <div className="space-y-2">
                        {sol.activatedSkills.map((sk) => {
                          const base = sol.basePoints[sk.skillId] || 0;
                          const decoPts = sk.points - base;
                          const isBonus = sk.targetPoints === null;
                          return (
                            <div
                              key={sk.skillId}
                              className="flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  {isBonus && (
                                    <Sparkles className="w-3 h-3 text-emerald-400 shrink-0" />
                                  )}
                                  <span
                                    className={`font-medium truncate ${
                                      isBonus ? 'text-emerald-300' : 'text-slate-100'
                                    }`}
                                  >
                                    {sk.activeLabel}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-400">
                                  {sk.skillName}
                                  {isBonus ? ' · Bonus skill from leftover slots' : ''}
                                  {sk.overshoot > 0
                                    ? ` · +${sk.overshoot} overshoot`
                                    : ''}
                                </div>
                              </div>
                              <div className="font-mono text-xs tabular-nums shrink-0 text-right">
                                <span className="text-slate-400">{base}</span>
                                <span className="text-slate-500">
                                  {decoPts >= 0 ? `+${decoPts}` : decoPts}
                                </span>
                                <span className="text-slate-500">=</span>
                                <span className="text-emerald-400 font-semibold">
                                  {sk.points}
                                </span>
                              </div>
                            </div>
                          );
                        })}

                        {sol.negativeSkills.map((neg) => {
                          const fix = getNegativeSkillFixInfo(neg.skillId, neg.points);
                          return (
                            <div
                              key={neg.skillId}
                              className="flex items-center justify-between gap-2 text-xs pt-1 border-t border-slate-800/60"
                            >
                              <div>
                                <div className="font-medium text-rose-400">
                                  {neg.activeLabel}
                                </div>
                                <div className="text-[11px] text-slate-400 tabular-nums">
                                  {neg.skillName} ·{' '}
                                  {fix.stepSafeTarget !== null ? (
                                    <span className="text-amber-300">
                                      Negate → {fix.stepSafeTarget} (+{fix.pointsToStep} pt
                                      {fix.pointsToStep === 1 ? '' : 's'})
                                      {fix.fullSafeTarget !== null &&
                                        fix.fullSafeTarget !== fix.stepSafeTarget && (
                                          <span className="text-slate-500">
                                            {' '}
                                            · Full {fix.fullSafeTarget} (+{fix.pointsToFull})
                                          </span>
                                        )}
                                    </span>
                                  ) : (
                                    'negative threshold triggered'
                                  )}
                                </div>
                              </div>
                              <span className="font-mono text-rose-400 font-semibold tabular-nums">
                                {neg.points}
                              </span>
                            </div>
                          );
                        })}
                      </div>

                      {/* Unbuilt / Partial Skill Points */}
                      {(() => {
                        const activeIds = new Set([
                          ...sol.activatedSkills.map((a) => a.skillId),
                          ...sol.negativeSkills.map((n) => n.skillId),
                        ]);
                        const partial = Object.entries(sol.finalPoints)
                          .filter(([id, pts]) => !activeIds.has(id) && pts !== 0 && pts > -10 && pts < 10)
                          .sort((a, b) => {
                            if (a[1] > 0 && b[1] <= 0) return -1;
                            if (a[1] <= 0 && b[1] > 0) return 1;
                            return Math.abs(b[1]) - Math.abs(a[1]);
                          });
                        if (partial.length === 0) return null;
                        return (
                          <div className="pt-2 border-t border-slate-800/70 space-y-1">
                            <div className="text-[11px] font-medium text-slate-400">
                              Unbuilt Minor / Support Points
                            </div>
                            <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] tabular-nums">
                              {partial.slice(0, 8).map(([id, pts]) => {
                                const isSafeNeg = pts < 0 && pts >= -9;
                                return (
                                  <span
                                    key={id}
                                    className={pts > 0 ? 'text-slate-300' : 'text-slate-500'}
                                    title={
                                      isSafeNeg
                                        ? 'Safely above -10 negative threshold (low priority to build positive)'
                                        : undefined
                                    }
                                  >
                                    {SKILL_MAP[id]?.name || id}{' '}
                                    <span className="font-mono">
                                      {pts > 0 ? `+${pts}` : pts}
                                    </span>
                                    {pts === -9 && (
                                      <span className="ml-0.5 text-[10px] text-emerald-500/80">
                                        safe
                                      </span>
                                    )}
                                  </span>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })()}

                      {/* Elemental Resistances Summary */}
                      <div className="pt-2 border-t border-slate-800 flex items-center justify-between text-[11px] text-slate-400 font-mono tabular-nums">
                        <span>Res:</span>
                        <span>Fire {sol.resistances.fire}</span>
                        <span>Wat {sol.resistances.water}</span>
                        <span>Thn {sol.resistances.thunder}</span>
                        <span>Ice {sol.resistances.ice}</span>
                        <span>Drg {sol.resistances.dragon}</span>
                      </div>
                    </div>
                  </div>

                  {/* Inline Open Slots Board */}
                  {sol.unusedSlots > 0 && (
                    <SolutionSlotBoard
                      solution={sol}
                      hunterClass={hunterClass}
                      gunnerWeaponMode={effectiveGunnerMode}
                      excludedSkillIds={excludedSkillIds}
                    />
                  )}

                  {/* Similar & More Efficient Build Variants below armor (on demand) */}
                  <SimilarBuildsPanel
                    armorCatalog={armorCatalog}
                    solution={sol}
                    autoCompute={false}
                    hunterClass={hunterClass}
                    gunnerWeaponMode={effectiveGunnerMode}
                    excludedSkillIds={excludedSkillIds}
                    allowedRanks={allowedRanks}
                    minRarity={minRarity}
                    maxRarity={maxRarity}
                    targets={targets}
                    allowPointOvershoot={allowOvershoot}
                    onApplyVariant={(variant) => {
                      setLockedPieces({
                        head: variant.solution.pieces.head.id,
                        chest: variant.solution.pieces.chest.id,
                        arms: variant.solution.pieces.arms.id,
                        waist: variant.solution.pieces.waist.id,
                        legs: variant.solution.pieces.legs.id,
                      });
                      applyWeaponSlotsFromValue(variant.solution.weaponSlots);
                      const variantTargets = variant.solution.activatedSkills
                        .filter((sk) => sk.targetPoints !== null)
                        .map((sk) => ({
                          skillId: sk.skillId,
                          points: sk.targetPoints as number,
                        }));
                      if (variantTargets.length > 0) {
                        setTargets(variantTargets);
                      }
                      // Immediately promote/insert the loaded variant at the top of visible results
                      setWeaponSlotFilter('all');
                      setOpenSlotFilter('all');
                      setVariationFilter('all');
                      setSolutions((prev) => {
                        const rest = prev.filter((item) => item.id !== variant.solution.id);
                        return [variant.solution, ...rest];
                      });
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    onOpenInWorkbench={onOpenInWorkbench}
                  />

                  {/* Collapsed Redundant Armor Mixes behind Show more */}
                  {group.redundant.length > 0 && (
                    <div className="border-t border-slate-800 bg-slate-950/60">
                      <div className="px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3">
                        <span className="text-[11px] text-slate-400">
                          {group.redundant.length} redundant armor{' '}
                          {group.redundant.length === 1 ? 'mix' : 'mixes'}{' '}
                          {group.redundant.some((r) => r.torsoIncMultiplier > 1)
                            ? '(same / equivalent Torso Inc swaps)'
                            : '(4/5 identical pieces)'}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedRedundantIds((prev) => ({
                              ...prev,
                              [sol.id]: !prev[sol.id],
                            }))
                          }
                          className="px-2.5 py-1 text-[11px] font-medium bg-slate-800 hover:bg-slate-700 text-amber-300 rounded cursor-pointer whitespace-nowrap"
                        >
                          {isRedundantOpen
                            ? 'Show less'
                            : `Show more (+${group.redundant.length})`}
                        </button>
                      </div>
                      {isRedundantOpen && (
                        <div className="px-4 sm:px-5 pb-3 space-y-2">
                          {group.redundant.map((alt) => {
                            const diffs = SLOT_ORDER.filter(
                              (s) => alt.pieces[s.key].id !== sol.pieces[s.key].id
                            ).map((s) => `${s.label}: ${alt.pieces[s.key].name}`);
                            const altWeaponUsed = alt.placements
                              .filter((p) => p.container === 'weapon')
                              .reduce((sum, p) => sum + p.decoration.slotsRequired, 0);
                            return (
                              <div
                                key={alt.id}
                                className="rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2 flex flex-col md:flex-row md:items-center justify-between gap-2 text-xs"
                              >
                                <div className="space-y-0.5 min-w-0">
                                  <div className="font-medium text-slate-200 truncate">
                                    {diffs.length > 0
                                      ? `Swaps ${diffs.join(' · ')}`
                                      : 'Alternative decoration layout'}
                                  </div>
                                  <div className="text-[11px] text-slate-400 tabular-nums">
                                    Def {alt.totalDefense} · Slots {alt.usedSlots}/{alt.totalSlots} used · {alt.unusedSlots} open · {altWeaponUsed === 0 ? 'Non-Weapon' : `${altWeaponUsed}s Weapon`}
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => onOpenInWorkbench(alt)}
                                    className="px-2.5 py-1 text-[11px] font-medium bg-slate-800 hover:bg-slate-700 text-amber-300 rounded cursor-pointer whitespace-nowrap"
                                  >
                                    Workbench
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      onSaveBuild(
                                        alt,
                                        alt.activatedSkills
                                          .map((s) => s.activeLabel || s.skillName)
                                          .join(' + ')
                                      )
                                    }
                                    className="px-2.5 py-1 text-[11px] font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded cursor-pointer whitespace-nowrap"
                                  >
                                    Save
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Expandable Remaining Slot & Weapon What-If Analysis */}
                  {isExpanded && (
                    <WhatIfRemainingPanel
                      solution={sol}
                      hunterClass={hunterClass}
                      gunnerWeaponMode={effectiveGunnerMode}
                      excludedSkillIds={excludedSkillIds}
                    />
                  )}
                </article>
              );
            })}

            {(displayedGroups.length > visibleGroups.length || visibleResultLimit > 20) && (
              <div className="bg-slate-900 border border-slate-800 rounded-xl px-4 py-3.5 flex items-center justify-between gap-4 flex-wrap">
                <span className="text-xs text-slate-300 tabular-nums">
                  Showing{' '}
                  <span className="font-semibold text-slate-50">{visibleGroups.length}</span> of{' '}
                  <span className="font-semibold text-slate-50">{displayedGroups.length}</span>{' '}
                  relevant sets ({filteredSolutions.length} total generated)
                </span>
                <div className="flex items-center gap-2 flex-wrap">
                  {displayedGroups.length > visibleGroups.length && (
                    <>
                      <button
                        type="button"
                        onClick={() => setVisibleResultLimit((v) => v + 25)}
                        className="px-3.5 py-2 text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Show +25 More
                      </button>
                      <button
                        type="button"
                        onClick={() => setVisibleResultLimit(displayedGroups.length)}
                        className="px-3.5 py-2 text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Show All ({displayedGroups.length})
                      </button>
                    </>
                  )}
                  {visibleResultLimit > 20 && (
                    <button
                      type="button"
                      onClick={() => setVisibleResultLimit(20)}
                      className="px-3 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Top 20
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}

function SolutionSlotBoard({
  solution,
  hunterClass,
  gunnerWeaponMode = 'all',
  excludedSkillIds,
}: {
  solution: ArmorSetSolution;
  hunterClass: 'blademaster' | 'gunner';
  gunnerWeaponMode?: GunnerWeaponMode;
  excludedSkillIds?: readonly string[];
}) {
  const extraFits = useMemo(
    () =>
      analyzeRemainingSlots(
        solution.remainingContainers,
        solution.finalPoints,
        solution.torsoIncMultiplier,
        hunterClass,
        gunnerWeaponMode,
        excludedSkillIds
      ),
    [solution, hunterClass, gunnerWeaponMode, excludedSkillIds]
  );
  const priorityFits = extraFits.filter((o) => o.categoryGroup === 'priority');
  const supportFits = extraFits.filter((o) => o.categoryGroup === 'support');

  return (
    <div className="px-4 sm:px-5 py-3 bg-slate-950/60 border-t border-slate-800 space-y-1.5 text-xs">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-slate-300">
        <span className="font-semibold text-amber-300 tabular-nums">
          {solution.unusedSlots} Open {solution.unusedSlots === 1 ? 'Slot' : 'Slots'}:
        </span>
        <span>
          {priorityFits.length > 0
            ? `Priority Possible (${priorityFits
                .slice(0, 4)
                .map((o) => `${o.thresholdLabel} [${o.slotsUsed}s]`)
                .join(', ')})`
            : 'No Priority threshold fits'}
          {' · '}
          {supportFits.length > 0
            ? `Bonus Skill Possible (${supportFits
                .slice(0, 4)
                .map((o) => `${o.thresholdLabel} [${o.slotsUsed}s]`)
                .join(', ')})`
            : 'No +2 Support bonus fits'}
        </span>
      </div>
    </div>
  );
}

function WhatIfRemainingPanel({
  solution,
  hunterClass,
  gunnerWeaponMode = 'all',
  excludedSkillIds,
}: {
  solution: ArmorSetSolution;
  hunterClass: 'blademaster' | 'gunner';
  gunnerWeaponMode?: GunnerWeaponMode;
  excludedSkillIds?: readonly string[];
}) {
  const [simWeaponSlots, setSimWeaponSlots] = useState<0 | 1 | 2 | 3>(
    solution.weaponSlots
  );
  const [groupFilter, setGroupFilter] = useState<'all' | 'priority' | 'support'>('all');

  const armorUsedWeapon = solution.placements
    .filter((p) => p.container === 'weapon')
    .reduce((s, p) => s + p.decoration.slotsRequired, 0);

  const simulatedContainers = {
    ...solution.remainingContainers,
    weapon: Math.max(0, solution.remainingContainers.weapon - solution.weaponSlots + simWeaponSlots),
  };

  const allOptions = analyzeRemainingSlots(
    simulatedContainers,
    solution.finalPoints,
    solution.torsoIncMultiplier,
    hunterClass,
    gunnerWeaponMode,
    excludedSkillIds
  );
  const options = allOptions
    .filter((o) => (groupFilter === 'all' ? true : o.categoryGroup === groupFilter))
    .slice(0, 12);

  return (
    <div className="bg-slate-950/90 border-t border-slate-800 p-4 sm:p-5 space-y-3">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <div className="text-xs font-semibold text-slate-100">
            Remaining Slot Geometry &amp; Weapon What-If Advisor
          </div>
          <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
            Open containers: Head({simulatedContainers.head}) · Chest({simulatedContainers.chest}) · Arms({simulatedContainers.arms}) · Waist({simulatedContainers.waist}) · Legs({simulatedContainers.legs}) · Weapon({simulatedContainers.weapon})
            {armorUsedWeapon > 0 ? ` (${armorUsedWeapon} weapon slots used by base targets)` : ''}
          </div>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex gap-1 p-0.5 bg-slate-900 border border-slate-800 rounded-md">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'priority', label: 'Priority' },
                { id: 'support', label: 'Support (+2)' },
              ] as const
            ).map((gf) => (
              <button
                key={gf.id}
                type="button"
                onClick={() => setGroupFilter(gf.id)}
                className={`px-2 py-1 text-[11px] rounded cursor-pointer ${
                  groupFilter === gf.id
                    ? 'bg-slate-800 text-amber-400 font-semibold'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {gf.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <span className="text-[11px] text-slate-400">Test Weapon Slots:</span>
            <div className="flex gap-1 p-0.5 bg-slate-900 border border-slate-800 rounded-md">
              {([0, 1, 2, 3] as const).map((ws) => (
                <button
                  key={ws}
                  type="button"
                  onClick={() => setSimWeaponSlots(ws)}
                  className={`px-2 py-1 text-[11px] font-mono rounded cursor-pointer ${
                    simWeaponSlots === ws
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {ws}s
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {options.length === 0 ? (
        <div className="text-xs text-slate-400">
          No additional 10- or 15-point skill thresholds can be reached with these remaining slots. Increase weapon slots above to test extra activations.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
          {options.map((opt) => (
            <div
              key={`${opt.skillId}-${opt.thresholdPoints}`}
              className="bg-slate-900 border border-slate-800 rounded-lg p-3 space-y-1"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-100 truncate">
                  {opt.thresholdLabel}
                </span>
                <span
                  className={`text-[11px] font-mono tabular-nums ${
                    opt.slotsRemainingAfter <= 1
                      ? 'text-emerald-400'
                      : 'text-slate-400'
                  }`}
                >
                  {opt.slotsRemainingAfter} left
                </span>
              </div>
              <div className="text-[11px] text-slate-400">
                {opt.tierLabel} · Needs +{opt.pointsNeeded} (at {opt.currentPoints}/{opt.thresholdPoints})
                {opt.overshoot > 0 ? ` · +${opt.overshoot} over` : ''}
              </div>
              <div className="text-[11px] font-mono text-amber-300 truncate">
                {opt.decoPattern}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

interface SimilarBuildsPanelProps {
  armorCatalog: ArmorPiece[];
  solution: ArmorSetSolution;
  autoCompute: boolean;
  hunterClass: 'blademaster' | 'gunner';
  gunnerWeaponMode?: GunnerWeaponMode;
  excludedSkillIds?: readonly string[];
  allowedRanks: ArmorRank[];
  minRarity: number;
  maxRarity: number;
  targets: { skillId: string; points: number }[];
  allowPointOvershoot: boolean;
  onApplyVariant: (variant: SimilarBuildVariant) => void;
  onOpenInWorkbench: (solution: ArmorSetSolution) => void;
}

function SimilarBuildsPanel({
  armorCatalog,
  solution,
  autoCompute,
  hunterClass,
  gunnerWeaponMode = 'all',
  excludedSkillIds,
  allowedRanks,
  minRarity,
  maxRarity,
  targets,
  allowPointOvershoot,
  onApplyVariant,
  onOpenInWorkbench,
}: SimilarBuildsPanelProps) {
  const [requested, setRequested] = useState(false);
  const [loadedVariantId, setLoadedVariantId] = useState<string | null>(null);
  const shouldRun = autoCompute || requested;

  const variants = useMemo(() => {
    if (!shouldRun) return [];
    return generateSimilarBuildVariants(armorCatalog, solution, {
      hunterClass,
      gunnerWeaponMode,
      excludedSkillIds,
      allowedRanks,
      minRarity,
      maxRarity,
      targets,
      allowPointOvershoot,
    });
  }, [
    shouldRun,
    armorCatalog,
    solution,
    hunterClass,
    gunnerWeaponMode,
    excludedSkillIds,
    allowedRanks,
    minRarity,
    maxRarity,
    targets,
    allowPointOvershoot,
  ]);

  if (!shouldRun) {
    return (
      <div className="px-4 sm:px-5 py-2.5 bg-slate-950/40 border-t border-slate-800/80 flex items-center justify-between gap-3">
        <span className="text-[11px] text-slate-400">
          Check sister-piece swaps (fewer +5 decos) &amp; full-set tier upgrades
        </span>
        <button
          type="button"
          onClick={() => setRequested(true)}
          className="px-2.5 py-1 text-[11px] font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 rounded cursor-pointer whitespace-nowrap"
        >
          Find Similar Variants
        </button>
      </div>
    );
  }

  if (variants.length === 0) return null;

  return (
    <div className="px-4 sm:px-5 py-3 bg-slate-950/50 border-t border-slate-800 space-y-2">
      <div className="text-[11px] font-semibold text-slate-200">
        Similar &amp; More Efficient Builds Below
      </div>
      <div className="space-y-2">
        {variants.map((v) => {
          const pieceLine = SLOT_ORDER.map((s) => v.solution.pieces[s.key].name).join(' · ');
          const skillLine = v.solution.activatedSkills
            .map((a) => a.activeLabel || a.skillName)
            .join(' · ');
          return (
            <div
              key={v.id}
              className="rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2.5 flex flex-col md:flex-row md:items-center justify-between gap-2.5"
            >
              <div className="space-y-0.5 min-w-0">
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 text-xs">
                  <span
                    className={`font-semibold ${
                      v.variantKind === 'fewer-five-pt-decos'
                        ? 'text-emerald-300'
                        : v.variantKind === 'full-family-upgrade'
                        ? 'text-amber-300'
                        : 'text-sky-300'
                    }`}
                  >
                    {v.title}
                  </span>
                  <span className="text-[11px] text-slate-400 tabular-nums">
                    {v.solution.weaponSlots}s weapon · {v.fivePointDecoCount}x +5 decos · Def{' '}
                    {v.solution.totalDefense}
                  </span>
                </div>
                <div className="text-[11px] text-slate-300">{v.summary}</div>
                <div className="text-[11px] text-slate-400 truncate">
                  {skillLine} — <span className="text-slate-500">{pieceLine}</span>
                </div>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setLoadedVariantId(v.id);
                    onApplyVariant(v);
                  }}
                  className={`px-2.5 py-1.5 text-[11px] font-medium rounded cursor-pointer whitespace-nowrap ${
                    loadedVariantId === v.id
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-100'
                  }`}
                >
                  {loadedVariantId === v.id ? 'Loaded' : 'Load Variant'}
                </button>
                <button
                  type="button"
                  onClick={() => onOpenInWorkbench(v.solution)}
                  className="px-2.5 py-1.5 text-[11px] font-semibold bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 rounded cursor-pointer whitespace-nowrap"
                >
                  Workbench
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
