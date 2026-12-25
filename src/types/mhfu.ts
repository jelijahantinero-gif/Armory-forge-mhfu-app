export type ArmorSlot = 'head' | 'chest' | 'arms' | 'waist' | 'legs';

export type HunterClass = 'blademaster' | 'gunner' | 'both';

export type ArmorRank = 'low' | 'high' | 'g';

export type SkillCategory = 'offense' | 'defense' | 'gunner' | 'support' | 'utility';

export interface SkillThreshold {
  points: number;
  label: string;
  isNegative?: boolean;
}

export interface SkillDefinition {
  id: string;
  name: string;
  category: SkillCategory;
  thresholds: SkillThreshold[];
  description: string;
  /** True if this skill can be stacked efficiently with +2 (1-slot) support decos */
  hasTwoPointOneSlotDeco?: boolean;
  /** True if this skill has a +3 (2-slot) priority deco */
  hasThreePointTwoSlotDeco?: boolean;
  /** True if this skill has a +4 or +5 (3-slot) priority deco */
  hasFourPlusThreeSlotDeco?: boolean;
}

export type BuildCategory = 'slot-efficient' | 'popular';

export interface CompoundPreset {
  id: string;
  name: string;
  category?: BuildCategory;
  hunterClass: 'blademaster' | 'gunner';
  summary: string;
  targets: { skillId: string; points: number }[];
  suggestedLocks?: Partial<Record<ArmorSlot, string>>;
  weaponSlots?: 0 | 1 | 2 | 3;
}

export interface ArmorPiece {
  id: string;
  name: string;
  slot: ArmorSlot;
  hunterClass: HunterClass;
  rank: ArmorRank;
  rarity: number; // 1-10 (1-4 LR, 5-7 HR, 8-10 G-Rank)
  slots: 0 | 1 | 2 | 3;
  defense: number;
  resistances: {
    fire: number;
    water: number;
    thunder: number;
    ice: number;
    dragon: number;
  };
  skills: Record<string, number>;
  torsoInc?: boolean;
  source?: string; // Monster / material family
  isCustom?: boolean;
}

export type DecoTier =
  | 'support-2-in-1'
  | 'prio-1-in-1'
  | 'prio-3-in-2'
  | 'prio-4plus-in-3'
  | 'special-2-in-2';

export interface Decoration {
  id: string;
  name: string;
  slotsRequired: 1 | 2 | 3;
  primarySkill: string;
  primaryPoints: number;
  secondarySkill?: string;
  secondaryPoints?: number;
  tier: DecoTier;
}

export type ContainerName = 'weapon' | ArmorSlot;

export interface SlottedDecoration {
  container: ContainerName;
  decoration: Decoration;
  effectivePoints: number; // multiplied if container === 'chest' and Torso Inc active
}

export interface ActivatedSkillResult {
  skillId: string;
  skillName: string;
  points: number;
  activeLabel: string | null;
  targetPoints: number | null;
  isNegative: boolean;
  overshoot: number;
}

export interface ArmorSetSolution {
  id: string;
  pieces: Record<ArmorSlot, ArmorPiece>;
  weaponSlots: 0 | 1 | 2 | 3;
  torsoIncMultiplier: number;
  totalDefense: number;
  resistances: {
    fire: number;
    water: number;
    thunder: number;
    ice: number;
    dragon: number;
  };
  basePoints: Record<string, number>;
  finalPoints: Record<string, number>;
  activatedSkills: ActivatedSkillResult[];
  negativeSkills: ActivatedSkillResult[];
  placements: SlottedDecoration[];
  totalSlots: number;
  usedSlots: number;
  unusedSlots: number;
  remainingContainers: Record<ContainerName, number>;
  bonusActivatedSkills: string[];
  score: number;
  variationLabel?: string;
}

export interface PossibleExtraSkillOption {
  skillId: string;
  skillName: string;
  thresholdPoints: number;
  thresholdLabel: string;
  currentPoints: number;
  pointsNeeded: number;
  decoPattern: string;
  decoNames: string[];
  slotsUsed: number;
  slotsRemainingAfter: number;
  overshoot: number;
  tierLabel: string;
  categoryGroup: 'priority' | 'support';
  chestMultiplied: boolean;
}

export interface SavedBuild {
  id: string;
  name: string;
  hunterClass: 'blademaster' | 'gunner';
  weaponSlots: 0 | 1 | 2 | 3;
  pieceIds: Record<ArmorSlot, string>;
  placements: { container: ContainerName; decorationId: string }[];
  createdAt: number;
}

export interface SkillBridgeReference {
  priorityTargets: { skillId: string; skillName: string; perSlot: number }[];
  supportTargets: { skillId: string; skillName: string; perSlot: number }[];
  bridgeSkills: {
    skillId: string;
    skillName: string;
    isSupport: boolean;
    connectedFamilies: string[];
    samplePieces: string[];
  }[];
  highValueBonuses: {
    skillId: string;
    skillName: string;
    maxChunk: number;
    samplePiece: string;
  }[];
}

export interface WeaponSlotRecommendation {
  recommendedSlots: 0 | 1 | 2 | 3;
  recommendedMode?: 'non-weapon' | 'weapon-dependent';
  reason: string;
  topSolution: ArmorSetSolution;
}

export interface SimilarBuildVariant {
  id: string;
  title: string;
  variantKind: 'fewer-five-pt-decos' | 'full-family-upgrade' | 'efficient-priority-swap';
  summary: string;
  fivePointDecoCount: number;
  solution: ArmorSetSolution;
}

export interface ArmorComposerStep {
  id: string;
  label: string;
  familyQuery: string; // 'any' or armor family like 'Makluva Z', 'Makluva', 'Rathalos Soul Z'
  selectedSkills: string[];
  selectedSkillPoints?: Record<string, number>;
  loneFirstWithout?: string[];
}

