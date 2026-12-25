import { ArmorSlot } from '../types/mhfu';

export type RankPoolMode = 'g' | 'high-g' | 'all' | 'hr-lr' | 'lr';
export type SearchTimeBudget = 'standard' | 'extended' | 'deep';
export type WeaponDependenceMode = 'non-weapon' | 'weapon-dependent';
export type GenPriorityProfile = 'scaling' | 'lavish';

export interface BasisGenConfig {
  /** Primary hunter class selector: Blademaster (B + BG) or Gunner (G + BG) */
  hunterClass: 'blademaster' | 'gunner';
  /** Tight non-weapon (0s) vs weapon-dependent (1-3s) */
  weaponDependence: WeaponDependenceMode;
  dependentWeaponSlots: 1 | 2 | 3;
  rankPool: RankPoolMode;
  rarityFocus9: boolean;
  /** Pre-generation rarity range (piercings, solo & <4 sets remain available across all pools) */
  minRarity: number;
  maxRarity: number;
  /** Pre-generation default: show only compound/mixed armors (>=2 armor families) */
  compoundOnly: boolean;
  /** Rarity & armor priority profile shared across Piece Search & Autogen */
  rarityPriorityMode: GenPriorityProfile;
  /** Exclude status-effect skills when rolling Autogen RNG skills */
  excludeStatusEffects: boolean;
  maxUnusedSlots: number;
  allowOvershoot: boolean;
  searchTimeBudget: SearchTimeBudget;
  /** Prioritise equipment across all families/ranks sharing the same target skill points */
  prioritizeSameSkillPoints: boolean;
  /** Decoration tier efficiency strategy (+2 1s support, +3 2s prio, +4/+5 3s fallback) */
  decoTierStrategy: 'plus2-plus3-plus4';
  /** Active target skill thresholds shared across Autogen & Piece Search */
  targets: { skillId: string; points: number }[];
  /** Locked pieces carried over as part of basis state */
  lockedPieces: Partial<Record<ArmorSlot, string>>;
}

export const BASIS_GEN_CONFIG_KEY = 'mhfu_forge_basis_gen_config_v1';

export const DEFAULT_BASIS_GEN_CONFIG: BasisGenConfig = {
  hunterClass: 'blademaster',
  weaponDependence: 'non-weapon',
  dependentWeaponSlots: 3,
  rankPool: 'all',
  rarityFocus9: false,
  minRarity: 1,
  maxRarity: 10,
  compoundOnly: true,
  rarityPriorityMode: 'scaling',
  excludeStatusEffects: false,
  maxUnusedSlots: 99,
  allowOvershoot: true,
  searchTimeBudget: 'standard',
  prioritizeSameSkillPoints: true,
  decoTierStrategy: 'plus2-plus3-plus4',
  targets: [
    { skillId: 'fencing', points: 10 },
    { skillId: 'unsheathe', points: 10 },
    { skillId: 'constitution', points: 10 },
  ],
  lockedPieces: {},
};

const VALID_RANK_POOLS = new Set<RankPoolMode>(['g', 'high-g', 'all', 'hr-lr', 'lr']);

export function loadBasisGenConfig(): BasisGenConfig {
  try {
    const raw = localStorage.getItem(BASIS_GEN_CONFIG_KEY);
    if (!raw) return { ...DEFAULT_BASIS_GEN_CONFIG };
    const parsed = JSON.parse(raw) as Partial<BasisGenConfig>;
    const rawMin = typeof parsed.minRarity === 'number' ? Math.max(1, Math.min(10, parsed.minRarity)) : 1;
    const rawMax = typeof parsed.maxRarity === 'number' ? Math.max(rawMin, Math.min(10, parsed.maxRarity)) : 10;
    return {
      ...DEFAULT_BASIS_GEN_CONFIG,
      ...parsed,
      hunterClass: parsed.hunterClass === 'gunner' ? 'gunner' : 'blademaster',
      weaponDependence:
        parsed.weaponDependence === 'weapon-dependent' ? 'weapon-dependent' : 'non-weapon',
      dependentWeaponSlots: 3,
      rankPool:
        parsed.rankPool && VALID_RANK_POOLS.has(parsed.rankPool)
          ? parsed.rankPool
          : 'all',
      minRarity: rawMin,
      maxRarity: rawMax,
      compoundOnly: typeof parsed.compoundOnly === 'boolean' ? parsed.compoundOnly : true,
      rarityPriorityMode: parsed.rarityPriorityMode === 'lavish' ? 'lavish' : 'scaling',
      excludeStatusEffects: Boolean(parsed.excludeStatusEffects),
      searchTimeBudget:
        parsed.searchTimeBudget === 'standard' ||
        parsed.searchTimeBudget === 'extended' ||
        parsed.searchTimeBudget === 'deep'
          ? parsed.searchTimeBudget
          : 'standard',
      prioritizeSameSkillPoints: parsed.prioritizeSameSkillPoints ?? true,
      decoTierStrategy: 'plus2-plus3-plus4',
      targets: Array.isArray(parsed.targets)
        ? parsed.targets
        : DEFAULT_BASIS_GEN_CONFIG.targets,
      lockedPieces:
        parsed.lockedPieces && typeof parsed.lockedPieces === 'object'
          ? parsed.lockedPieces
          : {},
    };
  } catch {
    return { ...DEFAULT_BASIS_GEN_CONFIG };
  }
}

export function saveBasisGenConfig(config: BasisGenConfig) {
  try {
    localStorage.setItem(BASIS_GEN_CONFIG_KEY, JSON.stringify(config));
  } catch {
    // Ignore storage quota errors
  }
}

export function resetBasisGenConfig(): BasisGenConfig {
  const fresh = {
    ...DEFAULT_BASIS_GEN_CONFIG,
    targets: DEFAULT_BASIS_GEN_CONFIG.targets.map((t) => ({ ...t })),
    lockedPieces: {},
  };
  saveBasisGenConfig(fresh);
  return fresh;
}
