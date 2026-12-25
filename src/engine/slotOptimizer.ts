import { ARMOR_PIECES } from '../data/armor';
import { DECORATIONS } from '../data/decorations';
import { SKILL_MAP, SKILLS } from '../data/skills';
import {
  ActivatedSkillResult,
  ArmorPiece,
  ArmorRank,
  ArmorSetSolution,
  ArmorSlot,
  ContainerName,
  Decoration,
  PossibleExtraSkillOption,
  SimilarBuildVariant,
  SkillBridgeReference,
  SlottedDecoration,
  WeaponSlotRecommendation,
} from '../types/mhfu';

const ARMOR_SLOTS: ArmorSlot[] = ['head', 'chest', 'arms', 'waist', 'legs'];
const ALL_CONTAINERS: ContainerName[] = ['head', 'chest', 'arms', 'waist', 'legs', 'weapon'];
const CONTAINER_LINEAR_INDEX: Record<ContainerName, number> = {
  head: 0,
  chest: 1,
  arms: 2,
  waist: 3,
  legs: 4,
  weapon: 5,
};

// Pre-index positive decorations by skill once at startup for O(1) lookup
const DECOS_BY_SKILL: Record<string, Decoration[]> = {};
for (const d of DECORATIONS) {
  if (d.primaryPoints > 0) {
    if (!DECOS_BY_SKILL[d.primarySkill]) {
      DECOS_BY_SKILL[d.primarySkill] = [];
    }
    DECOS_BY_SKILL[d.primarySkill].push(d);
  }
}
for (const skillId of Object.keys(DECOS_BY_SKILL)) {
  DECOS_BY_SKILL[skillId].sort((a, b) => {
    const effA = a.primaryPoints / a.slotsRequired;
    const effB = b.primaryPoints / b.slotsRequired;
    if (Math.abs(effB - effA) > 0.01) return effB - effA;
    return b.primaryPoints - a.primaryPoints;
  });
}

function getDecosForSkill(skillId: string): Decoration[] {
  return DECOS_BY_SKILL[skillId] || [];
}

const LOW_VALUE_FILLER_SKILLS = new Set([
  'map',
  'whim',
  'bbq',
  'fishing',
  'anti_theft',
  'gathering',
  'backpacker',
  'gluttony',
  'flyne_guide',
  'flyne_atk',
  'flyne_def',
  'alchemy',
  'throw',
]);

const BUILDABLE_UTILITY_SKILLS = new Set([
  'hi_spd_gathr',
  'speed_setup',
  'gathering',
  'perception',
  'autotracker',
  'bomb_boost',
]);

const COMBAT_RELEVANT_BONUS_SKILLS = new Set([
  'handicraft',
  'sharpness',
  'fencing',
  'swd_mastery',
  'expert',
  'attack',
  'unsheathe',
  'fast_charge',
  'element_atk',
  'status',
  'gunnery',
  'potential',
  'rage',
  'evade',
  'evade_dist',
  'hearing',
  'wind_res',
  'guard',
  'guard_up',
  'guts',
  'protection',
  'defense',
  'normal_up',
  'pierce_up',
  'pellet_up',
  'marksman',
  'loading',
  'reload',
  'recoil',
  'speed_fire',
  'sharpener',
  'speed_setup',
  'wide_area',
  'rec_speed',
  'stamina',
  'constitution',
  'tremor_res',
]);

const POPULAR_FIT_SKILLS = new Set([
  ...Array.from(COMBAT_RELEVANT_BONUS_SKILLS),
  'health',
  'precision',
  'shot_mix',
  'mix_suc_rate',
  'everlasting',
  'bomb_boost',
  'hi_spd_gathr',
  'autotracker',
  'perception',
]);

function isPopularSkillAtPoints(skillId: string, points: number): boolean {
  if (skillId === 'wide_area') return points >= 20;
  return POPULAR_FIT_SKILLS.has(skillId);
}

function isCombatRelevantAtPoints(skillId: string, points: number): boolean {
  if (skillId === 'wide_area') return points >= 20;
  return COMBAT_RELEVANT_BONUS_SKILLS.has(skillId);
}

function getMaxDecoPtsPerSlot(skillId: string): number {
  const decos = getDecosForSkill(skillId);
  return decos.length > 0 ? Math.max(...decos.map((d) => d.primaryPoints / d.slotsRequired)) : 0;
}

export const STATUS_EFFECT_SKILLS = new Set([
  'status_res',
  'poison',
  'paralysis',
  'sleep',
  'faint',
  'poison_coat_add',
  'para_coat_add',
  'sleep_coat_add',
  'antiseptic',
  'fatigue',
  'snow_res',
]);

export interface SkillEfficiencyReference {
  skillId: string;
  skillName: string;
  system: SkillSystemType;
  bestDecoName: string;
  bestDecoPoints: number;
  bestDecoSlots: number;
  bestPtsPerSlot: number;
  decoEfficiencyPct: number;
  realSlotsPerInnatePt: number;
  innateSamplePoints: number;
  innateRealSlotsSaved: number;
  innateEfficiencyPct: number;
  priorityRole: string;
}

/**
 * Computes exact point-to-percent + real slot value math for a skill based on its best decoration:
 * e.g. HearProtct (+4 / 3-slot = 1.33 pts/slot, 133% deco eff -> 1 innate pt = 0.75 real slots saved, +4 innate = 3.00 slots = 300%).
 * +2 / 1-slot = 2.00 pts/slot (200% deco eff -> 1 innate pt = 0.50 slots saved).
 * +3 / 2-slot = 1.50 pts/slot (150% deco eff -> 1 innate pt = 0.67 slots saved).
 */
export function getSkillEfficiencyReference(
  skillId: string,
  innatePoints?: number
): SkillEfficiencyReference {
  const def = SKILL_MAP[skillId];
  const decos = getDecosForSkill(skillId);
  const best = decos[0];
  const bestDecoPoints = best?.primaryPoints ?? 0;
  const bestDecoSlots = best?.slotsRequired ?? 0;
  const bestPtsPerSlot = best && best.slotsRequired > 0 ? best.primaryPoints / best.slotsRequired : 0;
  const decoEfficiencyPct = bestPtsPerSlot > 0 ? Math.round(bestPtsPerSlot * 100) : 0;
  // Real slot value of 1 innate armor point (un-gemmable skills like Edgemaster/Fury count as 1.00 slot/pt)
  const realSlotsPerInnatePt = bestPtsPerSlot > 0 ? 1 / bestPtsPerSlot : 1.0;
  const samplePts = innatePoints ?? (bestDecoPoints > 0 ? bestDecoPoints : 4);
  const innateRealSlotsSaved = samplePts * realSlotsPerInnatePt;
  const innateEfficiencyPct = Math.round(innateRealSlotsSaved * 100);

  let priorityRole = 'Innate Armor Only';
  if (bestPtsPerSlot >= 1.99) priorityRole = 'Cheap +2/1s Deco Fill (Prefer on Slots)';
  else if (bestPtsPerSlot >= 1.6) priorityRole = 'High +5/3s Deco & Armor Value';
  else if (bestPtsPerSlot >= 1.45) priorityRole = 'Balanced +3/2s Priority';
  else if (bestPtsPerSlot >= 1.25) priorityRole = 'High Innate Armor Priority (+4/3s Hard-to-Gem)';
  else if (bestPtsPerSlot > 0) priorityRole = 'Slow +1/+2 Craft (High Innate Armor Priority)';

  return {
    skillId,
    skillName: def?.name || skillId,
    system: getSkillSystemType(skillId),
    bestDecoName: best?.name || 'None (Armor Only)',
    bestDecoPoints,
    bestDecoSlots,
    bestPtsPerSlot,
    decoEfficiencyPct,
    realSlotsPerInnatePt,
    innateSamplePoints: samplePts,
    innateRealSlotsSaved,
    innateEfficiencyPct,
    priorityRole,
  };
}

export function getAllSkillEfficiencyReferences(innateSamplePoints?: number): SkillEfficiencyReference[] {
  return SKILLS.map((sk) => getSkillEfficiencyReference(sk.id, innateSamplePoints)).sort((a, b) => {
    if (Math.abs(b.realSlotsPerInnatePt - a.realSlotsPerInnatePt) > 0.01) {
      return b.realSlotsPerInnatePt - a.realSlotsPerInnatePt;
    }
    return a.skillName.localeCompare(b.skillName);
  });
}

function isSupportTwoPointSkill(skillId: string): boolean {
  return Boolean(SKILL_MAP[skillId]?.hasTwoPointOneSlotDeco);
}

function isPrioritySkill(skillId: string): boolean {
  return !isSupportTwoPointSkill(skillId);
}

/**
 * Exclude +3 decorations that have a +2 (1-slot) support equivalent,
 * as well as All Resist and Dragon Res, from Autogen RNG & +3 skill chooser pools.
 */
export function isExcludedPlusThreeSupportSkill(skillId: string): boolean {
  if (skillId === 'all_resist' || skillId === 'dragon_res') return true;
  const decos = DECOS_BY_SKILL[skillId] || [];
  return decos.some((d) => d.primaryPoints === 2 && d.slotsRequired === 1);
}

function hasFivePointDeco(skillId: string): boolean {
  return (DECOS_BY_SKILL[skillId] || []).some(
    (d) => d.slotsRequired === 3 && d.primaryPoints >= 5
  );
}

type SkillDecoCheckpointTier = 'plus5' | 'plus4' | 'plus3' | 'plus2' | 'plus1';

function getSkillDecoCheckpointTier(skillId: string): SkillDecoCheckpointTier {
  const decos = DECOS_BY_SKILL[skillId] || [];
  let maxPts = 0;
  let has5in3 = false;
  let has4in3 = false;
  let has3in2 = false;
  let has2in1 = false;
  for (const d of decos) {
    if (d.primaryPoints > maxPts) maxPts = d.primaryPoints;
    if (d.slotsRequired === 3 && d.primaryPoints >= 5) has5in3 = true;
    if (d.slotsRequired === 3 && d.primaryPoints === 4) has4in3 = true;
    if (d.slotsRequired === 2 && d.primaryPoints === 3) has3in2 = true;
    if (d.slotsRequired === 1 && d.primaryPoints >= 2) has2in1 = true;
  }
  if (has5in3) return 'plus5';
  if (has4in3) return 'plus4';
  if (has3in2) return 'plus3';
  if (has2in1) return 'plus2';
  return 'plus1';
}

/**
 * Exact checkpoint & remainder-deficit helper:
 * - +4 (3s): 10pt -> {3, 6, 10}; 15pt -> {3, 7, 11, 15}; deficit remainder 1..3 penalized.
 * - +3 (2s): 10pt -> {4, 7, 10}; 15pt -> {3, 6, 9, 12, 15}; deficit remainder 1..2 penalized.
 * - +2 (1s): even numbers cleanly rewarded; odd 1-pt deficit gets minor penalty.
 * - +1 (1s): almost negligible weight.
 */
function getCheckpointDeficitInfo(
  skillId: string,
  basePts: number,
  targetPts: number
): { isExactCheckpoint: boolean; remainderDeficit: number; tier: SkillDecoCheckpointTier } {
  const tier = getSkillDecoCheckpointTier(skillId);
  const pts = Math.max(0, basePts);
  const deficit = Math.max(0, targetPts - pts);

  if (deficit === 0) {
    return { isExactCheckpoint: true, remainderDeficit: 0, tier };
  }

  if (tier === 'plus4') {
    if (targetPts >= 15) {
      const rem = deficit % 4;
      const isExact = pts === 3 || pts === 7 || pts === 11 || pts >= 15;
      return { isExactCheckpoint: isExact, remainderDeficit: isExact ? 0 : rem, tier };
    }
    // +10 target: user-specified 3+s / 6s checkpoints (plus clean 4/8 deficits)
    const isExact = pts === 3 || pts === 6 || pts === 2 || pts >= 10;
    const rem = isExact ? 0 : deficit % 4;
    return { isExactCheckpoint: isExact, remainderDeficit: rem, tier };
  }

  if (tier === 'plus3') {
    const rem = deficit % 3;
    const isExact =
      targetPts >= 15 && targetPts < 20
        ? pts === 3 || pts === 6 || pts === 9 || pts === 12 || pts >= 15
        : rem === 0;
    return { isExactCheckpoint: isExact, remainderDeficit: isExact ? 0 : rem, tier };
  }

  if (tier === 'plus5') {
    if (targetPts >= 20) {
      const mod3Zero = deficit % 3 === 0;
      const mod5Zero = deficit % 5 === 0;
      const isExact = mod3Zero || mod5Zero;
      const rem = isExact ? 0 : Math.min(deficit % 3, deficit % 5);
      return { isExactCheckpoint: isExact, remainderDeficit: rem, tier };
    }
    const isExact = deficit % 5 === 0 || deficit % 3 === 0;
    const rem = isExact ? 0 : deficit % 3;
    return { isExactCheckpoint: isExact, remainderDeficit: rem, tier };
  }

  if (tier === 'plus2') {
    const isEven = pts % 2 === 0 && deficit % 2 === 0;
    return { isExactCheckpoint: isEven, remainderDeficit: isEven ? 0 : 1, tier };
  }

  return { isExactCheckpoint: false, remainderDeficit: 0, tier };
}

function getBingoBonusForPoints(
  pts: number,
  targetPoints: number,
  usesFivePtDeco: boolean,
  skillId?: string
): number {
  if (pts <= 0) return 0;
  const tier = skillId ? getSkillDecoCheckpointTier(skillId) : usesFivePtDeco ? 'plus5' : 'plus3';

  if (tier === 'plus1') {
    return pts >= targetPoints ? 0.4 : 0.1;
  }

  // Zero overshoot bonus above target threshold unless hitting a higher active tier
  const effectivePts = Math.min(pts, targetPoints);

  if (tier === 'plus4') {
    if (effectivePts >= targetPoints) return 4.8;
    if (targetPoints >= 15) {
      if (effectivePts === 3 || effectivePts === 7 || effectivePts === 11) return 4.2;
      const rem = (targetPoints - effectivePts) % 4;
      return Math.max(0.2, 2.2 - rem * 0.55);
    }
    if (effectivePts === 6 || effectivePts === 3) return 3.9;
    if (effectivePts === 2) return 3.1;
    const rem = (targetPoints - effectivePts) % 4;
    return Math.max(0.2, 1.8 - rem * 0.5);
  }

  if (tier === 'plus2') {
    if (effectivePts >= targetPoints) return 3.2;
    return effectivePts % 2 === 0 ? 2.6 : 1.3;
  }

  if (targetPoints >= 20) {
    if (effectivePts === 20) return 5.5;
    if (
      effectivePts === 17 ||
      effectivePts === 14 ||
      effectivePts === 11 ||
      effectivePts === 8 ||
      effectivePts === 5 ||
      effectivePts === 2
    ) {
      return 4.5;
    }
    if (usesFivePtDeco && (effectivePts === 15 || effectivePts === 10)) return 4.2;
    const rem20 = (20 - effectivePts) % 3;
    return Math.max(0.3, 2.2 - rem20 * 0.7);
  }

  if (targetPoints >= 15) {
    if (effectivePts >= 15) return 4.6;
    if (usesFivePtDeco && (effectivePts === 5 || effectivePts === 10)) return 3.8;
    if (effectivePts === 3 || effectivePts === 6 || effectivePts === 9 || effectivePts === 12) {
      return 4.0;
    }
    const rem = (15 - effectivePts) % 3;
    return Math.max(0.3, 2.0 - rem * 0.7);
  }

  // +10 target checkpoints for +3 / +5: highlight exact jewel sniper chunks (4, 7, 10)
  if (effectivePts >= 10) return 3.8;
  if (usesFivePtDeco && effectivePts === 5) return 3.2;
  if (effectivePts === 7 || effectivePts === 4) return 3.4;
  if (effectivePts === 8 || effectivePts === 6 || effectivePts === 2) return 2.4;
  const rem10 = (10 - effectivePts) % 3;
  return Math.max(0.3, 1.5 - rem10 * 0.55);
}

function getSetBingoBonus(
  basePoints: Record<string, number>,
  targets: { skillId: string; points: number }[]
): number {
  let bonus = 0;
  for (const t of targets) {
    const rawBase = Math.max(0, basePoints[t.skillId] || 0);
    // Zero extra points for raw overshoot past target (only upgrade tier gets rewarded separately)
    const base = Math.min(rawBase, t.points);
    const info = getCheckpointDeficitInfo(t.skillId, base, t.points);
    const deficit = Math.max(0, t.points - base);

    if (info.tier === 'plus1') {
      if (deficit === 0) bonus += 8;
      continue;
    }

    if (deficit === 0) {
      bonus += 48;
      continue;
    }

    if (info.isExactCheckpoint) {
      // Exact checkpoint match: 3/6/9/12 on 15 (+3), 3/7/11 on 15 (+4), 3/6 on 10 (+4), even on +2
      if (info.tier === 'plus2') {
        bonus += 26;
      } else {
        bonus += deficit <= 4 ? 76 : 58;
      }
    } else if (info.remainderDeficit > 0) {
      // Penalize awkward 1-3pt deficits on +4, 1-2pt deficits on +3, tiny penalty for odd +2 deficits
      if (info.tier === 'plus4') {
        bonus -= info.remainderDeficit * 24;
      } else if (info.tier === 'plus3' || info.tier === 'plus5') {
        bonus -= info.remainderDeficit * 18;
      } else if (info.tier === 'plus2') {
        bonus -= 6;
      }
    }
  }
  return bonus;
}

function isChakraArmor(piece: ArmorPiece): boolean {
  return piece.name.startsWith('Chakra');
}

export function isPieceAllowedForClass(
  piece: ArmorPiece,
  hunterClass: 'blademaster' | 'gunner'
): boolean {
  return piece.hunterClass === 'both' || piece.hunterClass === hunterClass;
}

export const BLADEMASTER_ONLY_SKILLS = new Set([
  'handicraft',
  'sharpness',
  'fencing',
  'swd_mastery',
  'unsheathe',
  'sharpener',
  'auto_guard',
]);

export const GUNNER_ONLY_SKILLS = new Set([
  'normal_up',
  'pierce_up',
  'pellet_up',
  'marksman',
  'loading',
  'reload',
  'recoil',
  'speed_fire',
  'precision',
  'shot_mix',
  'normal_s_add',
  'pierce_s_add',
  'pellet_s_add',
  'crag_s_add',
  'clust_s_add',
  'power_coat_add',
  'poison_coat_add',
  'para_coat_add',
  'sleep_coat_add',
  'razor_coat_add',
]);

export type SkillSystemType = 'blademaster' | 'gunner' | 'shared';

export function getSkillSystemType(skillId: string): SkillSystemType {
  if (BLADEMASTER_ONLY_SKILLS.has(skillId)) return 'blademaster';
  if (GUNNER_ONLY_SKILLS.has(skillId)) return 'gunner';
  return 'shared';
}

export type GunnerWeaponMode = 'all' | 'bowgun' | 'bow';

/** Bowgun-only skills (no effect on bows) */
export const BOWGUN_ONLY_SKILLS = new Set([
  'recoil',
  'normal_s_add',
  'pierce_s_add',
  'pellet_s_add',
  'crag_s_add',
  'clust_s_add',
]);

/** Bow-only skills within Gunner (Coating Add + ShortCharg) */
export const BOW_ONLY_GUNNER_SKILLS = new Set([
  'power_coat_add',
  'razor_coat_add',
  'poison_coat_add',
  'para_coat_add',
  'sleep_coat_add',
  'fast_charge',
]);

/** Shared gunner skills that must never be auto-filled or bonus-suggested for bows */
export const BOW_NO_AUTOFILL_SKILLS = new Set(['precision']);

export function isSkillAllowedForClass(
  skillId: string,
  hunterClass: 'blademaster' | 'gunner'
): boolean {
  if (hunterClass === 'blademaster' && GUNNER_ONLY_SKILLS.has(skillId)) return false;
  if (hunterClass === 'gunner' && BLADEMASTER_ONLY_SKILLS.has(skillId)) return false;
  return true;
}

export function isSkillAllowedForGunnerWeapon(
  skillId: string,
  hunterClass: 'blademaster' | 'gunner',
  gunnerWeaponMode: GunnerWeaponMode = 'all'
): boolean {
  if (!isSkillAllowedForClass(skillId, hunterClass)) return false;
  if (hunterClass === 'gunner') {
    if (gunnerWeaponMode === 'bow' && BOWGUN_ONLY_SKILLS.has(skillId)) return false;
    if (gunnerWeaponMode === 'bowgun' && BOW_ONLY_GUNNER_SKILLS.has(skillId)) return false;
  }
  return true;
}

function isSkillAutoFillAllowed(
  skillId: string,
  hunterClass: 'blademaster' | 'gunner',
  gunnerWeaponMode: GunnerWeaponMode = 'all',
  excludedSkillSet?: Set<string>
): boolean {
  if (excludedSkillSet && excludedSkillSet.has(skillId)) return false;
  if (!isSkillAllowedForGunnerWeapon(skillId, hunterClass, gunnerWeaponMode)) return false;
  if (hunterClass === 'gunner' && gunnerWeaponMode === 'bow' && BOW_NO_AUTOFILL_SKILLS.has(skillId)) {
    return false;
  }
  return true;
}

export function hasClassConflict(pieces: Record<ArmorSlot, ArmorPiece>): boolean {
  let hasB = false;
  let hasG = false;
  for (const slot of ARMOR_SLOTS) {
    const cls = pieces[slot].hunterClass;
    if (cls === 'blademaster') hasB = true;
    else if (cls === 'gunner') hasG = true;
    if (hasB && hasG) return true;
  }
  return false;
}

export interface PieceClassSuitability {
  role: 'blademaster' | 'gunner' | 'both';
  isOppositeRole: boolean;
  oppositeSkillPts: number;
  allowedSkillPts: number;
  isFullOppositeSkills: boolean;
  isNoGood: boolean;
  negativeScorePenalty: number;
}

export interface WorkbenchEvaluation {
  netScore: number;
  positiveScore: number;
  negativePenalty: number;
  noGoodSlots: ArmorSlot[];
  oppositeRoleSlots: ArmorSlot[];
  overshootPoints: number;
  negativeSkillCount: number;
  isFullSameClass: boolean;
  isFullSingleFamily: boolean;
}

export interface NegativeSkillFixInfo {
  skillId: string;
  total: number;
  isTriggered: boolean;
  activeThreshold: number | null;
  activeLabel: string | null;
  firstNegThreshold: number | null;
  stepSafeTarget: number | null;
  fullSafeTarget: number | null;
  pointsToStep: number;
  pointsToFull: number;
  pointsToPositive: number;
}

export function getNegativeSkillFixInfo(
  skillId: string,
  total: number
): NegativeSkillFixInfo {
  const def = SKILL_MAP[skillId];
  const negThresholds = (def?.thresholds || [])
    .filter((t) => t.isNegative)
    .sort((a, b) => a.points - b.points); // most negative first: -20, -15, -10

  const firstNeg = negThresholds.length > 0 ? negThresholds[negThresholds.length - 1] : null;
  const activeNeg = negThresholds.find((t) => t.points >= total) || null;
  const fullSafeTarget = firstNeg ? firstNeg.points + 1 : null;
  const stepSafeTarget = activeNeg ? activeNeg.points + 1 : fullSafeTarget;

  return {
    skillId,
    total,
    isTriggered: Boolean(activeNeg),
    activeThreshold: activeNeg ? activeNeg.points : null,
    activeLabel: activeNeg ? activeNeg.label : null,
    firstNegThreshold: firstNeg ? firstNeg.points : null,
    stepSafeTarget,
    fullSafeTarget,
    pointsToStep: activeNeg && stepSafeTarget !== null ? Math.max(0, stepSafeTarget - total) : 0,
    pointsToFull: activeNeg && fullSafeTarget !== null ? Math.max(0, fullSafeTarget - total) : 0,
    pointsToPositive: Math.max(0, 10 - total),
  };
}

export function findNegationPlanForSkill(
  skillId: string,
  currentPoints: Record<string, number>,
  remainingContainers: Record<ContainerName, number>,
  torsoIncMultiplier: number
): {
  success: boolean;
  placements: SlottedDecoration[];
  targetScore: number;
  pointsAdded: number;
  slotsUsed: number;
  usedWeapon: boolean;
} {
  const total = currentPoints[skillId] || 0;
  const info = getNegativeSkillFixInfo(skillId, total);
  if (!info.isTriggered || info.stepSafeTarget === null || info.pointsToStep <= 0) {
    return {
      success: false,
      placements: [],
      targetScore: total,
      pointsAdded: 0,
      slotsUsed: 0,
      usedWeapon: false,
    };
  }

  const preNegCount = evaluateSkillPoints(currentPoints).negative.length;
  const armorOnly: Record<ContainerName, number> = {
    ...remainingContainers,
    weapon: 0,
  };
  const armorPack = packSkillsIntoContainers(
    armorOnly,
    currentPoints,
    [{ skillId, needed: info.pointsToStep }],
    torsoIncMultiplier,
    true
  );
  if (
    armorPack.success &&
    evaluateSkillPoints(armorPack.finalPoints).negative.length <= preNegCount
  ) {
    const finalVal = armorPack.finalPoints[skillId] || total;
    return {
      success: true,
      placements: armorPack.placements,
      targetScore: info.stepSafeTarget,
      pointsAdded: finalVal - total,
      slotsUsed: armorPack.placements.reduce((s, p) => s + p.decoration.slotsRequired, 0),
      usedWeapon: false,
    };
  }

  if (remainingContainers.weapon > 0) {
    const fullPack = packSkillsIntoContainers(
      remainingContainers,
      currentPoints,
      [{ skillId, needed: info.pointsToStep }],
      torsoIncMultiplier,
      true
    );
    if (
      fullPack.success &&
      evaluateSkillPoints(fullPack.finalPoints).negative.length <= preNegCount
    ) {
      const finalVal = fullPack.finalPoints[skillId] || total;
      return {
        success: true,
        placements: fullPack.placements,
        targetScore: info.stepSafeTarget,
        pointsAdded: finalVal - total,
        slotsUsed: fullPack.placements.reduce((s, p) => s + p.decoration.slotsRequired, 0),
        usedWeapon: fullPack.placements.some((p) => p.container === 'weapon'),
      };
    }
  }

  return {
    success: false,
    placements: [],
    targetScore: info.stepSafeTarget,
    pointsAdded: 0,
    slotsUsed: 0,
    usedWeapon: false,
  };
}

/**
 * Banded per-skill overshoot penalty so small natural rounding (1-2 pts, e.g. 16/15
 * from a +2 jewel) stays lightly penalized while larger wasted overshoot steps up:
 *   - 1-2 pts (light):    4 / 8
 *   - 3-4 pts (moderate): 24 / 36
 *   - 5+ pts  (heavier):  60 + (overshoot - 5) * 16
 */
function computeBandedOvershootPenalty(overshoot: number): number {
  const over = Math.max(0, Math.floor(overshoot));
  if (over <= 0) return 0;
  if (over === 1) return 4;
  if (over === 2) return 8;
  if (over === 3) return 24;
  if (over === 4) return 36;
  return 80 + (over - 5) * 22;
}

export function computeWorkbenchEvaluation(
  pieces: Record<ArmorSlot, ArmorPiece>,
  finalPoints: Record<string, number>,
  hunterClass: 'blademaster' | 'gunner',
  catalog: ArmorPiece[] = ARMOR_PIECES
): WorkbenchEvaluation {
  const { activated, negative } = evaluateSkillPoints(finalPoints);
  let positiveScore = 0;
  let overshootPoints = 0;
  let overshootPenalty = 0;

  for (const sk of activated) {
    if (!isSkillAllowedForClass(sk.skillId, hunterClass)) continue;
    const tier = getSkillDecoCheckpointTier(sk.skillId);
    const tierMult = sk.points >= 20 ? 520 : sk.points >= 15 ? 280 : 0;
    const baseVal =
      tier === 'plus1'
        ? 120
        : isCombatRelevantAtPoints(sk.skillId, sk.points)
        ? 1150
        : 620;
    positiveScore += baseVal + tierMult;
    const over = Math.max(0, sk.overshoot);
    overshootPoints += over;
    overshootPenalty += computeBandedOvershootPenalty(over);
  }

  positiveScore += computeBandedLeftoverInnateScore(finalPoints, 0, new Set(), hunterClass);

  // Scale penalty gently by distance past -10 so -9 (negated) scores cleanly better than -10,
  // and -10 (1 pt from -9) scores better than deeper -15 / -20 negatives.
  const negSkillPenalty = negative.reduce(
    (sum, n) => sum + 160 + Math.max(0, Math.abs(n.points) - 10) * 14,
    0
  );
  let negativePenalty = negSkillPenalty + overshootPenalty;
  const noGoodSlots: ArmorSlot[] = [];
  const oppositeRoleSlots: ArmorSlot[] = [];
  let sameClassCount = 0;
  const famNames = new Set<string>();

  for (const slot of ARMOR_SLOTS) {
    const pc = pieces[slot];
    famNames.add(extractArmorFamilyName(pc.name));
    const suit = evaluatePieceClassSuitability(pc, hunterClass, catalog);
    if (suit.isNoGood) noGoodSlots.push(slot);
    if (suit.isOppositeRole) oppositeRoleSlots.push(slot);

    if (suit.role === hunterClass) {
      positiveScore += 95;
      sameClassCount += 1;
    } else if (suit.role === 'both') {
      positiveScore += 30;
    } else {
      negativePenalty += suit.negativeScorePenalty;
    }
  }

  const isFullSameClass = sameClassCount === 5;
  const isFullSingleFamily = famNames.size === 1;
  if (isFullSameClass) positiveScore += 160;
  if (isFullSingleFamily) positiveScore += 120;

  return {
    netScore: Math.round(positiveScore - negativePenalty),
    positiveScore: Math.round(positiveScore),
    negativePenalty: Math.round(negativePenalty),
    noGoodSlots,
    oppositeRoleSlots,
    overshootPoints,
    negativeSkillCount: negative.length,
    isFullSameClass,
    isFullSingleFamily,
  };
}

/**
 * Checks whether an armor piece (especially headpieces shared via hunterClass='both')
 * matches the hunter type or carries opposite-class skills.
 * Pieces whose positive skills are exclusively opposite-class skills are marked "No Good".
 * Mixed-skill opposite-class caps get an equivalent negative score penalty per unusable point.
 */
export function evaluatePieceClassSuitability(
  piece: ArmorPiece,
  hunterClass: 'blademaster' | 'gunner',
  catalog: ArmorPiece[] = ARMOR_PIECES
): PieceClassSuitability {
  const role = getArmorPieceClassRole(piece, catalog);
  const isOppositeRole = role !== 'both' && role !== hunterClass;

  let oppositeSkillPts = 0;
  let allowedSkillPts = 0;
  for (const [sk, pts] of Object.entries(piece.skills)) {
    if (pts <= 0) continue;
    if (isSkillAllowedForClass(sk, hunterClass)) {
      allowedSkillPts += pts;
    } else {
      oppositeSkillPts += pts;
    }
  }

  const isFullOppositeSkills = oppositeSkillPts > 0 && allowedSkillPts === 0;
  const isNoGood =
    isFullOppositeSkills ||
    (isOppositeRole && oppositeSkillPts > 0);

  const negativeScorePenalty = isNoGood
    ? 1800
    : isOppositeRole
    ? 1400 + oppositeSkillPts * 80
    : oppositeSkillPts * 65;

  return {
    role,
    isOppositeRole,
    oppositeSkillPts,
    allowedSkillPts,
    isFullOppositeSkills,
    isNoGood,
    negativeScorePenalty,
  };
}

export function extractArmorFamilyName(pieceName: string): string {
  const trimmed = pieceName.trim();
  if (/^Garuga Mask$/i.test(trimmed)) return 'Garuga Mask';
  if (/^Skull Face$/i.test(trimmed)) return 'Skull Face';
  if (/^Chaoshroom$/i.test(trimmed)) return 'Chaoshroom';
  if (/^Bullfango Mask$/i.test(trimmed)) return 'Bullfango Mask';
  if (/^Felyne Mask$/i.test(trimmed)) return 'Felyne Mask';

  const expanded = trimmed
    .replace(/RathianHrt/g, 'Rathian Heart ')
    .replace(/RathianHeart/g, 'Rathian Heart ')
    .replace(/Rthlos\s*Soul/gi, 'Rathalos Soul ')
    .replace(/RthalosSoul/gi, 'Rathalos Soul ')
    .replace(/RathalosSoul/g, 'Rathalos Soul ')
    .replace(/RathSoul/g, 'Rathalos Soul ')
    .replace(/HuntingSoulT-Shirt/gi, 'Hunting Soul T-Shirt ')
    .replace(/SilverSol/g, 'Silver Sol ')
    .replace(/GoldenMoon/g, 'Golden Moon ')
    .replace(/DarkAkantor/g, 'Dark Akantor ')
    .replace(/DarkUkanlos/g, 'Dark Ukanlos ')
    .replace(/WhiteFatalis/g, 'White Fatalis ')
    .replace(/DeathStench/g, 'Death Stench ')
    .replace(/Death Stench\s+Soul/gi, 'Death Stench ')
    .replace(/SupremeMizuha/g, 'Supreme Mizuha ')
    .replace(/Suprme|Suprm/g, 'Supreme ')
    .replace(
      /Dragonhead|Dragonhide|Dragonskin|Dragonface|Dragonclaw|Dragonfist|Dragonfeet|Dragonlegs/g,
      (m) => `Dragon ${m.slice(6)} `
    )
    .replace(/BlackBelt/g, 'Black Belt ')
    .replace(/GuardianSprit|GuardianSpirit|GuardianSprt|GuardSpr/g, 'Guardian Spirit ')
    .replace(/BlGuildGuard|BluGuildGuard|BlueGuildGuard|Blue\s+Guild\s*Guard/gi, 'Blue GuildGuard ')
    .replace(/RdGuildGuard|RedGuildGuard|Red\s+Guild\s*Guard/gi, 'Red Guild Guard ')
    .replace(/MelahoaFlowerJacket/g, 'Melahoa ')
    .replace(/UltimateIndra/g, 'Ultimate Indra ')
    .replace(/AurorosGauntlets|AurorosGauntlet/g, 'Auroros ')
    .replace(/BorealsGauntlets|BorealisGauntlet/g, 'Borealis ')
    .replace(/GenesisHeadpiece/g, 'Genesis ')
    .replace(/^Chakra\s*(Piercing|Necklace|Bracelet|Tasset|Anklet)$/i, 'Chakra')
    .replace(
      /([a-z])(Helm|Cap|Hood|Gills|Mail|Vest|Vise|Cover|Scale|Scales|Plate|Vambraces|Vmbrces|Guards|Sleeves|Embrace|Sucker|Tasset|Coil|Coat|Wind Wrap|Fin|Greaves|Leggings|Lggings|Pants|Boots|Bts|Shank|Hessian|Taproot|Trunk|Bloom|Hoop|Mask|Apron|Suit|Hands|Feet|Caput|Testa|Petto|Mano|Anca|Gamba|Glare|Snarl|Cista|Grip|Cocoon|Crus|Crown|Hide|Skin|Spine|Claw|Fist|Aegis|Cincture|LegWrap|Raiment|Kote|Obi|Socks|Tricorne|Piercng|Gloves|Head|Face|Legs|Camise|Trousers|Soul|Husk)/g,
      '$1 $2'
    )
    .replace(/([a-z])(X|Z|S|U|Shin|Goku|Haku|Ten)$/g, '$1 $2');

  const cleaned = expanded
    .replace(/\bBlack Belt\b/gi, '__BLACK_BELT__')
    .replace(
      /\b(Helm|Cap|Hood|Gills|Mail|Vest|Vise|Cover|Scale|Scales|Plate|Vambraces|Vmbrces|Guards|Sleeves|Embrace|Sucker|Tasset|Coil|Coat|Wind Wrap|Fin|Greaves|Leggings|Lggings|Pants|Boots|Bts|Shank|Hessian|Taproot|Trunk|Bloom|Hoop|Mask|Sash|Belt|Braces|Haori|Hakama|Hair-Tie|Hair Tie|Wrap|Shorts|Jacket|Skirt|Shoes|Head|Face|Body|Arms|Waist|Legs|Horn|Longarms|Armor|Apron|Suit|Hands|Feet|Caput|Testa|Petto|Mano|Anca|Gamba|Glare|Snarl|Cista|Grip|Cocoon|Crus|Crown|Hide|Skin|Spine|Claw|Fist|Fangs|Aegis|Cincture|Brain|Muscle|Bowels|Heel|Branch|Roots|Flower Hat|Flower|Crest|Leg|Kote|Obi|Mittens|Frills|Kilt|Tights|Stockings|Gloves|Feather|Beret|Glasses|Hat|Tricorne|Piercng|Roger|Raiment|Socks|Necklace|Bracelet|Anklet|Torso|Gauntlets|Gauntlet|Headpiece|Breastplate|Hip|Camise|Trousers|Husk)\b/gi,
      ''
    )
    .replace(/__BLACK_BELT__/g, 'Black Belt')
    .replace(/\s+/g, ' ')
    .trim();

  // Separate same-rarity dual-setup sets so BM/Gunnery and Gunner/Wide-Area pieces never mix
  if (cleaned === 'Guardian' || cleaned === 'Guardian U') {
    if (/\b(Mask|Vest|Guards|Coat|Pants)\b/i.test(expanded)) {
      return `${cleaned} (Wide-Area)`;
    }
    if (/\b(Helm|Suit|Vambraces|Coil|Boots)\b/i.test(expanded)) {
      return `${cleaned} (Gunnery)`;
    }
  }
  if (cleaned === 'Guild Knight') {
    if (/\b(Mask|Vest|Sleeves|Kilt|Tights)\b/i.test(expanded)) {
      return 'Guild Knight (Gunner)';
    }
  }
  if (cleaned === 'Blue GuildGuard') {
    if (/\b(Mask|Piercng|Vest|Sleeves|Coat|Tights)\b/i.test(expanded)) {
      return 'Blue GuildGuard (Gunner)';
    }
  }
  if (cleaned === 'Red Guild Guard') {
    if (/\b(Mask|Piercng|Vest|Sleeves|Coat|Tights)\b/i.test(expanded)) {
      return 'Red Guild Guard (Gunner)';
    }
  }

  return cleaned || pieceName;
}

const HEAD_ROLE_CACHE = new WeakMap<
  ArmorPiece[],
  Map<string, 'blademaster' | 'gunner' | 'both'>
>();

function buildHeadRoleMap(
  catalog: ArmorPiece[]
): Map<string, 'blademaster' | 'gunner' | 'both'> {
  const existing = HEAD_ROLE_CACHE.get(catalog);
  if (existing) return existing;

  const byFam = new Map<string, ArmorPiece[]>();
  for (const p of catalog) {
    const fam = extractArmorFamilyName(p.name);
    let arr = byFam.get(fam);
    if (!arr) {
      arr = [];
      byFam.set(fam, arr);
    }
    arr.push(p);
  }

  const roleMap = new Map<string, 'blademaster' | 'gunner' | 'both'>();
  for (const p of catalog) {
    if (p.slot !== 'head') continue;
    if (p.hunterClass !== 'both') {
      roleMap.set(p.id, p.hunterClass);
      continue;
    }

    const fam = extractArmorFamilyName(p.name);
    const pcs = byFam.get(fam) || [];
    const body = pcs.filter((x) => x.slot !== 'head');
    const heads = pcs.filter((x) => x.slot === 'head');
    const hasB = body.some((x) => x.hunterClass === 'blademaster');
    const hasG = body.some((x) => x.hunterClass === 'gunner');
    const hasBothBody = body.some((x) => x.hunterClass === 'both');

    let role: 'blademaster' | 'gunner' | 'both' = 'both';
    if (heads.length >= 2) {
      const defs = heads.map((h) => h.defense);
      const maxDef = Math.max(...defs);
      const minDef = Math.min(...defs);
      if (maxDef >= minDef * 1.25) {
        if (hasBothBody && /\bMask\b/i.test(p.name)) {
          role = 'both';
        } else if (p.defense <= maxDef * 0.76) {
          role = 'gunner';
        } else {
          role = 'blademaster';
        }
      } else if (hasB && !hasG && !hasBothBody) {
        role = 'blademaster';
      } else if (hasG && !hasB && !hasBothBody) {
        role = 'gunner';
      }
    } else if (hasB && !hasG && !hasBothBody) {
      role = 'blademaster';
    } else if (hasG && !hasB && !hasBothBody) {
      role = 'gunner';
    }

    roleMap.set(p.id, role);
  }

  HEAD_ROLE_CACHE.set(catalog, roleMap);
  return roleMap;
}

/**
 * Identify whether an armor piece (including `BG` headpieces) belongs to the
 * Blademaster armor set, Gunner armor set, or a true Shared `BG` / Level-2 armor set.
 */
export function getArmorPieceClassRole(
  piece: ArmorPiece,
  catalog: ArmorPiece[] = ARMOR_PIECES
): 'blademaster' | 'gunner' | 'both' {
  if (piece.hunterClass !== 'both') {
    return piece.hunterClass;
  }
  let hasPosBm = false;
  let hasPosGun = false;
  for (const [sk, pts] of Object.entries(piece.skills)) {
    if (pts <= 0) continue;
    if (BLADEMASTER_ONLY_SKILLS.has(sk)) hasPosBm = true;
    if (GUNNER_ONLY_SKILLS.has(sk)) hasPosGun = true;
  }
  if (hasPosBm && !hasPosGun) return 'blademaster';
  if (hasPosGun && !hasPosBm) return 'gunner';

  if (piece.slot !== 'head') {
    return piece.hunterClass;
  }
  const map = buildHeadRoleMap(catalog);
  return map.get(piece.id) ?? buildHeadRoleMap(ARMOR_PIECES).get(piece.id) ?? 'both';
}

export interface SeparatedArmorCounts {
  total: number;
  blademasterTotal: number;
  blademasterHeads: number;
  blademasterBody: number;
  gunnerTotal: number;
  gunnerHeads: number;
  gunnerBody: number;
  sharedBgTotal: number;
  sharedBgHeads: number;
  sharedBgBody: number;
}

export function getSeparatedArmorCounts(catalog: ArmorPiece[]): SeparatedArmorCounts {
  let blademasterHeads = 0;
  let blademasterBody = 0;
  let gunnerHeads = 0;
  let gunnerBody = 0;
  let sharedBgHeads = 0;
  let sharedBgBody = 0;

  for (const p of catalog) {
    const role = getArmorPieceClassRole(p, catalog);
    if (role === 'blademaster') {
      if (p.slot === 'head') blademasterHeads += 1;
      else blademasterBody += 1;
    } else if (role === 'gunner') {
      if (p.slot === 'head') gunnerHeads += 1;
      else gunnerBody += 1;
    } else {
      if (p.slot === 'head') sharedBgHeads += 1;
      else sharedBgBody += 1;
    }
  }

  return {
    total: catalog.length,
    blademasterTotal: blademasterHeads + blademasterBody,
    blademasterHeads,
    blademasterBody,
    gunnerTotal: gunnerHeads + gunnerBody,
    gunnerHeads,
    gunnerBody,
    sharedBgTotal: sharedBgHeads + sharedBgBody,
    sharedBgHeads,
    sharedBgBody,
  };
}

export const SPECIAL_SOLO_10_QUERY = '__special_solo_10__';
export const SPECIAL_SOLO_LT10_QUERY = '__special_solo_lt10__';
export const SPECIAL_PARTIAL_LT4_QUERY = '__special_partial_lt4__';
export const SPECIAL_ALL_PIERCINGS_QUERY = '__special_all_piercings__';

export function isPiercingOrHeadSoloPiece(piece: ArmorPiece): boolean {
  if (piece.slot !== 'head' || piece.torsoInc) return false;
  if (/piercing/i.test(piece.name)) return true;
  if (/^(Garuga Mask|Chaoshroom|Bullfango Mask|Felyne Mask)$/i.test(piece.name.trim())) {
    return true;
  }
  return false;
}

export function isSoloTenPointPiece(piece: ArmorPiece): boolean {
  return Object.values(piece.skills).some((pts) => pts >= 10);
}

export function isSoloLtTenSpecialPiece(
  piece: ArmorPiece,
  familyCounts?: Map<string, number>
): boolean {
  if (isSoloTenPointPiece(piece)) return false;
  if (piece.torsoInc) return true;
  if (isPiercingOrHeadSoloPiece(piece)) return true;
  const fam = extractArmorFamilyName(piece.name);
  const count = familyCounts?.get(fam) ?? 0;
  const hasPositiveSkill = Object.values(piece.skills).some((pts) => pts > 0);
  if (count === 1 && hasPositiveSkill) return true;
  if (
    hasPositiveSkill &&
    /\b(Piercing|Glasses|Shades|Feather|Hair Tie|Hair-Tie|Brain|Soul|Testa|Caput)\b/i.test(
      piece.name
    ) &&
    count <= 2
  ) {
    return true;
  }
  return false;
}

export function resolveArmorFamilyAlias(query: string): string {
  const q = query.trim();
  if (!q || q.toLowerCase() === 'any') return 'any';
  const low = q.toLowerCase();
  if (low === 'azure rathalos z' || low === 'azure rath z') return 'Rathalos Soul Z';
  if (low === 'azure rathalos u' || low === 'azure rath u') return 'Rathalos Soul U';
  if (low === 'azure rathalos' || low === 'azure rath') return 'Rathalos Soul';
  return q;
}

export function doesPieceMatchFamilyQuery(pieceName: string, familyQuery: string): boolean {
  const resolved = resolveArmorFamilyAlias(familyQuery);
  if (resolved === 'any') return true;
  if (pieceName.trim().toLowerCase() === resolved.toLowerCase()) return true;
  const pieceFamily = extractArmorFamilyName(pieceName);
  return pieceFamily.toLowerCase() === resolved.toLowerCase();
}

export function doesArmorPieceMatchQuery(
  piece: ArmorPiece,
  query: string,
  familyCounts?: Map<string, number>
): boolean {
  if (!query || query === 'any') return true;
  if (query === SPECIAL_ALL_PIERCINGS_QUERY) return isPiercingOrHeadSoloPiece(piece);
  if (query === SPECIAL_SOLO_10_QUERY) return isSoloTenPointPiece(piece);
  if (query === SPECIAL_SOLO_LT10_QUERY) return isSoloLtTenSpecialPiece(piece, familyCounts);
  if (query === SPECIAL_PARTIAL_LT4_QUERY) {
    const fam = extractArmorFamilyName(piece.name);
    const count = familyCounts?.get(fam) ?? 99;
    return count >= 2 && count < 4;
  }
  return doesPieceMatchFamilyQuery(piece.name, query);
}

export type ArmorRankTier = 0 | 1 | 2 | 3;

/**
 * Tier order requested by hunter:
 * 0 = G-Rank Z / X
 * 1 = Other G-Rank (G / Shin / Sky / Heaven / Elder G)
 * 2 = High Rank S / U
 * 3 = Low Rank
 */
export function getArmorRankTier(
  name: string,
  rank?: ArmorRank,
  rarity?: number
): ArmorRankTier {
  const trimmed = name.trim();
  const isZX = /(^|[\s(])[XZ]($|[\s)])|[a-z][XZ]$/.test(trimmed);
  const isSU = /(^|[\s(])[SU]($|[\s)])|[a-z][SU]$/.test(trimmed);

  if (isZX) return 0;
  if (isSU) return 2;

  if (rank === 'g' || (rank === undefined && rarity !== undefined && rarity >= 8)) {
    return 1;
  }
  if (rank === 'high' || (rank === undefined && rarity !== undefined && rarity >= 5)) {
    return 2;
  }
  if (rank === 'low' || (rarity !== undefined && rarity <= 4)) {
    return 3;
  }
  return 3;
}

export function getArmorRankTierLabel(tier: ArmorRankTier): string {
  if (tier === 0) return 'G · Z/X';
  if (tier === 1) return 'G-Rank';
  if (tier === 2) return 'HR · S/U';
  return 'Low Rank';
}

export function compareArmorPiecesByTierAlpha(a: ArmorPiece, b: ArmorPiece): number {
  const ta = getArmorRankTier(a.name, a.rank, a.rarity);
  const tb = getArmorRankTier(b.name, b.rank, b.rarity);
  if (ta !== tb) return ta - tb;
  return a.name.localeCompare(b.name);
}

export interface ArmorFamilyCatalogOption {
  family: string;
  displayName: string;
  pieceCount: number;
  positiveSkills: string[];
  sampleSlots: ArmorSlot[];
  rankTier: ArmorRankTier;
  rankTierLabel: string;
  minRarity: number;
  maxRarity: number;
  rarityLabel: string;
  ranks: ArmorRank[];
  rankBadge: string;
}

function formatRankBadge(ranks: Set<ArmorRank>): string {
  const ordered: string[] = [];
  if (ranks.has('g')) ordered.push('G');
  if (ranks.has('high')) ordered.push('HR');
  if (ranks.has('low')) ordered.push('LR');
  return ordered.join('/') || 'HR';
}

function formatRarityLabel(minRarity: number, maxRarity: number): string {
  return minRarity === maxRarity ? `R${minRarity}` : `R${minRarity}–${maxRarity}`;
}

export function getArmorFamiliesForPool(
  armorCatalog: ArmorPiece[],
  hunterClass: 'blademaster' | 'gunner',
  allowedRanks: ArmorRank[]
): ArmorFamilyCatalogOption[] {
  const map = new Map<
    string,
    {
      count: number;
      skills: Set<string>;
      slots: Set<ArmorSlot>;
      bestTier: ArmorRankTier;
      minRarity: number;
      maxRarity: number;
      ranks: Set<ArmorRank>;
    }
  >();

  const seenPoolSig = new Set<string>();
  for (const p of armorCatalog) {
    if (UNOBTAINABLE_DUMMY_IDS.has(p.id)) continue;
    if (!isPieceAllowedForClass(p, hunterClass)) continue;
    if (!allowedRanks.includes(p.rank)) continue;
    const suit = evaluatePieceClassSuitability(p, hunterClass, armorCatalog);
    if (suit.isNoGood || (p.slot === 'head' && suit.isOppositeRole)) continue;
    const sig = `${p.slot}|${p.name}|${p.hunterClass}|${p.rank}|${p.defense}|${p.slots}`;
    if (seenPoolSig.has(sig)) continue;
    seenPoolSig.add(sig);

    const fam = extractArmorFamilyName(p.name);
    const tier = getArmorRankTier(p.name, p.rank, p.rarity);
    let entry = map.get(fam);
    if (!entry) {
      entry = {
        count: 0,
        skills: new Set(),
        slots: new Set(),
        bestTier: tier,
        minRarity: p.rarity,
        maxRarity: p.rarity,
        ranks: new Set(),
      };
      map.set(fam, entry);
    }
    entry.count += 1;
    entry.slots.add(p.slot);
    entry.ranks.add(p.rank);
    if (p.rarity < entry.minRarity) entry.minRarity = p.rarity;
    if (p.rarity > entry.maxRarity) entry.maxRarity = p.rarity;
    if (tier < entry.bestTier) entry.bestTier = tier;
    for (const [sk, pts] of Object.entries(p.skills)) {
      if (pts > 0 && isSkillAllowedForClass(sk, hunterClass)) entry.skills.add(sk);
    }
  }

  return Array.from(map.entries())
    .filter(([, v]) => v.count >= 2 && v.skills.size > 0)
    .map(([family, v]) => {
      let displayName = family;
      if (family === 'Rathalos Soul Z') displayName = 'Azure Rathalos Z (Rathalos Soul Z)';
      else if (family === 'Rathalos Soul U') displayName = 'Azure Rathalos U (Rathalos Soul U)';
      else if (family === 'Rathalos Soul') displayName = 'Azure Rathalos (Rathalos Soul)';

      const finalTier = v.bestTier;
      const ranksArr = Array.from(v.ranks);

      return {
        family,
        displayName,
        pieceCount: v.count,
        positiveSkills: Array.from(v.skills),
        sampleSlots: Array.from(v.slots),
        rankTier: finalTier,
        rankTierLabel: getArmorRankTierLabel(finalTier),
        minRarity: v.minRarity,
        maxRarity: v.maxRarity,
        rarityLabel: formatRarityLabel(v.minRarity, v.maxRarity),
        ranks: ranksArr,
        rankBadge: formatRankBadge(v.ranks),
      };
    })
    .sort((a, b) => {
      if (a.rankTier !== b.rankTier) return a.rankTier - b.rankTier;
      return a.displayName.localeCompare(b.displayName);
    });
}

export interface SpecialPieceChoiceItem {
  query: string;
  label: string;
  category: 'solo-10' | 'solo-lt10' | 'partial-lt4';
  slot: ArmorSlot | 'multi';
  slotsCovered: ArmorSlot[];
  pieceCount: number;
  rank: ArmorRank;
  minRarity: number;
  maxRarity: number;
  rarityLabel: string;
  rankTier: ArmorRankTier;
  rankTierLabel: string;
  positiveSkills: string[];
}

export function buildPoolFamilyCounts(
  armorCatalog: ArmorPiece[],
  hunterClass: 'blademaster' | 'gunner',
  allowedRanks: ArmorRank[]
): Map<string, number> {
  const counts = new Map<string, number>();
  const seenPoolSig = new Set<string>();
  for (const p of armorCatalog) {
    if (UNOBTAINABLE_DUMMY_IDS.has(p.id)) continue;
    if (!isPieceAllowedForClass(p, hunterClass)) continue;
    if (!allowedRanks.includes(p.rank)) continue;
    const suit = evaluatePieceClassSuitability(p, hunterClass, armorCatalog);
    if (suit.isNoGood || (p.slot === 'head' && suit.isOppositeRole)) continue;
    const sig = `${p.slot}|${p.name}|${p.hunterClass}|${p.rank}|${p.defense}|${p.slots}`;
    if (seenPoolSig.has(sig)) continue;
    seenPoolSig.add(sig);
    const fam = extractArmorFamilyName(p.name);
    counts.set(fam, (counts.get(fam) || 0) + 1);
  }
  return counts;
}

export function getSpecialChoicesForPool(
  armorCatalog: ArmorPiece[],
  hunterClass: 'blademaster' | 'gunner',
  allowedRanks: ArmorRank[]
): SpecialPieceChoiceItem[] {
  const eligible = armorCatalog.filter(
    (p) =>
      !UNOBTAINABLE_DUMMY_IDS.has(p.id) &&
      isPieceAllowedForClass(p, hunterClass) &&
      allowedRanks.includes(p.rank) &&
      !evaluatePieceClassSuitability(p, hunterClass, armorCatalog).isNoGood
  );
  const famCounts = buildPoolFamilyCounts(armorCatalog, hunterClass, allowedRanks);
  const items: SpecialPieceChoiceItem[] = [];
  const seenQueries = new Set<string>();

  // 1. Solo >= 10 pieces & Solo < 10 special pieces (Skull Face, Garuga Mask, Piercings, Torso Inc)
  for (const p of eligible) {
    const isTen = isSoloTenPointPiece(p);
    const isLtTen = isSoloLtTenSpecialPiece(p, famCounts);
    if (!isTen && !isLtTen) continue;
    if (seenQueries.has(p.name)) continue;
    seenQueries.add(p.name);

    const tier = getArmorRankTier(p.name, p.rank);
    const pos = Object.entries(p.skills)
      .filter(([, v]) => v > 0)
      .map(([k]) => k);

    items.push({
      query: p.name,
      label: isTen
        ? `${p.name} (+10 Solo)`
        : p.torsoInc
        ? `${p.name} (Torso Inc)`
        : `${p.name} (<10 Solo)`,
      category: isTen ? 'solo-10' : 'solo-lt10',
      slot: p.slot,
      slotsCovered: [p.slot],
      pieceCount: 1,
      rank: p.rank,
      minRarity: p.rarity,
      maxRarity: p.rarity,
      rarityLabel: formatRarityLabel(p.rarity, p.rarity),
      rankTier: tier,
      rankTierLabel: getArmorRankTierLabel(tier),
      positiveSkills: pos,
    });
  }

  // 2. Partial armor sets with < 4 pieces in this pool (e.g. Bistro, Bistro U, Guardian Spirit)
  const partialByFam = new Map<string, ArmorPiece[]>();
  for (const p of eligible) {
    const fam = extractArmorFamilyName(p.name);
    const cnt = famCounts.get(fam) || 0;
    if (cnt >= 2 && cnt < 4) {
      if (!partialByFam.has(fam)) partialByFam.set(fam, []);
      partialByFam.get(fam)!.push(p);
    }
  }
  for (const [fam, pcs] of partialByFam.entries()) {
    if (seenQueries.has(fam)) continue;
    seenQueries.add(fam);
    const bestTier = Math.min(...pcs.map((p) => getArmorRankTier(p.name, p.rank))) as ArmorRankTier;
    const minRarity = Math.min(...pcs.map((p) => p.rarity));
    const maxRarity = Math.max(...pcs.map((p) => p.rarity));
    const rank: ArmorRank = pcs.some((p) => p.rank === 'g')
      ? 'g'
      : pcs.some((p) => p.rank === 'high')
      ? 'high'
      : 'low';
    const pos = Array.from(
      new Set(pcs.flatMap((p) => Object.entries(p.skills).filter(([, v]) => v > 0).map(([k]) => k)))
    );
    const slotsCovered = Array.from(new Set(pcs.map((p) => p.slot)));
    items.push({
      query: fam,
      label: `${fam} (${pcs.length} pcs)`,
      category: 'partial-lt4',
      slot: slotsCovered.length === 1 ? slotsCovered[0] : 'multi',
      slotsCovered,
      pieceCount: pcs.length,
      rank,
      minRarity,
      maxRarity,
      rarityLabel: formatRarityLabel(minRarity, maxRarity),
      rankTier: bestTier,
      rankTierLabel: getArmorRankTierLabel(bestTier),
      positiveSkills: pos,
    });
  }

  const rankOrder: Record<ArmorRank, number> = { g: 0, high: 1, low: 2 };
  return items.sort((a, b) => {
    if (rankOrder[a.rank] !== rankOrder[b.rank]) return rankOrder[a.rank] - rankOrder[b.rank];
    return a.label.localeCompare(b.label);
  });
}

export interface PiercingAndIncompleteCatalog {
  piercings: SpecialPieceChoiceItem[];
  incompleteSets: SpecialPieceChoiceItem[];
}

/**
 * Dedicated Bar 4 catalog: Head Piercings & Head Solos (non-stackable 1-head-slot items)
 * + Incomplete Sets (<4 distinct armor pieces in pool).
 */
export function getPiercingAndIncompleteChoicesForPool(
  armorCatalog: ArmorPiece[],
  hunterClass: 'blademaster' | 'gunner',
  allowedRanks: ArmorRank[]
): PiercingAndIncompleteCatalog {
  const all = getSpecialChoicesForPool(armorCatalog, hunterClass, allowedRanks);
  const eligible = armorCatalog.filter(
    (p) =>
      !UNOBTAINABLE_DUMMY_IDS.has(p.id) &&
      isPieceAllowedForClass(p, hunterClass) &&
      allowedRanks.includes(p.rank)
  );
  const pieceByName = new Map<string, ArmorPiece>();
  for (const p of eligible) {
    if (!pieceByName.has(p.name)) pieceByName.set(p.name, p);
  }

  const piercings = all.filter((item) => {
    if (item.category === 'partial-lt4') return false;
    const p = pieceByName.get(item.query);
    return p ? isPiercingOrHeadSoloPiece(p) : false;
  });

  const incompleteSets = all.filter(
    (item) =>
      item.category === 'partial-lt4' ||
      (item.category === 'solo-lt10' && Boolean(pieceByName.get(item.query)?.torsoInc))
  );

  return { piercings, incompleteSets };
}

export interface OptimizeSetOptions {
  hunterClass?: 'blademaster' | 'gunner';
  weaponSlots: 0 | 1 | 2 | 3;
  targets: { skillId: string; points: number }[];
  allowPointOvershoot?: boolean;
  preferredFamilies?: string[];
  avoidSkillsInPreferred?: Record<string, string[]>;
  poolFamilyCounts?: Map<string, number>;
  armorCatalogRef?: ArmorPiece[];
  lockedPieces?: Partial<Record<ArmorSlot, string>>;
  tightNonWeapon?: boolean;
  rarityPriorityMode?: 'scaling' | 'lavish';
  strictPreferredFamilies?: boolean;
  excludeSpecialAndPiercing?: boolean;
  requiredSpecialQueries?: string[];
  maxDistinctFamilies?: number;
  randomSeed?: number;
  /** Optional Gunner sub-filter: 'all' | 'bowgun' | 'bow' */
  gunnerWeaponMode?: GunnerWeaponMode;
  /** Optional user-excluded skill IDs (skipped in auto-fill, RNG, leftover scoring & open-slot suggestions) */
  excludedSkillIds?: readonly string[];
}

export interface SearchSetsOptions extends OptimizeSetOptions {
  hunterClass: 'blademaster' | 'gunner';
  allowedRanks: ArmorRank[];
  minRarity: number;
  maxRarity: number;
  maxUnusedSlots: number;
  lockedPieces: Partial<Record<ArmorSlot, string>>;
  maxResults?: number;
  maxEvals?: number;
  flexibleBudget?: boolean;
  extendedTime?: boolean;
  prioritizeSameSkillPoints?: boolean;
  allowOppositeClassHead?: boolean;
  /** Keep only compound/mixed armor sets (>=2 distinct armor families) */
  compoundOnly?: boolean;
}

function createSeededRng(seed: number): () => number {
  let t = (seed >>> 0) || 1;
  return () => {
    t += 0x6d2b79f5;
    let x = Math.imul(t ^ (t >>> 15), 1 | t);
    x ^= x + Math.imul(x ^ (x >>> 7), 61 | x);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

function seededShuffle<T>(arr: T[], rng: () => number): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

function hashStringSeed(str: string, baseSeed: number): number {
  let h = baseSeed ^ 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export interface SearchGenerationStats {
  checkedSets: number;
  evalBudget: number;
  totalViableSets: number;
  viableRatePct: number;
  returnedSets: number;
  exactFitSets: number;
  tightFitSets: number;
  extraActiveSets: number;
  avgActiveSkills: number;
  avgUnbuildablePts: number;
  avgUnusedSlots: number;
  avgSlotEfficiency: number;
  multiPointDecoPct: number;
  avgInnatePoints: number;
}

export interface SearchProgress {
  phase: 'scanning' | 'optimizing';
  progress: number; // 0..1
  evaluated: number;
  estimatedTotal: number;
  foundCount: number;
  elapsedMs: number;
  etaMs: number;
  stats?: SearchGenerationStats;
}

/**
 * Compute base armor skill points and Torso Inc multiplier for a 5-piece loadout.
 */
export function computeBaseArmorStats(pieces: Record<ArmorSlot, ArmorPiece>) {
  let torsoIncCount = 0;
  for (const slot of ['head', 'arms', 'waist', 'legs'] as ArmorSlot[]) {
    if (pieces[slot]?.torsoInc) {
      torsoIncCount += 1;
    }
  }
  const torsoIncMultiplier = 1 + torsoIncCount;

  const basePoints: Record<string, number> = {};
  let totalDefense = 0;
  const resistances = { fire: 0, water: 0, thunder: 0, ice: 0, dragon: 0 };

  for (const slot of ARMOR_SLOTS) {
    const piece = pieces[slot];
    if (!piece) continue;
    totalDefense += piece.defense;
    resistances.fire += piece.resistances.fire;
    resistances.water += piece.resistances.water;
    resistances.thunder += piece.resistances.thunder;
    resistances.ice += piece.resistances.ice;
    resistances.dragon += piece.resistances.dragon;

    const mult = slot === 'chest' ? torsoIncMultiplier : 1;
    for (const [skillId, pts] of Object.entries(piece.skills)) {
      basePoints[skillId] = (basePoints[skillId] || 0) + pts * mult;
    }
  }

  return { torsoIncMultiplier, basePoints, totalDefense, resistances };
}

/**
 * Evaluate active positive and negative skills from a final skill-points dictionary.
 */
export function evaluateSkillPoints(
  finalPoints: Record<string, number>,
  targets: { skillId: string; points: number }[] = []
): { activated: ActivatedSkillResult[]; negative: ActivatedSkillResult[] } {
  const targetMap = new Map(targets.map((t) => [t.skillId, t.points]));
  const activated: ActivatedSkillResult[] = [];
  const negative: ActivatedSkillResult[] = [];

  for (const [skillId, pts] of Object.entries(finalPoints)) {
    const def = SKILL_MAP[skillId];
    if (!def) continue;

    if (pts >= 10) {
      const posThresholds = def.thresholds
        .filter((t) => !t.isNegative && t.points <= pts)
        .sort((a, b) => b.points - a.points);
      if (posThresholds.length > 0) {
        const best = posThresholds[0];
        const targetPts = targetMap.get(skillId) ?? null;
        // If a skill upgraded past targetPts into a higher active tier (e.g. 10 -> 15 or 20),
        // only points strictly past `best.points` count as wasted overshoot.
        const effectiveThreshold =
          targetPts !== null ? Math.max(targetPts, best.points) : best.points;
        activated.push({
          skillId,
          skillName: def.name,
          points: pts,
          activeLabel: best.label,
          targetPoints: targetPts,
          isNegative: false,
          overshoot: Math.max(0, pts - effectiveThreshold),
        });
      }
    } else if (pts <= -10) {
      const negThresholds = def.thresholds
        .filter((t) => t.isNegative && t.points >= pts)
        .sort((a, b) => a.points - b.points);
      if (negThresholds.length > 0) {
        const worst = negThresholds[0];
        negative.push({
          skillId,
          skillName: def.name,
          points: pts,
          activeLabel: worst.label,
          targetPoints: null,
          isNegative: true,
          overshoot: 0,
        });
      }
    }
  }

  activated.sort((a, b) => {
    const aIsTarget = a.targetPoints !== null ? 0 : 1;
    const bIsTarget = b.targetPoints !== null ? 0 : 1;
    if (aIsTarget !== bIsTarget) return aIsTarget - bIsTarget;
    return b.points - a.points;
  });

  return { activated, negative };
}

function normalizeLinearPlacements(
  placements: SlottedDecoration[],
  initialContainers: Record<ContainerName, number>,
  torsoIncMultiplier: number
): SlottedDecoration[] {
  if (placements.length <= 1) return placements;

  // Group placements by container, keeping weapon separate and keeping chest fixed when Torso Inc is active
  const byContainer: Record<ContainerName, SlottedDecoration[]> = {
    head: [],
    chest: [],
    arms: [],
    waist: [],
    legs: [],
    weapon: [],
  };
  for (const p of placements) {
    byContainer[p.container].push(p);
  }

  const swappableSlots: ArmorSlot[] =
    torsoIncMultiplier > 1
      ? ['head', 'arms', 'waist', 'legs']
      : ['head', 'chest', 'arms', 'waist', 'legs'];

  // Sort placements within each container deterministically (largest slot -> highest pts -> deco name)
  const sortBundle = (arr: SlottedDecoration[]) =>
    arr.sort(
      (a, b) =>
        b.decoration.slotsRequired - a.decoration.slotsRequired ||
        b.effectivePoints - a.effectivePoints ||
        a.decoration.name.localeCompare(b.decoration.name)
    );
  for (const c of ALL_CONTAINERS) {
    sortBundle(byContainer[c]);
  }

  // Group swappable armor slots that share identical total slot capacity (e.g. multiple 2s or 3s pieces)
  // and assign decoration bundles linearly Head -> Chest -> Arms -> Waist -> Legs so Atk/Guard swaps never occur.
  const byCapacity = new Map<number, ArmorSlot[]>();
  for (const slot of swappableSlots) {
    const cap = initialContainers[slot];
    if (cap <= 0) continue;
    const list = byCapacity.get(cap);
    if (list) list.push(slot);
    else byCapacity.set(cap, [slot]);
  }

  for (const groupSlots of byCapacity.values()) {
    if (groupSlots.length <= 1) continue;
    const bundles = groupSlots.map((slot) => byContainer[slot]);
    bundles.sort((a, b) => {
      const usedA = a.reduce((s, d) => s + d.decoration.slotsRequired, 0);
      const usedB = b.reduce((s, d) => s + d.decoration.slotsRequired, 0);
      if (usedB !== usedA) return usedB - usedA;
      const ptsA = a.reduce((s, d) => s + d.effectivePoints, 0);
      const ptsB = b.reduce((s, d) => s + d.effectivePoints, 0);
      if (ptsB !== ptsA) return ptsB - ptsA;
      const sigA = a.map((d) => `${d.decoration.id}:${d.decoration.name}`).join('|');
      const sigB = b.map((d) => `${d.decoration.id}:${d.decoration.name}`).join('|');
      return sigA.localeCompare(sigB);
    });
    groupSlots.forEach((slot, idx) => {
      byContainer[slot] = bundles[idx].map((item) => ({
        ...item,
        container: slot,
      }));
    });
  }

  const normalized: SlottedDecoration[] = [];
  for (const container of ALL_CONTAINERS) {
    for (const p of byContainer[container]) {
      normalized.push(p);
    }
  }
  return normalized;
}

/**
 * Repacks armor decorations (keeping weapon separate and chest fixed when Torso Inc is active)
 * into discrete armor containers to lexicographically maximize intact large open containers
 * (e.g. [3,2,2,2,2] with [2,2,2,2,1] packs 2+1 into 3s leaving an intact 2s open instead of [1,1]).
 */
function compactPlacementsPreserveContainers(
  placements: SlottedDecoration[],
  initialContainers: Record<ContainerName, number>,
  torsoIncMultiplier: number,
  includeWeapon = false
): { placements: SlottedDecoration[]; remainingContainers: Record<ContainerName, number> } {
  if (placements.length === 0) {
    return { placements, remainingContainers: { ...initialContainers } };
  }

  const lockedSlots = new Set<ContainerName>(
    includeWeapon
      ? torsoIncMultiplier > 1
        ? ['chest']
        : []
      : torsoIncMultiplier > 1
      ? ['chest', 'weapon']
      : ['weapon']
  );
  const allCandidateSlots: ContainerName[] = includeWeapon
    ? [...ARMOR_SLOTS, 'weapon']
    : [...ARMOR_SLOTS];
  const slotsToPack = allCandidateSlots.filter(
    (s) => !lockedSlots.has(s) && initialContainers[s] > 0
  );
  const weaponPackIdx = slotsToPack.indexOf('weapon');

  const lockedPlacements: SlottedDecoration[] = [];
  const packPlacements: SlottedDecoration[] = [];

  for (const p of placements) {
    if (lockedSlots.has(p.container)) {
      lockedPlacements.push(p);
    } else {
      packPlacements.push(p);
    }
  }

  if (packPlacements.length === 0 || slotsToPack.length <= 1) {
    const remainingContainers: Record<ContainerName, number> = { ...initialContainers };
    for (const p of placements) {
      remainingContainers[p.container] = Math.max(
        0,
        remainingContainers[p.container] - p.decoration.slotsRequired
      );
    }
    return { placements, remainingContainers };
  }

  const items = [...packPlacements].sort(
    (a, b) => b.decoration.slotsRequired - a.decoration.slotsRequired
  );
  const caps = slotsToPack.map((s) => initialContainers[s]);
  const rem = [...caps];
  const assigned: number[] = new Array(items.length).fill(0);
  let bestAssigned: number[] | null = null;
  let bestVec: number[] | null = null;
  let bestWeaponRem = -1;
  let steps = 0;
  const MAX_COMPACT_STEPS = includeWeapon ? 720 : 420;

  const isBetterVec = (a: number[], b: number[]): boolean => {
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== b[i]) return a[i] > b[i];
    }
    return false;
  };
  const isSameVec = (a: number[], b: number[]): boolean =>
    a.length === b.length && a.every((v, i) => v === b[i]);

  function dfs(idx: number) {
    if (steps >= MAX_COMPACT_STEPS) return;
    steps += 1;
    if (idx === items.length) {
      const vec = [...rem].sort((x, y) => y - x);
      const wRem = weaponPackIdx >= 0 ? rem[weaponPackIdx] : 0;
      if (
        !bestVec ||
        isBetterVec(vec, bestVec) ||
        (includeWeapon && isSameVec(vec, bestVec) && wRem > bestWeaponRem)
      ) {
        bestVec = vec;
        bestWeaponRem = wRem;
        bestAssigned = [...assigned];
      }
      return;
    }
    const sz = items[idx].decoration.slotsRequired;
    // Try fitting into exact-size containers first, then smaller-remaining, then larger
    const order = caps
      .map((_, cIdx) => cIdx)
      .filter((cIdx) => rem[cIdx] >= sz)
      .sort((cA, cB) => {
        const exactA = rem[cA] === sz ? 0 : 1;
        const exactB = rem[cB] === sz ? 0 : 1;
        if (exactA !== exactB) return exactA - exactB;
        // Prefer packing armor before weapon when remaining sizes match
        const wA = cA === weaponPackIdx ? 1 : 0;
        const wB = cB === weaponPackIdx ? 1 : 0;
        if (wA !== wB) return wA - wB;
        if (rem[cA] !== rem[cB]) return rem[cA] - rem[cB];
        return cA - cB;
      });
    const seenKey = new Set<string>();
    for (const cIdx of order) {
      const key = `${rem[cIdx]}:${cIdx === weaponPackIdx ? 'w' : 'a'}`;
      if (seenKey.has(key)) continue;
      seenKey.add(key);
      rem[cIdx] -= sz;
      assigned[idx] = cIdx;
      dfs(idx + 1);
      rem[cIdx] += sz;
    }
  }

  dfs(0);

  if (!bestAssigned) {
    const remainingContainers: Record<ContainerName, number> = { ...initialContainers };
    for (const p of placements) {
      remainingContainers[p.container] = Math.max(
        0,
        remainingContainers[p.container] - p.decoration.slotsRequired
      );
    }
    return { placements, remainingContainers };
  }

  const curRem = slotsToPack.map((s) => {
    const used = packPlacements
      .filter((p) => p.container === s)
      .reduce((acc, p) => acc + p.decoration.slotsRequired, 0);
    return Math.max(0, initialContainers[s] - used);
  });
  const curWeaponRem = weaponPackIdx >= 0 ? curRem[weaponPackIdx] : 0;
  const curVec = [...curRem].sort((x, y) => y - x);
  const improved =
    bestVec &&
    (isBetterVec(bestVec, curVec) ||
      (includeWeapon && isSameVec(bestVec, curVec) && bestWeaponRem > curWeaponRem));
  if (!improved) {
    const remainingContainers: Record<ContainerName, number> = { ...initialContainers };
    for (const p of placements) {
      remainingContainers[p.container] = Math.max(
        0,
        remainingContainers[p.container] - p.decoration.slotsRequired
      );
    }
    return { placements, remainingContainers };
  }

  const finalPlacements: SlottedDecoration[] = [
    ...lockedPlacements,
    ...items.map((item, idx) => ({
      ...item,
      container: slotsToPack[bestAssigned![idx]],
    })),
  ];
  const remainingContainers: Record<ContainerName, number> = { ...initialContainers };
  for (const p of finalPlacements) {
    remainingContainers[p.container] = Math.max(
      0,
      remainingContainers[p.container] - p.decoration.slotsRequired
    );
  }
  return { placements: finalPlacements, remainingContainers };
}

export function compareOpenContainerGeometry(
  a: Record<ContainerName, number>,
  b: Record<ContainerName, number>
): number {
  const vecA = Object.values(a).sort((x, y) => y - x);
  const vecB = Object.values(b).sort((x, y) => y - x);
  for (let i = 0; i < Math.max(vecA.length, vecB.length); i++) {
    const diff = (vecA[i] ?? 0) - (vecB[i] ?? 0);
    if (diff !== 0) return diff;
  }
  return (a.weapon ?? 0) - (b.weapon ?? 0);
}

/**
 * Repacks manual placements across armor (+ optional weapon) containers to keep
 * intact 3-slot and 2-slot open containers free without changing skill points.
 * Locks chest when Torso Inc is active so multipliers never break.
 */
export function autoCompactManualPlacements(
  pieces: Record<ArmorSlot, ArmorPiece>,
  weaponSlots: 0 | 1 | 2 | 3,
  placements: SlottedDecoration[],
  includeWeapon = true
): { placements: SlottedDecoration[]; remainingContainers: Record<ContainerName, number> } {
  const baseStats = computeBaseArmorStats(pieces);
  const initialContainers: Record<ContainerName, number> = {
    head: pieces.head.slots,
    chest: pieces.chest.slots,
    arms: pieces.arms.slots,
    waist: pieces.waist.slots,
    legs: pieces.legs.slots,
    weapon: weaponSlots,
  };
  return compactPlacementsPreserveContainers(
    placements,
    initialContainers,
    baseStats.torsoIncMultiplier,
    includeWeapon
  );
}

/**
 * Try to pack a specific set of skill deficits into discrete slot containers
 * using bounded branch-and-bound over exact container capacities in linear Head->Legs order.
 */
function packSkillsIntoContainers(
  initialContainers: Record<ContainerName, number>,
  initialPoints: Record<string, number>,
  deficits: { skillId: string; needed: number }[],
  torsoIncMultiplier: number,
  allowPointOvershoot: boolean,
  excludedSkillSet?: Set<string>
): {
  success: boolean;
  placements: SlottedDecoration[];
  remainingContainers: Record<ContainerName, number>;
  finalPoints: Record<string, number>;
} {
  const containers: Record<ContainerName, number> = { ...initialContainers };
  const points: Record<string, number> = { ...initialPoints };
  const placements: SlottedDecoration[] = [];

  const ordered = deficits
    .filter((d) => d.needed > 0)
    .sort((a, b) => {
      const decosA = getDecosForSkill(a.skillId);
      const decosB = getDecosForSkill(b.skillId);
      const maxSlotsA = decosA[0]?.slotsRequired ?? 1;
      const maxSlotsB = decosB[0]?.slotsRequired ?? 1;
      if (maxSlotsB !== maxSlotsA) return maxSlotsB - maxSlotsA;
      // Skills requiring 3-slot jewels with NO 2-slot (+3) alternative must reserve 3s containers first
      const hasTwoA = decosA.some((d) => d.slotsRequired === 2) ? 1 : 0;
      const hasTwoB = decosB.some((d) => d.slotsRequired === 2) ? 1 : 0;
      if (hasTwoA !== hasTwoB) return hasTwoA - hasTwoB;
      if (b.needed !== a.needed) return b.needed - a.needed;
      return a.skillId.localeCompare(b.skillId);
    });

  const activeContainers: ContainerName[] =
    torsoIncMultiplier > 1
      ? ['chest', 'head', 'arms', 'waist', 'legs', 'weapon']
      : ALL_CONTAINERS;

  let steps = 0;
  const MAX_STEPS = 960;

  function solveSkillQueue(idx: number): boolean {
    if (idx >= ordered.length) return true;
    const { skillId } = ordered[idx];
    const targetTotal = (initialPoints[skillId] || 0) + ordered[idx].needed;
    const decos = getDecosForSkill(skillId);
    if (decos.length === 0) return false;

    function fillCurrentSkill(): boolean {
      if (steps >= MAX_STEPS) return false;
      steps += 1;

      const current = points[skillId] || 0;
      if (current >= targetTotal) {
        if (!allowPointOvershoot && current > targetTotal) {
          return false;
        }
        return solveSkillQueue(idx + 1);
      }

      const remNeeded = targetTotal - current;
      const totalRemSlots =
        containers.head +
        containers.chest +
        containers.arms +
        containers.waist +
        containers.legs +
        containers.weapon;
      if (totalRemSlots === 0) return false;

      let bestRatio = 0;
      for (const d of decos) {
        const chestBoost = containers.chest >= d.slotsRequired ? torsoIncMultiplier : 1;
        const r = (d.primaryPoints * chestBoost) / d.slotsRequired;
        if (r > bestRatio) bestRatio = r;
      }
      if (totalRemSlots * bestRatio + 0.001 < remNeeded) {
        return false;
      }

      const candidates: {
        container: ContainerName;
        deco: Decoration;
        gain: number;
        wasteScore: number;
      }[] = [];

      for (const deco of decos) {
        for (const container of activeContainers) {
          const cap = containers[container];
          if (cap < deco.slotsRequired) continue;
          const mult = container === 'chest' ? torsoIncMultiplier : 1;
          const gain = deco.primaryPoints * mult;

          const usefulGain = Math.min(gain, remNeeded);
          if (gain > remNeeded && !allowPointOvershoot) {
            continue;
          }

          const rawEff = deco.primaryPoints / deco.slotsRequired;
          let wasteScore = (usefulGain / deco.slotsRequired) * 28;
          // Reward decos whose useful gain exceeds slots consumed (+5/3s, +3/2s, +4/3s, +2/1s)
          if (usefulGain > deco.slotsRequired) {
            wasteScore += (usefulGain - deco.slotsRequired) * 4.0;
          }
          if (gain > remNeeded) {
            // Discourage overshooting exact remaining need when a clean non-overshooting fill fits
            wasteScore -= (gain - remNeeded) * 8.5;
          }
          const hasEvenTwoArmor = ARMOR_SLOTS.some(
            (s) =>
              s !== container &&
              !(s === 'chest' && torsoIncMultiplier > 1) &&
              containers[s] === 2
          );
          const hasOddOneArmor = ARMOR_SLOTS.some(
            (s) =>
              s !== container &&
              !(s === 'chest' && torsoIncMultiplier > 1) &&
              containers[s] === 1
          );
          const isTorsoChest = container === 'chest' && torsoIncMultiplier > 1;

          // Odd (3s / 1s) vs Even (2s) container sequence:
          // - +5/+4 (3s) -> odd 3s containers
          // - +3 (2s) -> even 2s containers first so intact 3s containers stay open for +5/+4
          // - +2/+1 (1s) -> 1s pockets -> even 2s containers -> only break intact 3s last
          if (deco.slotsRequired === 3 && cap === 3) {
            wasteScore += 6.0;
          } else if (deco.slotsRequired === 2) {
            if (cap === 2 && gain <= remNeeded) wasteScore += 6.0;
            else if (cap === 3 && !isTorsoChest && (hasEvenTwoArmor || container === 'weapon')) {
              wasteScore -= 3.5;
            }
          } else if (deco.slotsRequired === 1) {
            if (cap === 1 && gain <= remNeeded) wasteScore += 6.0;
            else if (cap === 2 && gain <= remNeeded) wasteScore += 3.0;
            else if (cap === 3 && !isTorsoChest && (hasOddOneArmor || hasEvenTwoArmor)) {
              wasteScore -= 4.5;
            }
          }
          if (deco.slotsRequired >= 2 && (rawEff >= 1.49 || gain === remNeeded) && gain <= remNeeded) {
            wasteScore += 2.5;
          }
          if (deco.slotsRequired === 3 && rawEff < 1.49 && remNeeded <= 3) {
            wasteScore -= 4;
          }
          if (isTorsoChest) wasteScore += 18;
          // Penalize decorations whose negative secondary gets multiplied by Torso Inc
          // and pushes a skill to/past the -10 negative threshold
          if (deco.secondarySkill && deco.secondaryPoints && deco.secondaryPoints < 0) {
            const secCur = points[deco.secondarySkill] || 0;
            const secAfter = secCur + deco.secondaryPoints * mult;
            if (secCur > -10 && secAfter <= -10) {
              wasteScore -= isTorsoChest ? 14 * mult : 10;
            } else if (secAfter <= -10 && mult > 1) {
              wasteScore -= Math.abs(deco.secondaryPoints * mult) * 2.5;
            }
          }
          if (container === 'weapon') wasteScore -= 14;
          if (deco.slotsRequired === 1 && deco.primaryPoints === 1 && remNeeded >= 3) {
            wasteScore -= cap >= 2 ? 5.5 : 2.0;
          } else if (deco.slotsRequired === 1 && deco.primaryPoints === 1 && remNeeded === 2) {
            const hasTwoInOne = decos.some(
              (d) => d.slotsRequired === 1 && d.primaryPoints * mult >= 2
            );
            if (hasTwoInOne) {
              wasteScore -= cap >= 2 ? 5.5 : 2.0;
            }
          }
          if (deco.secondarySkill && deco.secondaryPoints) {
            const curSec = points[deco.secondarySkill] || 0;
            if (deco.secondaryPoints > 0 && excludedSkillSet?.has(deco.secondarySkill)) {
              const secAfter = curSec + deco.secondaryPoints * mult;
              wasteScore -= curSec < 10 && secAfter >= 10 ? 40 : 12;
            } else if (curSec + deco.secondaryPoints * mult <= -10) {
              wasteScore -= 12;
            } else if (
              deco.slotsRequired === 1 &&
              remNeeded === 2 &&
              curSec + deco.secondaryPoints * mult * 2 <= -10
            ) {
              wasteScore -= 10;
            } else {
              wasteScore -= 0.5;
            }
          }

          candidates.push({ container, deco, gain, wasteScore });
        }
      }

      const seen = new Set<string>();
      const prunedCandidates = candidates
        .sort((a, b) => {
          if (Math.abs(b.wasteScore - a.wasteScore) > 0.001) {
            return b.wasteScore - a.wasteScore;
          }
          const orderA =
            torsoIncMultiplier > 1 && a.container === 'chest'
              ? -1
              : CONTAINER_LINEAR_INDEX[a.container];
          const orderB =
            torsoIncMultiplier > 1 && b.container === 'chest'
              ? -1
              : CONTAINER_LINEAR_INDEX[b.container];
          return orderA - orderB;
        })
        .filter((c) => {
          const bucket =
            c.container === 'chest' ? 'C' : c.container === 'weapon' ? 'W' : 'N';
          const key = `${bucket}-${containers[c.container]}-${c.deco.id}`;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });

      for (const move of prunedCandidates) {
        const mult = move.container === 'chest' ? torsoIncMultiplier : 1;
        containers[move.container] -= move.deco.slotsRequired;
        points[move.deco.primarySkill] = (points[move.deco.primarySkill] || 0) + move.gain;
        if (move.deco.secondarySkill && move.deco.secondaryPoints) {
          points[move.deco.secondarySkill] =
            (points[move.deco.secondarySkill] || 0) + move.deco.secondaryPoints * mult;
        }
        placements.push({
          container: move.container,
          decoration: move.deco,
          effectivePoints: move.gain,
        });

        if (fillCurrentSkill()) {
          return true;
        }

        placements.pop();
        containers[move.container] += move.deco.slotsRequired;
        points[move.deco.primarySkill] -= move.gain;
        if (move.deco.secondarySkill && move.deco.secondaryPoints) {
          points[move.deco.secondarySkill] -= move.deco.secondaryPoints * mult;
        }
      }

      return false;
    }

    return fillCurrentSkill();
  }

  const ok = solveSkillQueue(0);
  if (!ok) {
    return {
      success: false,
      placements,
      remainingContainers: containers,
      finalPoints: points,
    };
  }
  const compacted = compactPlacementsPreserveContainers(
    placements,
    initialContainers,
    torsoIncMultiplier
  );
  return {
    success: true,
    placements: normalizeLinearPlacements(
      compacted.placements,
      initialContainers,
      torsoIncMultiplier
    ),
    remainingContainers: compacted.remainingContainers,
    finalPoints: points,
  };
}

/**
 * Optimize decorations for a complete 5-piece armor set + weapon slots.
 */
export function optimizeDecorationsForSet(
  pieces: Record<ArmorSlot, ArmorPiece>,
  options: OptimizeSetOptions
): ArmorSetSolution | null {
  const {
    hunterClass,
    weaponSlots,
    targets,
    allowPointOvershoot = true,
    preferredFamilies = [],
    avoidSkillsInPreferred = {},
    poolFamilyCounts,
    armorCatalogRef = ARMOR_PIECES,
    tightNonWeapon = false,
    rarityPriorityMode = 'scaling',
    randomSeed = 0,
    gunnerWeaponMode = 'all',
    excludedSkillIds,
  } = options;
  const excludedSkillSet =
    excludedSkillIds && excludedSkillIds.length > 0 ? new Set(excludedSkillIds) : undefined;

  // Strict B vs G rule from armors.json: Blademaster negates G pieces, Gunner negates B pieces, B and G never mix
  if (hasClassConflict(pieces)) {
    return null;
  }
  if (
    hunterClass &&
    ARMOR_SLOTS.some((slot) => !isPieceAllowedForClass(pieces[slot], hunterClass))
  ) {
    return null;
  }
  if (hunterClass) {
    const lockedIds = new Set(Object.values(options.lockedPieces || {}).filter(Boolean));
    for (const slot of ARMOR_SLOTS) {
      const pc = pieces[slot];
      if (lockedIds.has(pc.id)) continue;
      if (evaluatePieceClassSuitability(pc, hunterClass, armorCatalogRef).isNoGood) {
        return null;
      }
    }
  }

  const { torsoIncMultiplier, basePoints, totalDefense, resistances } =
    computeBaseArmorStats(pieces);

  const initialContainers: Record<ContainerName, number> = {
    head: pieces.head.slots,
    chest: pieces.chest.slots,
    arms: pieces.arms.slots,
    waist: pieces.waist.slots,
    legs: pieces.legs.slots,
    weapon: weaponSlots,
  };

  const totalSlots =
    initialContainers.head +
    initialContainers.chest +
    initialContainers.arms +
    initialContainers.waist +
    initialContainers.legs +
    initialContainers.weapon;

  const deficits = targets
    .map((t) => ({
      skillId: t.skillId,
      needed: t.points - (basePoints[t.skillId] || 0),
    }))
    .filter((d) => d.needed > 0);

  const packed = packSkillsIntoContainers(
    initialContainers,
    basePoints,
    deficits,
    torsoIncMultiplier,
    allowPointOvershoot,
    excludedSkillSet
  );

  if (!packed.success) {
    return null;
  }

  let currentContainers = { ...packed.remainingContainers };
  let currentPoints = { ...packed.finalPoints };
  let allPlacements = [...packed.placements];

  // Verify no target skill dropped below threshold due to decoration negative side-effects
  for (const t of targets) {
    if ((currentPoints[t.skillId] || 0) < t.points) {
      const fixDeficit = [{ skillId: t.skillId, needed: t.points - (currentPoints[t.skillId] || 0) }];
      const retry = packSkillsIntoContainers(
        currentContainers,
        currentPoints,
        fixDeficit,
        torsoIncMultiplier,
        allowPointOvershoot,
        excludedSkillSet
      );
      if (!retry.success) return null;
      currentContainers = retry.remainingContainers;
      currentPoints = retry.finalPoints;
      allPlacements = normalizeLinearPlacements(
        [...allPlacements, ...retry.placements],
        initialContainers,
        torsoIncMultiplier
      );
    }
  }

  // Prioritize completing buildable innate skills (e.g. Sword Draw 4 -> 10) using remaining open slots
  // rather than leaving multiple armor/weapon slots idle when an innate skill can genuinely activate.
  const targetIdSet = new Set(targets.map((t) => t.skillId));
  const remTotalAfterTargets =
    currentContainers.head +
    currentContainers.chest +
    currentContainers.arms +
    currentContainers.waist +
    currentContainers.legs +
    currentContainers.weapon;
  if (remTotalAfterTargets > 0) {
    // Prioritize cheap negation of active negative skills to -9 / -14 / -19
    // instead of spending extra slots pushing negative skills to +10.
    const triggeredNegs = evaluateSkillPoints(currentPoints, targets).negative.sort(
      (a, b) => b.points - a.points // closest to -9 / -14 / -19 first
    );
    for (const neg of triggeredNegs) {
      const curNow = currentPoints[neg.skillId] || 0;
      const fixInfo = getNegativeSkillFixInfo(neg.skillId, curNow);
      if (!fixInfo.isTriggered || fixInfo.pointsToStep <= 0) continue;
      // Only auto-negate cheap fixes (<= 2 slots / small deficit) so target slots aren't wasted
      if (fixInfo.pointsToStep > 3) continue;
      const remNow =
        currentContainers.head +
        currentContainers.chest +
        currentContainers.arms +
        currentContainers.waist +
        currentContainers.legs +
        currentContainers.weapon;
      if (remNow === 0) break;

      const armorOnlyContainers: Record<ContainerName, number> = {
        ...currentContainers,
        weapon: 0,
      };
      let negPack = packSkillsIntoContainers(
        armorOnlyContainers,
        currentPoints,
        [{ skillId: neg.skillId, needed: fixInfo.pointsToStep }],
        torsoIncMultiplier,
        true,
        excludedSkillSet
      );
      if (
        (!negPack.success ||
          negPack.placements.reduce((s, p) => s + p.decoration.slotsRequired, 0) > 2) &&
        currentContainers.weapon > 0 &&
        fixInfo.pointsToStep === 1
      ) {
        negPack = packSkillsIntoContainers(
          currentContainers,
          currentPoints,
          [{ skillId: neg.skillId, needed: fixInfo.pointsToStep }],
          torsoIncMultiplier,
          true,
          excludedSkillSet
        );
      }
      if (!negPack.success) continue;
      const negSlotsUsed = negPack.placements.reduce((s, p) => s + p.decoration.slotsRequired, 0);
      if (negSlotsUsed > 2) continue;
      const targetsStillOk = targets.every(
        (t) => (negPack.finalPoints[t.skillId] || 0) >= t.points
      );
      if (!targetsStillOk) continue;
      const prevNegCount = evaluateSkillPoints(currentPoints, targets).negative.length;
      const nextNegEval = evaluateSkillPoints(negPack.finalPoints, targets).negative;
      const nextFixInfo = getNegativeSkillFixInfo(
        neg.skillId,
        negPack.finalPoints[neg.skillId] || 0
      );
      const improvedTier =
        nextNegEval.length < prevNegCount ||
        (nextNegEval.length === prevNegCount &&
          (!nextFixInfo.isTriggered ||
            (nextFixInfo.activeThreshold ?? -99) > (fixInfo.activeThreshold ?? -99)));
      if (!improvedTier || nextNegEval.length > prevNegCount) continue;

      const compactedAfterNeg = compactPlacementsPreserveContainers(
        [...allPlacements, ...negPack.placements],
        initialContainers,
        torsoIncMultiplier
      );
      currentContainers = compactedAfterNeg.remainingContainers;
      currentPoints = negPack.finalPoints;
      allPlacements = normalizeLinearPlacements(
        compactedAfterNeg.placements,
        initialContainers,
        torsoIncMultiplier
      );
    }

    const preNegCount = evaluateSkillPoints(currentPoints, targets).negative.length;
    const innateCandidates = Object.entries(basePoints)
      .filter(([sk, basePts]) => {
        if (basePts < 3 || targetIdSet.has(sk)) return false;
        if (LOW_VALUE_FILLER_SKILLS.has(sk)) return false;
        if (excludedSkillSet && excludedSkillSet.has(sk)) return false;
        if (hunterClass && !isSkillAutoFillAllowed(sk, hunterClass, gunnerWeaponMode, excludedSkillSet)) return false;
        const cur = currentPoints[sk] || 0;
        if (cur <= 0 || cur >= 10) return false;
        // Leave 9+1 Priority skills open so they surface under Priority Possible
        // without stealing slots from genuine buildable innate armor skills or 5-slot bonus options.
        if (cur === 9 && isPrioritySkill(sk)) return false;
        const decos = getDecosForSkill(sk);
        return decos.length > 0;
      })
      .map(([sk]) => {
        const cur = currentPoints[sk] || 0;
        const isCombatOrPrio = isPrioritySkill(sk) || COMBAT_RELEVANT_BONUS_SKILLS.has(sk);
        const isPopularExactFit = POPULAR_FIT_SKILLS.has(sk) && cur === 6;
        const eff = getSkillEfficiencyReference(sk, cur);
        return {
          skillId: sk,
          needed: 10 - cur,
          isCombatOrPrio,
          rankScore:
            (isCombatOrPrio ? 100 : 0) +
            (isPopularExactFit ? 160 : 0) +
            cur * 10 +
            eff.innateRealSlotsSaved * 6 -
            (10 - cur) * 2,
        };
      })
      .sort((a, b) => b.rankScore - a.rankScore);

    for (const cand of innateCandidates) {
      const curNow = currentPoints[cand.skillId] || 0;
      if (curNow >= 10) continue;
      const neededNow = 10 - curNow;
      const remArmorOnly =
        currentContainers.head +
        currentContainers.chest +
        currentContainers.arms +
        currentContainers.waist +
        currentContainers.legs;
      const remAll = remArmorOnly + currentContainers.weapon;
      if (remAll === 0) break;

      const armorOnlyContainers: Record<ContainerName, number> = {
        ...currentContainers,
        weapon: 0,
      };
      let bonusPack =
        remArmorOnly > 0
          ? packSkillsIntoContainers(
              armorOnlyContainers,
              currentPoints,
              [{ skillId: cand.skillId, needed: neededNow }],
              torsoIncMultiplier,
              allowPointOvershoot
            )
          : null;

      let usedWeaponForBonus = false;
      if (
        (!bonusPack || !bonusPack.success) &&
        currentContainers.weapon > 0 &&
        ((basePoints[cand.skillId] || 0) >= 4 || cand.isCombatOrPrio)
      ) {
        bonusPack = packSkillsIntoContainers(
          currentContainers,
          currentPoints,
          [{ skillId: cand.skillId, needed: neededNow }],
          torsoIncMultiplier,
          allowPointOvershoot
        );
        usedWeaponForBonus = true;
      }

      if (!bonusPack || !bonusPack.success) continue;
      const targetsStillOk = targets.every(
        (t) => (bonusPack!.finalPoints[t.skillId] || 0) >= t.points
      );
      if (!targetsStillOk) continue;
      const postNegCount = evaluateSkillPoints(bonusPack.finalPoints, targets).negative.length;
      if (postNegCount > preNegCount) continue;

      const compactedAfterBonus = compactPlacementsPreserveContainers(
        [...allPlacements, ...bonusPack.placements],
        initialContainers,
        torsoIncMultiplier
      );
      currentContainers = compactedAfterBonus.remainingContainers;
      currentPoints = bonusPack.finalPoints;
      allPlacements = normalizeLinearPlacements(
        compactedAfterBonus.placements,
        initialContainers,
        torsoIncMultiplier
      );
    }
    // Leave remaining open slots (such as 5 open support slots or 9+1 priority slots) un-gemmed
    // so bonus/priority possible skills surface clearly via Open Slots instead of force-slotting Sharpener/Precision.
  }

  const usedSlots = allPlacements.reduce((sum, p) => sum + p.decoration.slotsRequired, 0);
  const totalEffectiveDecoPts = allPlacements.reduce((sum, p) => sum + p.effectivePoints, 0);
  const oneSlotFillDecos = allPlacements.filter(
    (p) => p.decoration.slotsRequired === 1 && p.decoration.primaryPoints === 1 && p.effectivePoints === 1
  ).length;
  const unusedSlots = totalSlots - usedSlots;
  const { activated, negative } = evaluateSkillPoints(currentPoints, targets);
  const targetSet = new Set(targets.map((t) => t.skillId));

  const totalTargetOvershoot = activated.reduce(
    (sum, a) => sum + (a.targetPoints !== null ? Math.max(0, a.overshoot) : Math.max(0, a.overshoot) * 0.5),
    0
  );
  const totalOvershootPenalty = activated.reduce(
    (sum, a) =>
      sum +
      computeBandedOvershootPenalty(a.overshoot) *
        (a.targetPoints !== null || a.overshoot >= 3 ? 1 : 0.5),
    0
  );
  const usefulEffectiveDecoPts = Math.max(0, totalEffectiveDecoPts - totalTargetOvershoot);
  const avgSlotEfficiency = usedSlots > 0 ? usefulEffectiveDecoPts / usedSlots : 2.0;
  // Useful points gained above decoration slots consumed (excludes wasted target overshoot)
  const decoNetPointsOverSlots = usefulEffectiveDecoPts - usedSlots;

  // Top Priority: (1) Requested Target activations -> (2) Extra genuinely activated skills (+10/+15/+20) ->
  // (3) Lesser weapon slots & decoration efficiency -> (4) Minimal unbuildable partial points -> (5) Full-set/Class coherence
  const targetActivatedCount = activated.filter((a) => a.targetPoints !== null).length;
  let score = targetActivatedCount * 2400;

  for (const a of activated) {
    const tier = getSkillDecoCheckpointTier(a.skillId);
    if (a.targetPoints !== null) {
      // Reward hitting higher active tiers (e.g. raising a <=10 skill up to 15 or 20), 0 pts for non-tier overshoot
      if (a.points >= 20) score += a.targetPoints < 20 ? 340 : 220;
      else if (a.points >= 15) score += a.targetPoints < 15 ? 180 : 100;
      continue;
    }
    if (excludedSkillSet && excludedSkillSet.has(a.skillId)) {
      // Zero bonus + decisive ranking drop so sets activating an excluded skill never sit at the top
      score -= 900 + Math.max(0, a.points - 10) * 30;
      continue;
    }
    if (hunterClass && !isSkillAllowedForGunnerWeapon(a.skillId, hunterClass, gunnerWeaponMode)) {
      continue;
    }
    if (
      hunterClass === 'gunner' &&
      gunnerWeaponMode === 'bow' &&
      BOW_NO_AUTOFILL_SKILLS.has(a.skillId)
    ) {
      continue;
    }
    // +1-only filler skills are kept nearly negligible in generation score
    if (tier === 'plus1' && !COMBAT_RELEVANT_BONUS_SKILLS.has(a.skillId)) {
      score += 120;
      continue;
    }
    const isCombat = isCombatRelevantAtPoints(a.skillId, a.points);
    const tierMult = a.points >= 20 ? 520 : a.points >= 15 ? 280 : 0;
    score += (isCombat ? 1150 : 620) + tierMult;
  }

  score -= negative.reduce(
    (sum, n) => sum + 160 + Math.max(0, Math.abs(n.points) - 10) * 14,
    0
  );
  // Overshot skill points yield 0 positive bonus and banded wasted-slot penalty (1-2 light, 3-4 moderate, 5+ heavier)
  score -= totalOvershootPenalty;
  score += avgSlotEfficiency * 155;
  score += decoNetPointsOverSlots * 38;
  // +1 jewels are strictly for fill; lightly penalize heavy +1 spam over multi-point (+2/+3/+4/+5) decos
  score -= oneSlotFillDecos > 2 ? 18 + (oneSlotFillDecos - 2) * 32 : oneSlotFillDecos * 8;

  // Reward innate points ONLY up to target/active tier (0 pts for overshoot above 10/15/20)
  let baseTargetPts = 0;
  for (const t of targets) {
    const rawBase = Math.max(0, basePoints[t.skillId] || 0);
    const activeMatch = activated.find((a) => a.skillId === t.skillId);
    const capTier = activeMatch && activeMatch.points >= 20
      ? 20
      : activeMatch && activeMatch.points >= 15
      ? 15
      : t.points;
    const base = Math.min(rawBase, capTier);
    baseTargetPts += base;
    const skTier = getSkillDecoCheckpointTier(t.skillId);
    if (skTier === 'plus1') {
      score += base * 0.5;
      continue;
    }
    const effRef = getSkillEfficiencyReference(t.skillId, base);
    const realSlotScore = effRef.innateRealSlotsSaved * 11;
    score +=
      realSlotScore +
      base * (isPrioritySkill(t.skillId) ? 5.0 : COMBAT_RELEVANT_BONUS_SKILLS.has(t.skillId) ? 3.2 : 1.8);
  }
  score += getSetBingoBonus(basePoints, targets);

  // Capped banded scoring for leftover innate points (1-2=0, 3-4=light, 5-6=strong, 7-8=heaviest, 9=top),
  // plus +5 (3-slot) deco completion headroom. Strictly capped below 5-open-slot support geometry (+210)
  // and real activated skills (+620+).
  const hasThreeSlotLeft = ALL_CONTAINERS.some((c) => currentContainers[c] >= 3);
  score += computeBandedLeftoverInnateScore(
    currentPoints,
    unusedSlots,
    targetSet,
    hunterClass,
    hasThreeSlotLeft,
    gunnerWeaponMode,
    excludedSkillSet
  );

  // Small tiebreak nudge against heavy un-activated points (>=5) on excluded skills
  if (excludedSkillSet) {
    for (const exSk of excludedSkillSet) {
      if (targetSet.has(exSk)) continue;
      const exPts = currentPoints[exSk] || 0;
      if (exPts >= 5 && exPts < 10) {
        score -= (exPts - 4) * 18;
      }
    }
  }

  // Equal priority for popular/priority skills that fit cleanly via 9+1 slots or 6+4s (completed or open Priority Possible)
  let hasPopularCleanNineOrSixFit = false;
  let completedPopularCleanFit = false;
  let openPriorityNinePossibleCount = 0;
  for (const [sk, curVal] of Object.entries(currentPoints)) {
    if (curVal <= 0 || targetSet.has(sk)) continue;
    if (excludedSkillSet && excludedSkillSet.has(sk)) continue;
    if (hunterClass && !isSkillAutoFillAllowed(sk, hunterClass, gunnerWeaponMode, excludedSkillSet)) continue;
    if (curVal === 9 && unusedSlots >= 1 && isPrioritySkill(sk)) {
      openPriorityNinePossibleCount += 1;
      if (isPopularSkillAtPoints(sk, 10)) {
        hasPopularCleanNineOrSixFit = true;
      }
    }
  }
  for (const sk of POPULAR_FIT_SKILLS) {
    if (excludedSkillSet && excludedSkillSet.has(sk)) continue;
    if (hunterClass && !isSkillAutoFillAllowed(sk, hunterClass, gunnerWeaponMode, excludedSkillSet)) continue;
    const baseVal = basePoints[sk] || 0;
    const curVal = currentPoints[sk] || 0;
    // Wide-Area is only popular at +20 (Wide-Area +2), not +10 (Wide-Area +1)
    if (sk === 'wide_area') {
      if ((baseVal === 19 || baseVal === 16) && curVal >= 20) {
        hasPopularCleanNineOrSixFit = true;
        completedPopularCleanFit = true;
        break;
      }
      if (curVal === 19 && unusedSlots >= 1) {
        hasPopularCleanNineOrSixFit = true;
      } else if (
        curVal === 16 &&
        (unusedSlots >= 4 || (hasThreeSlotLeft && getMaxDecoPtsPerSlot(sk) >= 1.33))
      ) {
        hasPopularCleanNineOrSixFit = true;
      }
      continue;
    }
    if ((baseVal === 9 || baseVal === 6) && curVal >= 10) {
      hasPopularCleanNineOrSixFit = true;
      completedPopularCleanFit = true;
      break;
    }
    if (curVal === 9 && unusedSlots >= 1) {
      hasPopularCleanNineOrSixFit = true;
    } else if (
      curVal === 6 &&
      (unusedSlots >= 4 || (hasThreeSlotLeft && getMaxDecoPtsPerSlot(sk) >= 1.33))
    ) {
      hasPopularCleanNineOrSixFit = true;
    }
  }

  // Slot-efficiency milestones:
  //  - 5 open slots: covers any 0-base +2 (1s) support skill to +10 (+210)
  //  - 7 open slots: covers a 0-base +3 (2s) skill to +10 via +3+3+3+1 (+45 extra)
  //  - 10 open slots: covers a 0-base +3 (2s) skill to +15 via +3x5 (+55 extra)
  //  - 4 open slots: scored by real points-per-slot potential (3s +4/+5 + 1s negation, or 2s+2s = +6)
  //    instead of flat 0, while still staying strictly below the 5-slot support window.
  const countOpenOnePockets = ALL_CONTAINERS.filter((c) => currentContainers[c] === 1).length;
  const countOpenTwoContainers = ALL_CONTAINERS.filter((c) => currentContainers[c] >= 2).length;
  const hasOneSlotNegationRoom =
    negative.some((n) => getNegativeSkillFixInfo(n.skillId, n.points).pointsToStep === 1) &&
    unusedSlots >= 1;

  if (tightNonWeapon || weaponSlots === 0) {
    score -= usedSlots * 34;
    if (unusedSlots >= 5) {
      score += 210;
      if (unusedSlots >= 7 && countOpenTwoContainers >= 3) {
        score += 45;
      }
      if (unusedSlots >= 10 && countOpenTwoContainers >= 4) {
        score += 55;
      }
    } else if (hasPopularCleanNineOrSixFit) {
      score += 210;
    } else if (unusedSlots === 4) {
      // Score 4-slot headroom by points-per-slot potential (+5 in 3s + 1s neg, or +3/+3 = +6)
      const fourSlotPotentialPts = hasThreeSlotLeft
        ? 5 + (countOpenOnePockets > 0 ? 1 : 0)
        : countOpenTwoContainers >= 2
        ? 6
        : 4;
      score += 55 + fourSlotPotentialPts * 9;
    } else if (unusedSlots <= 2) {
      score += 120;
    } else if (unusedSlots === 3) {
      score += hasThreeSlotLeft ? 105 : 75;
    }
  } else {
    // Weapon Dependent (3s): prioritize innate armor points + 5/7/10 open-slot milestones + popular 9+1 / 6+4s fits
    const baseVsDecoSurplus = baseTargetPts - usedSlots;
    score += baseVsDecoSurplus * 14;
    score -= usedSlots * 22;
    score += Math.min(unusedSlots, 10) * 38;
    if (unusedSlots >= 5) {
      score += 210;
      if (unusedSlots >= 7 && countOpenTwoContainers >= 3) {
        score += 45;
      }
      if (unusedSlots >= 10 && countOpenTwoContainers >= 4) {
        score += 55;
      }
    } else if (hasPopularCleanNineOrSixFit) {
      score += 210;
    } else if (unusedSlots === 4 && (hasThreeSlotLeft || countOpenTwoContainers >= 2)) {
      score += 65;
    }
  }

  // Reward keeping an extra 1-slot open to negate a -10/-15/-20 negative skill by 1 point
  if (hasOneSlotNegationRoom) {
    score += 32;
  } else if (
    unusedSlots === 6 ||
    unusedSlots === 8 ||
    (unusedSlots === 4 && hasThreeSlotLeft && countOpenOnePockets >= 1)
  ) {
    // Clean milestone + 1 extra flexible slot (5+1, 7+1, 3+1) for potential negation / +1 fill
    score += 18;
  }

  if (completedPopularCleanFit) {
    score += 40;
  }
  if (openPriorityNinePossibleCount > 0) {
    score += Math.min(openPriorityNinePossibleCount, 2) * 140;
  }

  const weaponSlotsUsed = allPlacements
    .filter((p) => p.container === 'weapon')
    .reduce((sum, p) => sum + p.decoration.slotsRequired, 0);
  // Lesser weapon slot priority (0s > 1s > 2s > 3s) for equal active skills,
  // while letting a 1s/2s/3s weapon slot build that genuinely unlocks an extra active skill rise above fewer-skill sets.
  score -= weaponSlotsUsed * 145;
  if (weaponSlots > 0) {
    score += Math.max(0, weaponSlots - weaponSlotsUsed) * 45;
  }

  score -= allPlacements.length * 6;

  // Rarity priority profile (Scaling vs Lavish) + G / S / U / X / Z slot & point value priority
  let hasRarity9 = false;
  let lowRarityCount = 0;
  for (const slot of ARMOR_SLOTS) {
    const pc = pieces[slot];
    if (pc.rarity === 9) hasRarity9 = true;

    // Prioritize endgame/upper-tier armor (G / X / Z / S / U) & higher decoration slot + point pieces
    const rankTier = getArmorRankTier(pc.name, pc.rank, pc.rarity);
    if (rankTier === 0 || rankTier === 1) score += 28;
    else if (rankTier === 2) score += 16;
    if (pc.slots >= 3) score += 34;
    else if (pc.slots === 2) score += 16;

    const piercingSkillEntries = isPiercingOrHeadSoloPiece(pc)
      ? Object.entries(pc.skills).filter(
          ([sk, pts]) =>
            pts >= 10 &&
            (!hunterClass || isSkillAllowedForClass(sk, hunterClass)) &&
            (!excludedSkillSet || !excludedSkillSet.has(sk))
        )
      : [];
    const maxPiercingSkillPts =
      piercingSkillEntries.length > 0
        ? Math.max(...piercingSkillEntries.map(([, pts]) => pts))
        : 0;
    const isTenPtPiercing = maxPiercingSkillPts >= 10;
    const maxPiercingOvershoot = isTenPtPiercing
      ? Math.max(
          0,
          ...piercingSkillEntries.map(
            ([sk]) => activated.find((a) => a.skillId === sk)?.overshoot ?? 0
          )
        )
      : 0;

    const providesUsefulChunk =
      pc.torsoInc ||
      (isTenPtPiercing && maxPiercingOvershoot < 3) ||
      targets.some((t) => (pc.skills[t.skillId] || 0) >= 3) ||
      Object.entries(pc.skills).some(
        ([sk, pts]) => pts >= 4 && getSkillEfficiencyReference(sk, pts).innateRealSlotsSaved >= 2.2
      );

    if (isTenPtPiercing) {
      // Late-game & arena 10+ / 15+ pt piercings instantly unlock a full skill with 0 slots;
      // scale when the piercing hits a 15+ pt tier (e.g. Ambitious fate:15, Hawkeye autotracker:15),
      // but cancel the bonus when the piercing's own skill heavily overshoots (>=3 pts wasted).
      if (maxPiercingOvershoot < 3) {
        score += maxPiercingSkillPts >= 15 ? 155 : 115;
      } else {
        score -= 40 + (maxPiercingOvershoot - 2) * 18;
      }
    }

    if (rarityPriorityMode === 'lavish') {
      if (pc.rarity >= 10) score += 175;
      else if (pc.rarity === 9) score += 85;
      else if (pc.rarity >= 6) score -= 20;
      else {
        lowRarityCount += 1;
        // Lavish uses almost all R10 + highest armor, while still considering 1 high-value chunk
        score -= providesUsefulChunk && lowRarityCount === 1 ? (isTenPtPiercing ? 10 : 35) : 155;
      }
    } else {
      // Scaling mode: R9-R10 highest priority -> R6-R8 viable -> R1-R5 least (1 low-rarity chunk allowed)
      if (pc.rarity >= 10) score += 125;
      else if (pc.rarity === 9) score += 120;
      else if (pc.rarity >= 6) score += 40;
      else {
        lowRarityCount += 1;
        if (lowRarityCount === 1 && providesUsefulChunk) {
          score -= isTenPtPiercing ? 5 : 25;
        } else if (lowRarityCount === 1) {
          score -= 95;
        } else {
          score -= 210;
        }
      }
    }
  }
  if (rarityPriorityMode === 'scaling' && hasRarity9) {
    // Extra priority when Rarity 9 armor is used alongside R9/R10 pieces
    const highEndCount = ARMOR_SLOTS.filter((s) => pieces[s].rarity >= 9).length;
    score += highEndCount * 22;
  }

  // Full BM-with-BM-helm & Full Gunner-with-Gunner-cap coherence + opposite-class negative score equivalent
  if (hunterClass) {
    let sameClassCount = 0;
    const setFamilyNames = new Set<string>();
    for (const slot of ARMOR_SLOTS) {
      const pc = pieces[slot];
      setFamilyNames.add(extractArmorFamilyName(pc.name));
      const suit = evaluatePieceClassSuitability(pc, hunterClass, armorCatalogRef);
      if (suit.role === hunterClass) {
        score += 95;
        sameClassCount += 1;
      } else if (suit.role === 'both') {
        score += 30;
      } else {
        score -= suit.negativeScorePenalty;
      }
    }
    if (sameClassCount === 5) {
      score += 360;
    }
    if (setFamilyNames.size === 1) {
      score += 420;
    }
  }
  score += totalDefense * (rarityPriorityMode === 'lavish' ? 0.45 : 0.25);

  // Penalize 0-slot non-combat filler pieces that contribute zero target/combat points and zero slots
  for (const slot of ARMOR_SLOTS) {
    const pc = pieces[slot];
    if (pc.slots === 0 && !pc.torsoInc) {
      const helpsTargetOrActive = Object.entries(pc.skills).some(
        ([sk, pts]) =>
          pts > 0 &&
          (targetSet.has(sk) || activated.some((a) => a.skillId === sk))
      );
      if (!helpsTargetOrActive) {
        score -= 420;
      }
    }
  }

  if (randomSeed > 0) {
    const comboKey = `${pieces.head.id}|${pieces.chest.id}|${pieces.arms.id}|${pieces.waist.id}|${pieces.legs.id}`;
    const rngVal = (hashStringSeed(comboKey, randomSeed) % 1000) / 1000;
    score += (rngVal - 0.5) * 480;
  }

  if (preferredFamilies.length > 0) {
    const resolvedUnique = Array.from(
      new Set(preferredFamilies.map((f) => resolveArmorFamilyAlias(f)).filter((f) => f !== 'any'))
    );
    // Collapse base query like "Makluva" if a more specific "Makluva Z" is already requested
    const distinctTargetFamilies = resolvedUnique.filter(
      (fam) =>
        !resolvedUnique.some(
          (other) => other !== fam && other.toLowerCase().startsWith(`${fam.toLowerCase()} `)
        )
    );

    const matchedFamilies = new Set<string>();
    let matchedPieces = 0;
    let avoidedPenalty = 0;

    for (const slot of ARMOR_SLOTS) {
      const piece = pieces[slot];
      for (const famQuery of distinctTargetFamilies) {
        if (doesArmorPieceMatchQuery(piece, famQuery, poolFamilyCounts)) {
          if (famQuery === SPECIAL_SOLO_10_QUERY || famQuery === SPECIAL_ALL_PIERCINGS_QUERY) {
            const helpsTarget = Object.entries(piece.skills).some(
              ([sk, pts]) => pts > 0 && targetSet.has(sk)
            );
            if (!helpsTarget) continue;
          }
          matchedFamilies.add(famQuery);
          matchedPieces += 1;
          const avoided = [
            ...(avoidSkillsInPreferred[famQuery] || []),
            ...(avoidSkillsInPreferred['Makluva Z'] && famQuery.startsWith('Makluva')
              ? avoidSkillsInPreferred['Makluva Z']
              : []),
          ];
          for (const badSk of avoided) {
            if ((piece.skills[badSk] || 0) > 0) {
              avoidedPenalty += 180;
            }
          }
          break;
        }
      }
    }

    const coversAllRequested =
      distinctTargetFamilies.length > 0 && matchedFamilies.size >= distinctTargetFamilies.length;
    const singleFamilyFullBonus =
      distinctTargetFamilies.length === 1
        ? matchedPieces === 5
          ? 480
          : matchedPieces >= 4
          ? 220
          : 0
        : 0;
    score +=
      matchedFamilies.size * 420 +
      (coversAllRequested ? 350 : 0) +
      matchedPieces * 95 +
      singleFamilyFullBonus -
      avoidedPenalty;
  }

  return {
    id: `${pieces.head.id}|${pieces.chest.id}|${pieces.arms.id}|${pieces.waist.id}|${pieces.legs.id}|w${weaponSlots}`,
    pieces,
    weaponSlots,
    torsoIncMultiplier,
    totalDefense,
    resistances,
    basePoints,
    finalPoints: currentPoints,
    activatedSkills: activated,
    negativeSkills: negative,
    placements: allPlacements,
    totalSlots,
    usedSlots,
    unusedSlots,
    remainingContainers: currentContainers,
    bonusActivatedSkills: [],
    score,
  };
}

function computeUnbuildableMetrics(
  finalPoints: Record<string, number>,
  unusedSlots: number,
  targetSet: Set<string>,
  hunterClass?: 'blademaster' | 'gunner'
): { unbuiltPts: number; unbuiltCount: number; strictlyUnbuildablePts: number; strictlyUnbuildableCount: number } {
  let unbuiltPts = 0;
  let unbuiltCount = 0;
  let strictlyUnbuildablePts = 0;
  let strictlyUnbuildableCount = 0;

  for (const [sk, pts] of Object.entries(finalPoints)) {
    if (pts <= 0 || pts >= 10 || targetSet.has(sk)) continue;
    if (hunterClass && !isSkillAllowedForClass(sk, hunterClass)) continue;
    if (pts === 9 && unusedSlots >= 1 && isPrioritySkill(sk)) continue;
    unbuiltPts += pts;
    if (pts >= 2) unbuiltCount += 1;
    const maxPerSlot = getMaxDecoPtsPerSlot(sk);
    const canFinish = maxPerSlot > 0 && unusedSlots * maxPerSlot + 0.001 >= 10 - pts;
    if (!canFinish) {
      strictlyUnbuildablePts += pts;
      if (pts >= 2) strictlyUnbuildableCount += 1;
    }
  }

  return { unbuiltPts, unbuiltCount, strictlyUnbuildablePts, strictlyUnbuildableCount };
}

const RESISTANCE_FILLER_SKILLS = new Set([
  'all_resist',
  'fire_res',
  'water_res',
  'thunder_res',
  'ice_res',
  'dragon_res',
  'snow_res',
  'heat_res',
  'cold_res',
  'status_res',
  'daora_ward',
  'chameleos_ward',
  'fire_dragon_ward',
]);

function isResistanceOrWardSkill(skillId: string): boolean {
  return RESISTANCE_FILLER_SKILLS.has(skillId) || skillId.includes('ward');
}

/**
 * Stepped leftover innate point scoring (for non-target skills sitting at 1..9):
 *  - 1-2: 0 (noise)
 *  - 3-4: 6 (light foothold)
 *  - 5-6: 18 (strong +4/+5 3-slot & +3 2-slot sweet spot)
 *  - 7-8: 30 (heaviest — 1x +3 2-slot or +2 jewel away from +10)
 *  - 9:   42 (1 single slot away from +10)
 * Weighted 1.0x for +4/+5 (3s) & +3 (2s) priority/combat skills (1.15x if finishable now),
 * 0.25x for +2 (1s) utility/support (so open 5-slot support windows always win),
 * and 0.0x for resistance/ward/low-value filler skills.
 * Total per set is capped at 95 so leftovers always stay strictly subordinate to
 * open 5-slot support value (+210) and genuine activated skills (+620+).
 */
function computeBandedLeftoverInnateScore(
  finalPoints: Record<string, number>,
  unusedSlots: number,
  targetSet: Set<string>,
  hunterClass?: 'blademaster' | 'gunner',
  hasThreeSlotLeft = false,
  gunnerWeaponMode: GunnerWeaponMode = 'all',
  excludedSkillSet?: Set<string>
): number {
  let total = 0;

  for (const [sk, pts] of Object.entries(finalPoints)) {
    if (pts <= 2 || targetSet.has(sk)) continue;
    if (excludedSkillSet && excludedSkillSet.has(sk)) continue;
    if (hunterClass && !isSkillAutoFillAllowed(sk, hunterClass, gunnerWeaponMode, excludedSkillSet)) continue;
    if (LOW_VALUE_FILLER_SKILLS.has(sk) || isResistanceOrWardSkill(sk)) continue;

    // If an active 10/15-pt skill has a higher 15/20 tier reachable in a single +5 (3s) jewel
    if (pts >= 10) {
      if (hasThreeSlotLeft && hasFivePointDeco(sk)) {
        const def = SKILL_MAP[sk];
        const nextTier = def?.thresholds
          .filter((t) => !t.isNegative && t.points > pts)
          .sort((a, b) => a.points - b.points)[0];
        if (nextTier && nextTier.points - pts <= 5) {
          total += 22;
        }
      }
      continue;
    }

    if (targetSet.has(sk)) continue;

    let band = 0;
    if (pts >= 9) band = 42;
    else if (pts >= 7) band = 30;
    else if (pts >= 5) band = 18;
    else if (pts >= 3) band = 6;

    const isCombat = COMBAT_RELEVANT_BONUS_SKILLS.has(sk);
    const tier = getSkillDecoCheckpointTier(sk);
    let weight = 0.25;
    if (isPrioritySkill(sk) || isCombat) {
      weight = tier === 'plus1' && !isCombat ? 0.1 : 1.0;
    } else if (tier === 'plus1') {
      weight = 0.1;
    }

    const maxPerSlot = getMaxDecoPtsPerSlot(sk);
    const finishableNow =
      unusedSlots > 0 && maxPerSlot > 0 && unusedSlots * maxPerSlot + 0.001 >= 10 - pts;
    const finishBoost = finishableNow && weight >= 1.0 ? 1.15 : 1.0;
    // Extra value when a single +5 (3-slot) decoration finishes 5..9 pts to 10
    const fiveDecoBonus =
      hasThreeSlotLeft && pts >= 5 && hasFivePointDeco(sk) ? 14 : 0;

    total += band * weight * finishBoost + fiveDecoBonus;
  }

  return Math.min(95, total);
}

/**
 * Analyze what extra +2 (1-slot), +3 (2-slot), or +4/+5 (3-slot) skills
 * are compatible with the remaining container geometry of a set.
 */
export function analyzeRemainingSlots(
  remainingContainers: Record<ContainerName, number>,
  currentPoints: Record<string, number>,
  torsoIncMultiplier: number,
  hunterClass?: 'blademaster' | 'gunner',
  gunnerWeaponMode: GunnerWeaponMode = 'all',
  excludedSkillIds?: readonly string[]
): PossibleExtraSkillOption[] {
  const totalRem =
    remainingContainers.chest +
    remainingContainers.head +
    remainingContainers.arms +
    remainingContainers.waist +
    remainingContainers.legs +
    remainingContainers.weapon;
  if (totalRem === 0) return [];

  const excludedSkillSet =
    excludedSkillIds && excludedSkillIds.length > 0 ? new Set(excludedSkillIds) : undefined;
  const options: PossibleExtraSkillOption[] = [];

  for (const sk of SKILLS) {
    if (excludedSkillSet && excludedSkillSet.has(sk.id)) continue;
    if (hunterClass && !isSkillAutoFillAllowed(sk.id, hunterClass, gunnerWeaponMode, excludedSkillSet)) {
      continue;
    }
    // Do not recommend +3 jewels for support-equivalent skills or all_resist / dragon_res in open-slot priority suggestions
    const excludedSupportPlus3 = isExcludedPlusThreeSupportSkill(sk.id);
    const decos = excludedSupportPlus3
      ? getDecosForSkill(sk.id).filter((d) => d.slotsRequired === 1 && d.primaryPoints >= 2)
      : getDecosForSkill(sk.id);
    if (decos.length === 0) continue;

    let maxGainPerSlot = 0;
    for (const d of decos) {
      const boost = remainingContainers.chest >= d.slotsRequired ? torsoIncMultiplier : 1;
      const r = (d.primaryPoints * boost) / d.slotsRequired;
      if (r > maxGainPerSlot) maxGainPerSlot = r;
    }

    const cur = currentPoints[sk.id] || 0;
    const nextThresholds = sk.thresholds
      .filter((t) => !t.isNegative && t.points > cur)
      .sort((a, b) => a.points - b.points);

    if (nextThresholds.length === 0) continue;

    for (const thresh of nextThresholds.slice(0, 2)) {
      const needed = thresh.points - cur;
      // O(1) upper bound skip before packing
      if (totalRem * maxGainPerSlot + 0.001 < needed) continue;

      const attempt = packSkillsIntoContainers(
        remainingContainers,
        currentPoints,
        [{ skillId: sk.id, needed }],
        torsoIncMultiplier,
        true
      );
      if (!attempt.success) continue;

      const slotsUsed = attempt.placements.reduce((s, p) => s + p.decoration.slotsRequired, 0);
      const slotsRemainingAfter = totalRem - slotsUsed;
      const finalVal = attempt.finalPoints[sk.id] || cur;
      const overshoot = Math.max(0, finalVal - thresh.points);
      const chestMultiplied =
        torsoIncMultiplier > 1 && attempt.placements.some((p) => p.container === 'chest');

      const counts = new Map<string, { count: number; deco: Decoration }>();
      for (const p of attempt.placements) {
        const entry = counts.get(p.decoration.id);
        if (entry) entry.count += 1;
        else counts.set(p.decoration.id, { count: 1, deco: p.decoration });
      }
      const decoPattern = Array.from(counts.values())
        .map((e) => `${e.count}x ${e.deco.name} (+${e.deco.primaryPoints})`)
        .join(' + ');

      let tierLabel = 'Priority (+1 / 1-Slot)';
      let categoryGroup: 'priority' | 'support' = 'priority';
      if (attempt.placements.some((p) => p.decoration.tier === 'prio-4plus-in-3')) {
        tierLabel = 'Priority (+4/+5 / 3-Slot)';
        categoryGroup = 'priority';
      } else if (attempt.placements.some((p) => p.decoration.tier === 'prio-3-in-2')) {
        tierLabel = 'Priority (+3 / 2-Slot)';
        categoryGroup = 'priority';
      } else if (attempt.placements.some((p) => p.decoration.tier === 'support-2-in-1')) {
        tierLabel = 'Support (+2 / 1-Slot)';
        categoryGroup = 'support';
      } else if (attempt.placements.some((p) => p.decoration.tier === 'special-2-in-2')) {
        tierLabel = 'Priority (+2 / 2-Slot)';
        categoryGroup = 'priority';
      }

      options.push({
        skillId: sk.id,
        skillName: sk.name,
        thresholdPoints: thresh.points,
        thresholdLabel: thresh.label,
        currentPoints: cur,
        pointsNeeded: needed,
        decoPattern,
        decoNames: attempt.placements.map((p) => p.decoration.name),
        slotsUsed,
        slotsRemainingAfter,
        overshoot,
        tierLabel,
        categoryGroup,
        chestMultiplied,
      });
    }
  }

  return options.sort((a, b) => {
    const aHasInnate = a.currentPoints >= 4 ? 0 : 1;
    const bHasInnate = b.currentPoints >= 4 ? 0 : 1;
    if (aHasInnate !== bHasInnate) return aHasInnate - bHasInnate;
    if (aHasInnate === 0 && a.slotsUsed !== b.slotsUsed) {
      return a.slotsUsed - b.slotsUsed;
    }
    const aPop = isPopularSkillAtPoints(a.skillId, a.thresholdPoints) ? 0 : 1;
    const bPop = isPopularSkillAtPoints(b.skillId, b.thresholdPoints) ? 0 : 1;
    if (aPop !== bPop) return aPop - bPop;
    const aTight = a.slotsRemainingAfter <= 1 ? 0 : 1;
    const bTight = b.slotsRemainingAfter <= 1 ? 0 : 1;
    if (aTight !== bTight) return aTight - bTight;
    const effA = a.slotsUsed > 0 ? a.pointsNeeded / a.slotsUsed : 0;
    const effB = b.slotsUsed > 0 ? b.pointsNeeded / b.slotsUsed : 0;
    if (Math.abs(effB - effA) > 0.05) return effB - effA;
    if (a.slotsRemainingAfter !== b.slotsRemainingAfter) {
      return a.slotsRemainingAfter - b.slotsRemainingAfter;
    }
    if (b.slotsUsed !== a.slotsUsed) return b.slotsUsed - a.slotsUsed;
    return a.skillName.localeCompare(b.skillName);
  });
}

const UNOBTAINABLE_DUMMY_IDS = new Set([
  'head-silence-piercing',
  'head-piercing-of-rage',
  'head-demon-edge-piercing',
  'head-blast-piercing',
  'head-piercing-of-mastery',
  'head-piercing-of-pursuit',
  'head-kirin-piercing',
  'head-piercing-of-might',
  'head-piercing-of-fate',
  'head-echo-piercing',
]);

/**
 * Pre-generation reference pass:
 * 1. Separates Priority targets (+1/1s, +3/2s, +4/+5/3s, or un-gemmable) from +2 Support targets.
 * 2. Detects shared bridge skills (including Support skills like Protection) linking distinct armor families
 *    that specialize in different target skills (e.g. Rathian Heart Z [Wide-Area] + Basarios X [Gunnery]).
 * 3. Identifies high-value innate bonus chunks (>= 3 pts) on target-bearing armor pieces.
 */
export function analyzeSkillBridgeReferences(
  armorCatalog: ArmorPiece[],
  options: Pick<SearchSetsOptions, 'hunterClass' | 'allowedRanks' | 'minRarity' | 'maxRarity' | 'targets'>
): SkillBridgeReference {
  const { hunterClass, allowedRanks, minRarity, maxRarity, targets } = options;

  const priorityTargets: SkillBridgeReference['priorityTargets'] = [];
  const supportTargets: SkillBridgeReference['supportTargets'] = [];

  for (const t of targets) {
    const def = SKILL_MAP[t.skillId];
    const perSlot = Number(getMaxDecoPtsPerSlot(t.skillId).toFixed(2));
    const entry = {
      skillId: t.skillId,
      skillName: def?.name || t.skillId,
      perSlot,
    };
    if (isPrioritySkill(t.skillId)) {
      priorityTargets.push(entry);
    } else {
      supportTargets.push(entry);
    }
  }

  const eligible = armorCatalog.filter((p) => {
    if (UNOBTAINABLE_DUMMY_IDS.has(p.id)) return false;
    if (p.hunterClass !== 'both' && p.hunterClass !== hunterClass) return false;
    if (!allowedRanks.includes(p.rank)) return false;
    if (p.rarity < minRarity || p.rarity > maxRarity) return false;
    return true;
  });

  const targetIds = new Set(targets.map((t) => t.skillId));

  interface FamilyProfile {
    family: string;
    targetTotals: Record<string, number>;
    bridgeSkills: Record<string, number>;
    samplePieces: Set<string>;
    maxDefense: number;
  }

  const familyMap = new Map<string, FamilyProfile>();
  const highValueChunkMap = new Map<string, { maxChunk: number; samplePiece: string }>();

  for (const p of eligible) {
    const carriesTarget = targets.some((t) => (p.skills[t.skillId] || 0) >= 2);
    if (!carriesTarget) continue;

    const family = extractArmorFamilyName(p.name);
    let profile = familyMap.get(family);
    if (!profile) {
      profile = {
        family,
        targetTotals: {},
        bridgeSkills: {},
        samplePieces: new Set(),
        maxDefense: 0,
      };
      familyMap.set(family, profile);
    }
    profile.samplePieces.add(p.name);
    if (p.defense > profile.maxDefense) profile.maxDefense = p.defense;

    for (const [sk, pts] of Object.entries(p.skills)) {
      if (pts <= 0) continue;
      if (targetIds.has(sk)) {
        profile.targetTotals[sk] = (profile.targetTotals[sk] || 0) + pts;
      }
      if (
        pts >= 2 &&
        isSkillAllowedForClass(sk, options.hunterClass) &&
        (targetIds.has(sk)
          ? isSupportTwoPointSkill(sk)
          : COMBAT_RELEVANT_BONUS_SKILLS.has(sk) && !LOW_VALUE_FILLER_SKILLS.has(sk))
      ) {
        profile.bridgeSkills[sk] = (profile.bridgeSkills[sk] || 0) + pts;
      }
      if (
        !targetIds.has(sk) &&
        isSkillAllowedForClass(sk, options.hunterClass) &&
        pts >= 3 &&
        !LOW_VALUE_FILLER_SKILLS.has(sk) &&
        (isPrioritySkill(sk) || COMBAT_RELEVANT_BONUS_SKILLS.has(sk))
      ) {
        const prev = highValueChunkMap.get(sk);
        if (!prev || pts > prev.maxChunk) {
          highValueChunkMap.set(sk, { maxChunk: pts, samplePiece: p.name });
        }
      }
    }
  }

  // Detect bridge skills shared across 2+ distinct target-bearing armor families carrying different target skills
  const candidateBridgeIds = new Set<string>();
  for (const prof of familyMap.values()) {
    for (const sk of Object.keys(prof.bridgeSkills)) {
      candidateBridgeIds.add(sk);
    }
  }

  const bridgeCandidates: {
    entry: SkillBridgeReference['bridgeSkills'][number];
    distinctTargetCount: number;
    touchesPriority: boolean;
  }[] = [];

  for (const bridgeId of candidateBridgeIds) {
    const linkedFamilies: {
      family: string;
      primaryTargets: string[];
      pts: number;
      sample: string;
      def: number;
    }[] = [];
    for (const prof of familyMap.values()) {
      const bridgePts = prof.bridgeSkills[bridgeId] || 0;
      if (bridgePts < 4) continue; // Meaningful multi-piece family presence
      const primaryTargets = Object.entries(prof.targetTotals)
        .filter(([sk, pts]) => sk !== bridgeId && pts >= 4)
        .map(([sk]) => sk);
      if (primaryTargets.length === 0) continue;
      linkedFamilies.push({
        family: prof.family,
        primaryTargets,
        pts: bridgePts,
        sample: Array.from(prof.samplePieces)[0] || prof.family,
        def: prof.maxDefense,
      });
    }

    if (linkedFamilies.length < 2) continue;

    // Confirm families specialize in at least 2 distinct non-bridge target skills (or link a Priority target across families)
    const distinctTargets = new Set<string>();
    let touchesPriority = false;
    for (const lf of linkedFamilies) {
      for (const tid of lf.primaryTargets) {
        distinctTargets.add(tid);
        if (isPrioritySkill(tid)) touchesPriority = true;
      }
    }

    if (distinctTargets.size >= 2) {
      linkedFamilies.sort((a, b) => b.def - a.def || b.pts - a.pts);
      const def = SKILL_MAP[bridgeId];
      bridgeCandidates.push({
        entry: {
          skillId: bridgeId,
          skillName: def?.name || bridgeId,
          isSupport: isSupportTwoPointSkill(bridgeId),
          connectedFamilies: linkedFamilies.slice(0, 4).map((f) => f.family),
          samplePieces: linkedFamilies.slice(0, 4).map((f) => f.sample),
        },
        distinctTargetCount: distinctTargets.size,
        touchesPriority,
      });
    }
  }

  // Prefer bridges connecting more distinct target skills (especially Priority targets + targeted bridges)
  bridgeCandidates.sort((a, b) => {
    if (a.touchesPriority !== b.touchesPriority) return a.touchesPriority ? -1 : 1;
    if (b.distinctTargetCount !== a.distinctTargetCount) {
      return b.distinctTargetCount - a.distinctTargetCount;
    }
    const aTargeted = targetIds.has(a.entry.skillId) ? 0 : 1;
    const bTargeted = targetIds.has(b.entry.skillId) ? 0 : 1;
    if (aTargeted !== bTargeted) return aTargeted - bTargeted;
    return b.entry.connectedFamilies.length - a.entry.connectedFamilies.length;
  });

  const bridgeSkills = bridgeCandidates.map((c) => c.entry);

  const highValueBonuses: SkillBridgeReference['highValueBonuses'] = Array.from(
    highValueChunkMap.entries()
  )
    .map(([skillId, info]) => ({
      skillId,
      skillName: SKILL_MAP[skillId]?.name || skillId,
      maxChunk: info.maxChunk,
      samplePiece: info.samplePiece,
    }))
    .sort((a, b) => {
      const aPrio = isPrioritySkill(a.skillId) ? 0 : 1;
      const bPrio = isPrioritySkill(b.skillId) ? 0 : 1;
      if (aPrio !== bPrio) return aPrio - bPrio;
      return b.maxChunk - a.maxChunk;
    })
    .slice(0, 5);

  return {
    priorityTargets,
    supportTargets,
    bridgeSkills: bridgeSkills.slice(0, 3),
    highValueBonuses,
  };
}

function prepareSearchContext(armorCatalog: ArmorPiece[], options: SearchSetsOptions) {
  const {
    hunterClass,
    allowedRanks,
    minRarity,
    maxRarity,
    targets,
    lockedPieces = {},
    preferredFamilies = [],
    avoidSkillsInPreferred = {},
    extendedTime = false,
    rarityPriorityMode = 'scaling',
    strictPreferredFamilies = false,
    excludeSpecialAndPiercing = false,
    randomSeed = 0,
    gunnerWeaponMode = 'all',
    excludedSkillIds,
  } = options;

  const targetIds = new Set(targets.map((t) => t.skillId));
  const excludedSkillSet =
    excludedSkillIds && excludedSkillIds.length > 0 ? new Set(excludedSkillIds) : undefined;
  const maxDecoPtsPerSlot: Record<string, number> = {};
  for (const t of targets) {
    maxDecoPtsPerSlot[t.skillId] = getMaxDecoPtsPerSlot(t.skillId);
  }

  // Pre-generation bridge & synergy reference (skip outside bridges when locked strictly to chosen sets)
  const bridgeRef = strictPreferredFamilies
    ? { priorityTargets: [], supportTargets: [], bridgeSkills: [], highValueBonuses: [] }
    : analyzeSkillBridgeReferences(armorCatalog, {
        hunterClass,
        allowedRanks,
        minRarity,
        maxRarity,
        targets,
      });
  const bridgeSkillIds = new Set(bridgeRef.bridgeSkills.map((b) => b.skillId));
  const bridgeFamilies = new Set(
    bridgeRef.bridgeSkills.flatMap((b) => b.connectedFamilies)
  );

  const candidatesBySlot: Record<ArmorSlot, ArmorPiece[]> = {
    head: [],
    chest: [],
    arms: [],
    waist: [],
    legs: [],
  };

  const hasHighTierTarget = targets.some((t) => t.points >= 15);
  const hasTwentyTarget = targets.some((t) => t.points >= 20);
  const slotCandidateCap = hasTwentyTarget
    ? extendedTime
      ? 40
      : 32
    : hasHighTierTarget
    ? extendedTime
      ? 36
      : 28
    : extendedTime
    ? 32
    : 24;
  const slotRng = randomSeed > 0 ? createSeededRng(randomSeed) : null;
  const poolFamilyCounts = buildPoolFamilyCounts(armorCatalog, hunterClass, allowedRanks);
  const globalFamilyCounts = buildPoolFamilyCounts(armorCatalog, hunterClass, ['low', 'high', 'g']);
  const prioritizeSameSkillPoints = options.prioritizeSameSkillPoints ?? true;

  // Score Chest (Mail, Vest, Suit, Jacket, Plate, Pectus, etc.) FIRST so Torso Inc pieces
  // in Head/Arms/Waist/Legs can be valued equal to the top eligible Chest piece they multiply.
  const orderedSlots: ArmorSlot[] = ['chest', 'head', 'arms', 'waist', 'legs'];
  const fullPoolEligibleBySlot: Record<ArmorSlot, ArmorPiece[]> = {
    head: [],
    chest: [],
    arms: [],
    waist: [],
    legs: [],
  };
  let bestChestEffectiveValue = 12;
  let bestChestTargetPts = 0;

  for (const slot of orderedSlots) {
    const lockedId = lockedPieces?.[slot];
    if (lockedId) {
      const found = armorCatalog.find(
        (p) => p.id === lockedId && isPieceAllowedForClass(p, hunterClass)
      );
      if (found) {
        candidatesBySlot[slot] = [found];
        fullPoolEligibleBySlot[slot] = [found];
        if (slot === 'chest') {
          let chestTargetVal = found.slots * 2.2;
          let chestRawPts = 0;
          for (const t of targets) {
            const pts = found.skills[t.skillId] || 0;
            if (pts > 0) {
              chestRawPts += pts;
              const effRef = getSkillEfficiencyReference(t.skillId, pts);
              chestTargetVal += effRef.innateRealSlotsSaved * 2.4 + pts * 1.4;
            }
          }
          bestChestEffectiveValue = Math.max(bestChestEffectiveValue, chestTargetVal);
          bestChestTargetPts = chestRawPts;
        }
        continue;
      }
    }

    const seenSig = new Set<string>();
    const eligible = armorCatalog.filter((p) => {
      if (p.slot !== slot) return false;
      if (UNOBTAINABLE_DUMMY_IDS.has(p.id)) return false;
      if (!isPieceAllowedForClass(p, hunterClass)) return false;

      const globalFam = extractArmorFamilyName(p.name);
      const globalFamCount = globalFamilyCounts.get(globalFam) ?? 99;
      const isSpecialAlwaysAvailable =
        isPiercingOrHeadSoloPiece(p) ||
        p.torsoInc ||
        isSoloLtTenSpecialPiece(p, globalFamilyCounts) ||
        globalFamCount < 4;

      // Piercings, solo sets & <4-piece incomplete sets remain available across ALL rank/rarity pools
      // (unless explicitly excluded in Step 4 via excludeSpecialAndPiercing).
      if (!isSpecialAlwaysAvailable || excludeSpecialAndPiercing) {
        if (!allowedRanks.includes(p.rank)) return false;
        if (p.rarity < minRarity || p.rarity > maxRarity) return false;
      }

      const matchesAnyPreferred =
        preferredFamilies.length > 0 &&
        preferredFamilies.some((q) => doesArmorPieceMatchQuery(p, q, globalFamilyCounts));

      // Strict Piece Search lock: when Wildcard is OFF and sets are chosen, never allow outside pieces
      if (strictPreferredFamilies && preferredFamilies.length > 0 && !matchesAnyPreferred) {
        return false;
      }

      // When Step 4 (Piercings & Special) is set to None, exclude piercings, solo pieces, Torso Inc, and <4 incomplete sets
      if (excludeSpecialAndPiercing && !matchesAnyPreferred) {
        if (isSpecialAlwaysAvailable) {
          return false;
        }
      }

      // Deduplicate identical clone entries (e.g. -bg- duplicates)
      const sig = `${p.name}|${p.hunterClass}|${p.slots}|${p.defense}|${Object.entries(p.skills)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => `${k}:${v}`)
        .join(',')}`;
      if (seenSig.has(sig)) return false;
      seenSig.add(sig);
      return true;
    });

    // Strictly keep matching-class & shared BG pieces and exclude "No Good" opposite-skill pieces
    // (such as Gunner Caps/Barrage Piercing on Blademaster, or BM Helms/Sword Saint Piercing on Gunner)
    // unless allowOppositeClassHead fallback is explicitly active.
    const headFilteredEligible = eligible.filter((p) => {
      const suit = evaluatePieceClassSuitability(p, hunterClass, armorCatalog);
      if (suit.isNoGood) return false;
      if (slot === 'head' && suit.isOppositeRole && !options.allowOppositeClassHead) return false;
      return true;
    });

    fullPoolEligibleBySlot[slot] = headFilteredEligible;

    const scored = headFilteredEligible
      .map((p) => {
        const family = extractArmorFamilyName(p.name);
        const rankTier = getArmorRankTier(p.name, p.rank, p.rarity);
        const suit = evaluatePieceClassSuitability(p, hunterClass, armorCatalog);
        let relevance = p.slots * 2.4;
        if (suit.role === hunterClass) relevance += 5.2;
        else if (suit.role === 'both') relevance += 1.5;
        else relevance -= 8.0 + suit.oppositeSkillPts * 1.2;
        // G / S / U / X / Z and high-slot priority
        if (rankTier === 0 || rankTier === 1) relevance += 1.6;
        else if (rankTier === 2) relevance += 0.9;

        if (rarityPriorityMode === 'lavish') {
          if (p.rarity >= 10) relevance += 3.5;
          else if (p.rarity === 9) relevance += 1.5;
          else if (p.rarity <= 5) relevance -= 2.2;
        } else {
          if (p.rarity >= 9) relevance += 2.8;
          else if (p.rarity >= 6) relevance += 1.1;
          else relevance -= 1.6;
        }

        if (p.torsoInc) {
          // Torso Inc doubles any chest (Mail, Vest, Suit, Jacket, Plate, Pectus, etc.)
          relevance = Math.max(relevance + 4.5, bestChestEffectiveValue * 0.96);
        }
        let hasPriorityTargetPts = false;

        for (const [sk, pts] of Object.entries(p.skills)) {
          if (targetIds.has(sk)) {
            const targetDef = targets.find((t) => t.skillId === sk);
            const targetPts = targetDef?.points ?? 10;
            const isSoloPiercingUnlock =
              isPiercingOrHeadSoloPiece(p) && pts >= targetPts && pts >= 10;
            const skillMaxPosTier = isSoloPiercingUnlock
              ? (SKILL_MAP[sk]?.thresholds || [])
                  .filter((th) => !th.isNegative && th.points <= pts)
                  .reduce((mx, th) => Math.max(mx, th.points), targetPts)
              : targetPts;
            const cappedPts = isSoloPiercingUnlock
              ? Math.max(targetPts, skillMaxPosTier)
              : Math.min(pts, targetPts);
            const tierBoost = cappedPts >= 20 ? 1.45 : cappedPts >= 15 ? 1.2 : 1.0;
            const effRef = getSkillEfficiencyReference(sk, cappedPts);
            const bingoBonus = getBingoBonusForPoints(
              pts,
              Math.max(targetPts, skillMaxPosTier),
              hasFivePointDeco(sk),
              sk
            );
            // Real Slot Value & % Efficiency math drives innate armor priority
            const realSlotWeight = effRef.realSlotsPerInnatePt * 3.8 * tierBoost;
            if (isPrioritySkill(sk)) {
              relevance +=
                cappedPts * realSlotWeight +
                bingoBonus +
                (cappedPts >= 4 ? cappedPts * 0.85 : cappedPts >= 3 && p.slots >= 2 ? 2.4 : 0);
              if (pts > 0) hasPriorityTargetPts = true;
            } else {
              const skillWeight = (COMBAT_RELEVANT_BONUS_SKILLS.has(sk) ? 2.2 : 1.4) * tierBoost;
              relevance +=
                cappedPts * Math.max(skillWeight, realSlotWeight * 0.85) + bingoBonus;
            }
            if (isSoloPiercingUnlock) {
              // Bonus for 0-slot piercings that complete an entire target (or higher 15+/20+ tier)
              relevance += cappedPts >= 15 ? 24 : 14;
            }
          } else if (pts > 0 && excludedSkillSet?.has(sk)) {
            // Excluded skill: 0 positive relevance and gentle penalty so clean armor ranks ahead
            relevance -= pts * 1.1;
          } else if (pts > 0 && isSkillAllowedForGunnerWeapon(sk, hunterClass, gunnerWeaponMode)) {
            if (
              hunterClass === 'gunner' &&
              gunnerWeaponMode === 'bow' &&
              BOW_NO_AUTOFILL_SKILLS.has(sk)
            ) {
              // Precision stays manual-only on Bow: no bonus/bridge piece boost
              continue;
            }
            if (bridgeSkillIds.has(sk)) {
              relevance += pts * 1.1;
            } else if (
              pts >= 6 &&
              (COMBAT_RELEVANT_BONUS_SKILLS.has(sk) || isPrioritySkill(sk)) &&
              !LOW_VALUE_FILLER_SKILLS.has(sk)
            ) {
              // Reward large skill chunks that can genuinely activate (>= 10)
              relevance += pts * getSkillEfficiencyReference(sk, pts).realSlotsPerInnatePt * 1.2;
            } else if (pts < 4) {
              // Lightly discourage useless scattered unbuildable partial clutter
              relevance -= 0.45;
            }
          } else if (pts > 0 && !isSkillAllowedForGunnerWeapon(sk, hunterClass, gunnerWeaponMode)) {
            // Penalize opposite-class / wrong-weapon skills (e.g. Recoil/Clust on Bow or Blademaster)
            relevance -= pts * 2.5;
          }
        }

        if (bridgeFamilies.has(family)) {
          relevance += hasPriorityTargetPts ? 5.5 : 4.5;
        }

        let isPreferredFamily = false;
        let isSpecificPreferred = false;
        let hasAvoidedSkill = false;
        for (const famQuery of preferredFamilies) {
          if (doesArmorPieceMatchQuery(p, famQuery, poolFamilyCounts)) {
            const isWildcardSpecial =
              famQuery === SPECIAL_SOLO_10_QUERY ||
              famQuery === SPECIAL_SOLO_LT10_QUERY ||
              famQuery === SPECIAL_PARTIAL_LT4_QUERY ||
              famQuery === SPECIAL_ALL_PIERCINGS_QUERY;
            if (famQuery === SPECIAL_SOLO_10_QUERY) {
              const helpsTargetOrCombat = Object.entries(p.skills).some(
                ([sk, pts]) =>
                  pts > 0 && (targetIds.has(sk) || COMBAT_RELEVANT_BONUS_SKILLS.has(sk))
              );
              if (!helpsTargetOrCombat) continue;
            }
            if (famQuery === SPECIAL_ALL_PIERCINGS_QUERY) {
              const helpsTarget = Object.entries(p.skills).some(
                ([sk, pts]) => pts > 0 && targetIds.has(sk)
              );
              if (!helpsTarget) continue;
            }
            isPreferredFamily = true;
            if (!isWildcardSpecial) {
              isSpecificPreferred = true;
            }
            const avoided = avoidSkillsInPreferred[famQuery] || [];
            if (avoided.some((badSk) => (p.skills[badSk] || 0) > 0)) {
              hasAvoidedSkill = true;
            }
            break;
          }
        }
        if (isPreferredFamily) {
          relevance += hasAvoidedSkill ? 1.5 : isSpecificPreferred ? 20.0 : 12.0;
        }

        relevance += p.defense * (rarityPriorityMode === 'lavish' ? 0.008 : 0.004);
        return {
          piece: p,
          relevance,
          family,
          isPreferredFamily,
          isSpecificPreferred,
          hasAvoidedSkill,
        };
      })
      .sort((a, b) => b.relevance - a.relevance);

    if (slot === 'chest' && scored.length > 0) {
      bestChestEffectiveValue = Math.max(bestChestEffectiveValue, scored[0].relevance);
      bestChestTargetPts = Math.max(
        0,
        ...scored.slice(0, 6).map((s) =>
          targets.reduce((sum, t) => sum + Math.max(0, s.piece.skills[t.skillId] || 0), 0)
        )
      );
    }

    const topSet = new Set<ArmorPiece>();

    // Loaded / preferred chosen family & special pieces go FIRST when compounding
    if (preferredFamilies.length > 0) {
      const prefSpecific = scored.filter((s) => s.isSpecificPreferred && !s.hasAvoidedSkill);
      for (const item of prefSpecific) {
        topSet.add(item.piece);
      }
      const prefSpecialGroup = scored
        .filter((s) => s.isPreferredFamily && !s.isSpecificPreferred && !s.hasAvoidedSkill)
        .slice(0, 8);
      for (const item of prefSpecialGroup) {
        topSet.add(item.piece);
      }
      if (prefSpecific.length === 0 && prefSpecialGroup.length === 0) {
        for (const item of scored.filter((s) => s.isPreferredFamily).slice(0, 4)) {
          topSet.add(item.piece);
        }
      }
    }

    if (strictPreferredFamilies && preferredFamilies.length > 0) {
      // Strictly locked to chosen sets/pieces — add only matching scored pieces up to cap
      for (const item of scored) {
        if (topSet.size >= slotCandidateCap) break;
        topSet.add(item.piece);
      }
      candidatesBySlot[slot] = Array.from(topSet).slice(0, slotCandidateCap);
      continue;
    }

    for (const item of scored.slice(0, extendedTime ? 9 : 7)) {
      topSet.add(item.piece);
    }

    // Skill-Point Bingo Nomination across ALL allowed ranks (low / high / g) rather than dumping every piece
    if (prioritizeSameSkillPoints) {
      const seenRankPointFamilies = new Set<string>();
      for (const t of targets) {
        const usesFivePt = hasFivePointDeco(t.skillId);
        const byPointBucket = new Map<number, ArmorPiece[]>();
        for (const p of eligible) {
          const pts = p.skills[t.skillId] || 0;
          if (pts <= 0) continue;
          if (!byPointBucket.has(pts)) byPointBucket.set(pts, []);
          byPointBucket.get(pts)!.push(p);
        }
        const sortedTiers = Array.from(byPointBucket.keys()).sort((a, b) => {
          const bingoDiff =
            getBingoBonusForPoints(b, t.points, usesFivePt) -
            getBingoBonusForPoints(a, t.points, usesFivePt);
          if (Math.abs(bingoDiff) > 0.25) return bingoDiff;
          return b - a;
        });

        for (const ptsTier of sortedTiers.slice(0, t.points >= 20 ? 5 : 4)) {
          const tierList = byPointBucket.get(ptsTier)!;
          for (const rk of allowedRanks) {
            const rankMatches = tierList
              .filter((p) => p.rank === rk)
              .sort((a, b) => {
                const effA = a.slots * 2.8 + a.rarity * 0.6 + a.defense * 0.005;
                const effB = b.slots * 2.8 + b.rarity * 0.6 + b.defense * 0.005;
                return effB - effA;
              });
            for (const candidate of rankMatches.slice(0, 2)) {
              if (topSet.size >= slotCandidateCap - 3) break;
              const fam = extractArmorFamilyName(candidate.name);
              const rkKey = `${t.skillId}:${ptsTier}:${rk}:${fam}`;
              if (!topSet.has(candidate) && !seenRankPointFamilies.has(rkKey)) {
                seenRankPointFamilies.add(rkKey);
                topSet.add(candidate);
                break;
              }
            }
          }
        }
      }
    }

    // Family-diverse sampling across top viable pieces so distinct families enter candidates
    const seenFamilies = new Set<string>(Array.from(topSet).map((p) => extractArmorFamilyName(p.name)));
    const diversePool = scored.slice(0, 80);
    const orderedDiverse = slotRng ? seededShuffle(diversePool, slotRng) : diversePool;
    for (const item of orderedDiverse) {
      if (topSet.size >= slotCandidateCap - 3) break;
      if (!seenFamilies.has(item.family) && (item.relevance > 2 || item.piece.slots >= 2)) {
        seenFamilies.add(item.family);
        topSet.add(item.piece);
      }
    }

    // Ensure top specialists for each individual target skill are kept
    for (const t of targets) {
      const specialists = eligible
        .filter((p) => (p.skills[t.skillId] || 0) > 0 && !topSet.has(p))
        .sort((a, b) => {
          const scoreA = (a.skills[t.skillId] || 0) * 3 + a.slots * 1.6 + a.defense * 0.005;
          const scoreB = (b.skills[t.skillId] || 0) * 3 + b.slots * 1.6 + b.defense * 0.005;
          return scoreB - scoreA;
        });
      for (const sp of specialists.slice(0, 3)) {
        if (topSet.size >= slotCandidateCap - 2) break;
        topSet.add(sp);
      }
    }

    // Preserve bridge-linked armor family pieces so cross-family synergies stay intact
    if (bridgeFamilies.size > 0) {
      const bridgeItems = scored
        .filter((s) => bridgeFamilies.has(s.family) && !topSet.has(s.piece))
        .slice(0, 5);
      for (const item of bridgeItems) {
        if (topSet.size >= slotCandidateCap - 2) break;
        topSet.add(item.piece);
      }
    }

    // Nominate Chakra 3-slot piece as clean filler + top 3-slot pieces (skipped when special/piercing excluded)
    if (!excludeSpecialAndPiercing) {
      const chakraFiller = eligible.find((p) => isChakraArmor(p));
      if (chakraFiller && !topSet.has(chakraFiller) && topSet.size < slotCandidateCap) {
        topSet.add(chakraFiller);
      }
    }
    const extra3Slots = scored
      .filter((s) => s.piece.slots === 3 && !topSet.has(s.piece))
      .slice(0, 2);
    for (const item of extra3Slots) {
      if (topSet.size >= slotCandidateCap) break;
      topSet.add(item.piece);
    }

    // Retain Torso Inc pieces in Head/Arms/Waist/Legs unless excluded by Step 4 = None
    if (slot !== 'chest' && !excludeSpecialAndPiercing) {
      const torsoKeepCount = hasHighTierTarget || bestChestTargetPts >= 3 ? 3 : 2;
      const extraTorsos = scored
        .filter((s) => s.piece.torsoInc && !topSet.has(s.piece))
        .slice(0, torsoKeepCount);
      for (const item of extraTorsos) {
        if (topSet.size >= slotCandidateCap) break;
        topSet.add(item.piece);
      }
    }

    // Retain obtainable 10+ / 15+ point solo piercings (e.g. Sword Saint, Barrage, Ambitious, Hawkeye)
    // in the head candidate pool and keep target-matching piercings guaranteed ahead of the cap slice.
    const mustKeepHeadPiercings: ArmorPiece[] = [];
    if (slot === 'head' && !excludeSpecialAndPiercing) {
      const tenPtPiercings = eligible
        .filter(
          (p) =>
            isPiercingOrHeadSoloPiece(p) &&
            !UNOBTAINABLE_DUMMY_IDS.has(p.id) &&
            Object.entries(p.skills).some(
              ([sk, pts]) =>
                pts >= 10 &&
                !LOW_VALUE_FILLER_SKILLS.has(sk) &&
                !excludedSkillSet?.has(sk) &&
                isSkillAllowedForClass(sk, hunterClass)
            )
        )
        .sort((a, b) => {
          const aMatchesTarget = targets.some((t) => (a.skills[t.skillId] || 0) >= 10) ? 1 : 0;
          const bMatchesTarget = targets.some((t) => (b.skills[t.skillId] || 0) >= 10) ? 1 : 0;
          if (bMatchesTarget !== aMatchesTarget) return bMatchesTarget - aMatchesTarget;
          const aMaxPts = Math.max(0, ...Object.values(a.skills));
          const bMaxPts = Math.max(0, ...Object.values(b.skills));
          if (bMaxPts !== aMaxPts) return bMaxPts - aMaxPts;
          const aCombat = Object.entries(a.skills).some(
            ([sk, pts]) => pts >= 10 && COMBAT_RELEVANT_BONUS_SKILLS.has(sk)
          )
            ? 1
            : 0;
          const bCombat = Object.entries(b.skills).some(
            ([sk, pts]) => pts >= 10 && COMBAT_RELEVANT_BONUS_SKILLS.has(sk)
          )
            ? 1
            : 0;
          if (bCombat !== aCombat) return bCombat - aCombat;
          return b.rarity - a.rarity || b.defense - a.defense;
        })
        .slice(0, 4);
      for (const pc of tenPtPiercings) {
        mustKeepHeadPiercings.push(pc);
        topSet.add(pc);
      }
    }

    if (slotRng) {
      const remainingViable = seededShuffle(
        scored.slice(0, 56).filter((s) => !topSet.has(s.piece)),
        slotRng
      );
      for (const item of remainingViable) {
        if (topSet.size >= slotCandidateCap) break;
        topSet.add(item.piece);
      }
      const relevanceMap = new Map(scored.map((s) => [s.piece.id, s.relevance]));
      const ordered = Array.from(topSet).sort((a, b) => {
        const aTargetPierc =
          mustKeepHeadPiercings.includes(a) && targets.some((t) => (a.skills[t.skillId] || 0) >= 10)
            ? 1
            : 0;
        const bTargetPierc =
          mustKeepHeadPiercings.includes(b) && targets.some((t) => (b.skills[t.skillId] || 0) >= 10)
            ? 1
            : 0;
        if (bTargetPierc !== aTargetPierc) return bTargetPierc - aTargetPierc;
        const rA = (relevanceMap.get(a.id) || 0) + (slotRng() - 0.5) * 8;
        const rB = (relevanceMap.get(b.id) || 0) + (slotRng() - 0.5) * 8;
        return rB - rA;
      });
      // Guarantee retained piercings survive slotCandidateCap truncation
      const keptIds = new Set(mustKeepHeadPiercings.map((p) => p.id));
      const merged = [
        ...ordered.filter((p) => keptIds.has(p.id)),
        ...ordered.filter((p) => !keptIds.has(p.id)),
      ];
      candidatesBySlot[slot] = merged.slice(0, slotCandidateCap);
    } else if (mustKeepHeadPiercings.length > 0) {
      const targetPierc = mustKeepHeadPiercings.filter((p) =>
        targets.some((t) => (p.skills[t.skillId] || 0) >= 10)
      );
      const otherPierc = mustKeepHeadPiercings.filter(
        (p) => !targets.some((t) => (p.skills[t.skillId] || 0) >= 10)
      );
      const keptIds = new Set(mustKeepHeadPiercings.map((p) => p.id));
      const nonPierc = Array.from(topSet).filter((p) => !keptIds.has(p.id));
      // Target-matching 10+/15+ piercings go near the front so DFS evaluates them before maxEvals runs out
      candidatesBySlot[slot] = [...targetPierc, ...nonPierc, ...otherPierc].slice(
        0,
        slotCandidateCap
      );
    } else {
      candidatesBySlot[slot] = Array.from(topSet).slice(0, slotCandidateCap);
    }
  }

  const impossible = ARMOR_SLOTS.some((s) => candidatesBySlot[s].length === 0);

  const totalPossibleTorsoInc = (['head', 'arms', 'waist', 'legs'] as ArmorSlot[]).filter((s) =>
    candidatesBySlot[s].some((p) => p.torsoInc)
  ).length;
  const maxTorsoMult = 1 + totalPossibleTorsoInc;

  const suffixMaxArmorPts: Record<string, number>[] = Array.from({ length: 6 }, () => ({}));
  const suffixMaxSlots: number[] = Array(6).fill(0);
  const suffixMaxTorsoInc: number[] = Array(6).fill(0);

  if (!impossible) {
    for (let i = 4; i >= 0; i--) {
      const slot = ARMOR_SLOTS[i];
      const mult = slot === 'chest' ? maxTorsoMult : 1;
      suffixMaxSlots[i] =
        suffixMaxSlots[i + 1] + Math.max(...candidatesBySlot[slot].map((p) => p.slots));
      suffixMaxTorsoInc[i] =
        suffixMaxTorsoInc[i + 1] +
        (slot !== 'chest' && candidatesBySlot[slot].some((p) => p.torsoInc) ? 1 : 0);
      for (const t of targets) {
        const bestPiecePts = Math.max(
          0,
          ...candidatesBySlot[slot].map((p) => (p.skills[t.skillId] || 0) * mult)
        );
        suffixMaxArmorPts[i][t.skillId] = (suffixMaxArmorPts[i + 1][t.skillId] || 0) + bestPiecePts;
      }
    }
  }

  // Assemble complete 5-piece full armor sets (matching-class BM+BM-helm or Gunner+G-cap)
  // so full sets like Ceanataur X / Hermitaur Z / Rathalos X are never dropped by per-slot caps or DFS branch limits.
  const fullFamilySets: Record<ArmorSlot, ArmorPiece>[] = [];
  if (!impossible) {
    const famBuckets = new Map<string, Record<ArmorSlot, ArmorPiece[]>>();
    for (const s of ARMOR_SLOTS) {
      for (const p of fullPoolEligibleBySlot[s]) {
        const fam = extractArmorFamilyName(p.name);
        let entry = famBuckets.get(fam);
        if (!entry) {
          entry = { head: [], chest: [], arms: [], waist: [], legs: [] };
          famBuckets.set(fam, entry);
        }
        entry[s].push(p);
      }
    }

    const prefSet = new Set(
      preferredFamilies.map((f) => resolveArmorFamilyAlias(f).toLowerCase())
    );

    const candidateFams = Array.from(famBuckets.entries())
      .filter(([, slotsMap]) => ARMOR_SLOTS.every((s) => slotsMap[s].length > 0))
      .sort(([famA], [famB]) => {
        const prefA = prefSet.has(famA.toLowerCase()) ? 0 : 1;
        const prefB = prefSet.has(famB.toLowerCase()) ? 0 : 1;
        return prefA - prefB;
      });

    for (const [, slotsMap] of candidateFams) {
      const picked = {} as Record<ArmorSlot, ArmorPiece>;
      for (const s of ARMOR_SLOTS) {
        const list = [...slotsMap[s]].sort((a, b) => {
          if (s === 'head') {
            const roleA = getArmorPieceClassRole(a, armorCatalog) === hunterClass ? 0 : 1;
            const roleB = getArmorPieceClassRole(b, armorCatalog) === hunterClass ? 0 : 1;
            if (roleA !== roleB) return roleA - roleB;
          }
          if (b.slots !== a.slots) return b.slots - a.slots;
          return b.defense - a.defense;
        });
        picked[s] = list[0];
      }
      fullFamilySets.push(picked);
    }
  }

  return {
    impossible,
    candidatesBySlot,
    fullFamilySets,
    maxDecoPtsPerSlot,
    maxTorsoMult,
    suffixMaxArmorPts,
    suffixMaxSlots,
    suffixMaxTorsoInc,
  };
}

/**
 * Collect feasible 5-piece armor combinations across diverse head/chest branches without getting stuck on branch #1.
 */
function collectFeasibleSets(
  ctx: ReturnType<typeof prepareSearchContext>,
  options: SearchSetsOptions,
  maxEvals: number
): Record<ArmorSlot, ArmorPiece>[] {
  const {
    targets,
    weaponSlots,
    preferredFamilies = [],
    requiredSpecialQueries = [],
    maxDistinctFamilies,
    randomSeed = 0,
  } = options;
  const { candidatesBySlot, maxDecoPtsPerSlot, maxTorsoMult, suffixMaxArmorPts, suffixMaxSlots, suffixMaxTorsoInc } =
    ctx;

  const resolvedUnique = Array.from(
    new Set(preferredFamilies.map((f) => resolveArmorFamilyAlias(f)).filter((f) => f !== 'any'))
  );
  const distinctTargetFamilies = resolvedUnique.filter(
    (fam) =>
      !resolvedUnique.some(
        (other) => other !== fam && other.toLowerCase().startsWith(`${fam.toLowerCase()} `)
      )
  );
  const resolvedSpecialQueries = Array.from(
    new Set(requiredSpecialQueries.map((f) => resolveArmorFamilyAlias(f)).filter((f) => f && f !== 'any' && f !== 'none'))
  );

  // Precompute which slots can satisfy each required Step 4 query for zero-waste branch pruning
  const slotOnlyRequiredQueries: Record<ArmorSlot, string[]> = {
    head: [],
    chest: [],
    arms: [],
    waist: [],
    legs: [],
  };
  for (const reqQ of resolvedSpecialQueries) {
    const matchingSlots = ARMOR_SLOTS.filter((s) =>
      candidatesBySlot[s].some((p) => doesArmorPieceMatchQuery(p, reqQ))
    );
    if (matchingSlots.length === 0) {
      return [];
    }
    if (matchingSlots.length === 1) {
      slotOnlyRequiredQueries[matchingSlots[0]].push(reqQ);
    }
  }

  const combos: Record<ArmorSlot, ArmorPiece>[] = [];
  const seenKeys = new Set<string>();
  const chosen: Partial<Record<ArmorSlot, ArmorPiece>> = {};

  // Inject feasible complete 5-piece full sets first (skipped when compoundOnly is active)
  if (!options.compoundOnly) {
    for (const fullSet of ctx.fullFamilySets) {
      if (combos.length >= maxEvals) break;
      if (resolvedSpecialQueries.length > 0) {
        const satisfiesSpecial = resolvedSpecialQueries.every((reqQ) =>
          ARMOR_SLOTS.some((s) => doesArmorPieceMatchQuery(fullSet[s], reqQ))
        );
        if (!satisfiesSpecial) continue;
      }
    const finalMult =
      1 +
      (['head', 'arms', 'waist', 'legs'] as ArmorSlot[]).filter((s) => fullSet[s].torsoInc).length;
    const contCaps = [
      fullSet.head.slots,
      fullSet.chest.slots,
      fullSet.arms.slots,
      fullSet.waist.slots,
      fullSet.legs.slots,
      weaponSlots,
    ];
    let discreteOk = true;
    for (const t of targets) {
      const armorPts =
        (fullSet.head.skills[t.skillId] || 0) +
        (fullSet.chest.skills[t.skillId] || 0) * finalMult +
        (fullSet.arms.skills[t.skillId] || 0) +
        (fullSet.waist.skills[t.skillId] || 0) +
        (fullSet.legs.skills[t.skillId] || 0);
      const deficit = t.points - armorPts;
      if (deficit <= 0) continue;
      const decos = getDecosForSkill(t.skillId);
      if (decos.length === 0) {
        discreteOk = false;
        break;
      }
      let maxDiscrete = 0;
      for (let ci = 0; ci < contCaps.length; ci++) {
        let remC = contCaps[ci];
        if (remC <= 0) continue;
        const mult = ci === 1 ? finalMult : 1;
        for (const d of decos) {
          if (d.slotsRequired <= remC) {
            const cnt = Math.floor(remC / d.slotsRequired);
            maxDiscrete += cnt * d.primaryPoints * mult;
            remC -= cnt * d.slotsRequired;
          }
        }
      }
      if (maxDiscrete < deficit) {
        discreteOk = false;
        break;
      }
    }
    if (!discreteOk) continue;
    const key = ARMOR_SLOTS.map((s) => fullSet[s].id).join('|');
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        combos.push(fullSet);
      }
    }
  }

  function dfs(
    slotIdx: number,
    accRawPts: Record<string, number>,
    accSlots: number,
    torsoCount: number,
    branchLimit: number,
    branchCounter: { count: number },
    chestCap: number,
    armCap: number
  ) {
    if (combos.length >= maxEvals || branchCounter.count >= branchLimit) return;

    if (slotIdx === 5) {
      const setObj = { ...(chosen as Record<ArmorSlot, ArmorPiece>) };

      // Enforce required special/piercing/Torso Inc/<4 set selections when chosen in Step 4
      if (resolvedSpecialQueries.length > 0) {
        const satisfiesSpecial = resolvedSpecialQueries.every((reqQ) =>
          ARMOR_SLOTS.some((s) => doesArmorPieceMatchQuery(setObj[s], reqQ))
        );
        if (!satisfiesSpecial) return;
      }

      // Enforce compound-only (at least 2 distinct armor families) when enabled
      if (options.compoundOnly) {
        const setFams = new Set(ARMOR_SLOTS.map((s) => extractArmorFamilyName(setObj[s].name)));
        if (setFams.size < 2) return;
      }

      // Enforce max distinct families when Wildcard is OFF (no extra stray wildcard family)
      if (maxDistinctFamilies && maxDistinctFamilies > 0) {
        const setFams = new Set(ARMOR_SLOTS.map((s) => extractArmorFamilyName(setObj[s].name)));
        if (setFams.size > maxDistinctFamilies) return;
      }

      const finalMult =
        1 +
        (['head', 'arms', 'waist', 'legs'] as ArmorSlot[]).filter((s) => setObj[s].torsoInc).length;
      const contCaps = [
        setObj.head.slots,
        setObj.chest.slots,
        setObj.arms.slots,
        setObj.waist.slots,
        setObj.legs.slots,
        weaponSlots,
      ];
      let discreteOk = true;
      for (const t of targets) {
        const armorPts =
          (setObj.head.skills[t.skillId] || 0) +
          (setObj.chest.skills[t.skillId] || 0) * finalMult +
          (setObj.arms.skills[t.skillId] || 0) +
          (setObj.waist.skills[t.skillId] || 0) +
          (setObj.legs.skills[t.skillId] || 0);
        const deficit = t.points - armorPts;
        if (deficit <= 0) continue;
        const decos = getDecosForSkill(t.skillId);
        if (decos.length === 0) {
          discreteOk = false;
          break;
        }
        // Max points achievable respecting discrete container capacities & chest Torso Inc multiplier
        let maxDiscrete = 0;
        for (let ci = 0; ci < contCaps.length; ci++) {
          let remC = contCaps[ci];
          if (remC <= 0) continue;
          const mult = ci === 1 ? finalMult : 1;
          for (const d of decos) {
            if (d.slotsRequired <= remC) {
              const cnt = Math.floor(remC / d.slotsRequired);
              maxDiscrete += cnt * d.primaryPoints * mult;
              remC -= cnt * d.slotsRequired;
            }
          }
        }
        if (maxDiscrete < deficit) {
          discreteOk = false;
          break;
        }
      }
      if (!discreteOk) return;

      const key = ARMOR_SLOTS.map((s) => setObj[s].id).join('|');
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        combos.push(setObj);
        branchCounter.count += 1;
      }
      return;
    }

    const slot = ARMOR_SLOTS[slotIdx];
    const reqForSlot = slotOnlyRequiredQueries[slot];
    const pieces =
      reqForSlot.length > 0
        ? candidatesBySlot[slot].filter((p) => reqForSlot.every((q) => doesArmorPieceMatchQuery(p, q)))
        : candidatesBySlot[slot];

    for (const piece of pieces) {
      if (combos.length >= maxEvals || branchCounter.count >= branchLimit) break;

      // Early pruning for Wildcard OFF max distinct families
      if (maxDistinctFamilies && maxDistinctFamilies > 0) {
        const curFams = new Set<string>();
        for (let i = 0; i < slotIdx; i++) {
          const prevPiece = chosen[ARMOR_SLOTS[i]];
          if (prevPiece) curFams.add(extractArmorFamilyName(prevPiece.name));
        }
        curFams.add(extractArmorFamilyName(piece.name));
        if (curFams.size > maxDistinctFamilies) continue;
      }

      const nextTorso = torsoCount + (slot !== 'chest' && piece.torsoInc ? 1 : 0);
      const maxPossibleFinalMult = 1 + nextTorso + suffixMaxTorsoInc[slotIdx + 1];
      const nextSlots = accSlots + piece.slots;
      const totalRemSlots = nextSlots + suffixMaxSlots[slotIdx + 1] + weaponSlots;

      let feasible = true;
      for (const t of targets) {
        const chosenChestPts =
          slotIdx === 1
            ? (piece.skills[t.skillId] || 0) * maxPossibleFinalMult
            : slotIdx > 1
            ? ((chosen.chest?.skills[t.skillId] || 0) * maxPossibleFinalMult)
            : 0;
        const nonChestAcc =
          (accRawPts[t.skillId] || 0) +
          (slot === 'chest' ? 0 : piece.skills[t.skillId] || 0);
        // suffixMaxArmorPts[1] includes chest * maxTorsoMult; when slotIdx === 0 replace suffixMaxArmorPts[1] chest part with maxPossibleFinalMult if needed
        const remArmor =
          slotIdx === 0
            ? (suffixMaxArmorPts[1][t.skillId] || 0)
            : (suffixMaxArmorPts[slotIdx + 1][t.skillId] || 0);
        const maxAchievableArmor = nonChestAcc + chosenChestPts + remArmor;
        const maxDecoGain =
          totalRemSlots * (maxDecoPtsPerSlot[t.skillId] || 0) * maxPossibleFinalMult;
        if (maxAchievableArmor + maxDecoGain + 0.01 < t.points) {
          feasible = false;
          break;
        }
      }
      if (!feasible) continue;

      chosen[slot] = piece;
      let nextPts = accRawPts;
      if (slot !== 'chest') {
        let cloned = false;
        for (const t of targets) {
          const val = piece.skills[t.skillId] || 0;
          if (val !== 0) {
            if (!cloned) {
              nextPts = { ...accRawPts };
              cloned = true;
            }
            nextPts[t.skillId] = (nextPts[t.skillId] || 0) + val;
          }
        }
      }

      if (slotIdx === 1) {
        const chestCounter = { count: 0 };
        dfs(
          slotIdx + 1,
          nextPts,
          nextSlots,
          nextTorso,
          chestCap,
          chestCounter,
          chestCap,
          armCap
        );
        branchCounter.count += chestCounter.count;
      } else if (slotIdx === 2) {
        const armCounter = { count: 0 };
        dfs(
          slotIdx + 1,
          nextPts,
          nextSlots,
          nextTorso,
          armCap,
          armCounter,
          chestCap,
          armCap
        );
        branchCounter.count += armCounter.count;
      } else if (slotIdx === 3) {
        const waistCounter = { count: 0 };
        const waistCap = Math.max(2, Math.ceil(armCap / 3));
        dfs(
          slotIdx + 1,
          nextPts,
          nextSlots,
          nextTorso,
          waistCap,
          waistCounter,
          chestCap,
          armCap
        );
        branchCounter.count += waistCounter.count;
      } else {
        dfs(
          slotIdx + 1,
          nextPts,
          nextSlots,
          nextTorso,
          branchLimit,
          branchCounter,
          chestCap,
          armCap
        );
      }
    }
  }

  // Pass 1: explore head/chest/arms branches evenly so diverse chest/arms/waist/legs families surface
  const headPiecesRaw = candidatesBySlot.head;
  const headPieces =
    slotOnlyRequiredQueries.head.length > 0
      ? headPiecesRaw.filter((p) =>
          slotOnlyRequiredQueries.head.every((q) => doesArmorPieceMatchQuery(p, q))
        )
      : headPiecesRaw;
  const branchCount = Math.max(1, headPieces.length);
  const perHeadCap =
    branchCount === 1 ? maxEvals : Math.max(85, Math.ceil(maxEvals / Math.min(branchCount, 18)));
  const chestBranchDenom = Math.min(Math.max(1, candidatesBySlot.chest.length), 11);
  const chestCap =
    candidatesBySlot.chest.length <= 1
      ? perHeadCap
      : Math.max(18, Math.ceil(perHeadCap / chestBranchDenom));
  const armCap =
    candidatesBySlot.arms.length <= 1
      ? chestCap
      : Math.max(7, Math.ceil(chestCap / 3));

  let orderedHeads =
    randomSeed > 0 ? seededShuffle(headPieces, createSeededRng(randomSeed + 99)) : [...headPieces];
  if (distinctTargetFamilies.length > 0 || resolvedSpecialQueries.length > 0) {
    orderedHeads.sort((a, b) => {
      const aSpec = resolvedSpecialQueries.some((q) => doesArmorPieceMatchQuery(a, q)) ? 0 : 1;
      const bSpec = resolvedSpecialQueries.some((q) => doesArmorPieceMatchQuery(b, q)) ? 0 : 1;
      if (aSpec !== bSpec) return aSpec - bSpec;
      const aMatch = distinctTargetFamilies.some((f) => doesPieceMatchFamilyQuery(a.name, f))
        ? 0
        : 1;
      const bMatch = distinctTargetFamilies.some((f) => doesPieceMatchFamilyQuery(b.name, f))
        ? 0
        : 1;
      return aMatch - bMatch;
    });
  }

  for (const headPiece of orderedHeads) {
    if (combos.length >= maxEvals) break;
    const totalRemSlots = headPiece.slots + suffixMaxSlots[1] + weaponSlots;
    let feasible = true;
    for (const t of targets) {
      const maxArmor = (headPiece.skills[t.skillId] || 0) + (suffixMaxArmorPts[1][t.skillId] || 0);
      const maxDecoGain = totalRemSlots * (maxDecoPtsPerSlot[t.skillId] || 0) * maxTorsoMult;
      if (maxArmor + maxDecoGain + 0.01 < t.points) {
        feasible = false;
        break;
      }
    }
    if (!feasible) continue;

    chosen.head = headPiece;
    const accPts: Record<string, number> = {};
    for (const t of targets) {
      const val = headPiece.skills[t.skillId] || 0;
      if (val !== 0) accPts[t.skillId] = val;
    }

    const counter = { count: 0 };
    dfs(
      1,
      accPts,
      headPiece.slots,
      headPiece.torsoInc ? 1 : 0,
      perHeadCap,
      counter,
      chestCap,
      armCap
    );
  }

  // If budget remains, widen chest/arm limits cleanly to fill remaining combos
  if (combos.length < maxEvals) {
    dfs(
      0,
      {},
      0,
      0,
      maxEvals - combos.length,
      { count: 0 },
      Math.max(48, chestCap * 3),
      Math.max(16, armCap * 3)
    );
  }

  return combos;
}

function getSolutionWeaponSlotsUsed(sol: ArmorSetSolution): number {
  return sol.placements
    .filter((p) => p.container === 'weapon')
    .reduce((sum, p) => sum + p.decoration.slotsRequired, 0);
}

function selectDiverseSolutions(
  pool: ArmorSetSolution[],
  maxResults: number,
  randomSeed = 0
): ArmorSetSolution[] {
  const limit = maxResults > 0 && Number.isFinite(maxResults) ? maxResults : pool.length;
  const sorted = [...pool].sort((a, b) => {
    if (Math.abs(b.score - a.score) > 0.001) return b.score - a.score;
    const wsDiff = getSolutionWeaponSlotsUsed(a) - getSolutionWeaponSlotsUsed(b);
    if (wsDiff !== 0) return wsDiff;
    return b.totalDefense - a.totalDefense;
  });
  if (randomSeed === 0 || limit >= sorted.length) {
    return sorted.slice(0, limit);
  }

  const selected: ArmorSetSolution[] = [];
  const skipped: ArmorSetSolution[] = [];
  const pieceUsageCount = new Map<string, number>();

  for (const sol of sorted) {
    if (selected.length >= limit) break;
    const coreSlots: ArmorSlot[] = ['chest', 'arms', 'waist', 'legs'];
    const overused = coreSlots.some((s) => (pieceUsageCount.get(sol.pieces[s].id) || 0) >= 3);
    if (overused) {
      skipped.push(sol);
      continue;
    }
    selected.push(sol);
    for (const s of coreSlots) {
      const pid = sol.pieces[s].id;
      pieceUsageCount.set(pid, (pieceUsageCount.get(pid) || 0) + 1);
    }
  }

  for (const sol of skipped) {
    if (selected.length >= limit) break;
    selected.push(sol);
  }

  return selected;
}

export interface ArmorRedundancyGroup {
  primary: ArmorSetSolution;
  redundant: ArmorSetSolution[];
}

export function isFullSingleFamilySet(sol: ArmorSetSolution): boolean {
  const fams = new Set(ARMOR_SLOTS.map((s) => extractArmorFamilyName(sol.pieces[s].name)));
  return fams.size === 1;
}

/**
 * Group solutions so all distinct relevant armor sets appear upfront, while redundant sets
 * (sharing >= 4 of 5 armor pieces with a higher-ranked primary set) collapse behind "Show more".
 * Complete 5-piece single-family full armor sets are never collapsed behind mixed sets.
 */
export function groupSolutionsByRedundancy(
  solutions: ArmorSetSolution[],
  lockedSlotCount = 0
): ArmorRedundancyGroup[] {
  if (solutions.length === 0) return [];
  if (lockedSlotCount >= 3) {
    return solutions.map((primary) => ({ primary, redundant: [] }));
  }

  const groups: ArmorRedundancyGroup[] = [];
  for (const sol of solutions) {
    const solIsFull = isFullSingleFamilySet(sol);
    let matchedGroup: ArmorRedundancyGroup | null = null;
    if (!solIsFull) {
      for (const g of groups) {
        // Keep distinct Torso Inc multipliers (1x vs 2x vs 3x) and distinct Torso Inc chests visible
        if (g.primary.torsoIncMultiplier !== sol.torsoIncMultiplier) continue;
        if (
          sol.torsoIncMultiplier > 1 &&
          g.primary.pieces.chest.id !== sol.pieces.chest.id
        ) {
          continue;
        }
        let shared = 0;
        for (const slot of ARMOR_SLOTS) {
          const a = g.primary.pieces[slot];
          const b = sol.pieces[slot];
          if (a.id === b.id) {
            shared += 1;
          } else if (a.torsoInc && b.torsoInc) {
            // Different-name / different-armor-level Torso Inc pieces in the same slot
            // are functionally identical (0 slots, no skills, same multiplier on same chest).
            shared += 1;
          }
        }
        if (shared >= 4) {
          matchedGroup = g;
          break;
        }
      }
    }
    if (matchedGroup) {
      matchedGroup.redundant.push(sol);
    } else {
      groups.push({ primary: sol, redundant: [] });
    }
  }
  return groups;
}

export function computeGenerationStats(
  checkedSets: number,
  evalBudget: number,
  totalViableSets: number,
  solutions: ArmorSetSolution[],
  targets: { skillId: string; points: number }[] = [],
  hunterClass?: 'blademaster' | 'gunner'
): SearchGenerationStats {
  const count = solutions.length;
  if (count === 0) {
    return {
      checkedSets,
      evalBudget,
      totalViableSets,
      viableRatePct: checkedSets > 0 ? (totalViableSets / checkedSets) * 100 : 0,
      returnedSets: 0,
      exactFitSets: 0,
      tightFitSets: 0,
      extraActiveSets: 0,
      avgActiveSkills: 0,
      avgUnbuildablePts: 0,
      avgUnusedSlots: 0,
      avgSlotEfficiency: 0,
      multiPointDecoPct: 0,
      avgInnatePoints: 0,
    };
  }

  const targetSet = new Set(targets.map((t) => t.skillId));
  let exactFitSets = 0;
  let tightFitSets = 0;
  let extraActiveSets = 0;
  let totalActiveSkills = 0;
  let totalUnbuildable = 0;
  let totalUnused = 0;
  let sumEff = 0;
  let totalDecos = 0;
  let multiPointDecos = 0;
  let totalInnatePts = 0;

  for (const s of solutions) {
    if (s.unusedSlots === 0) exactFitSets += 1;
    if (s.unusedSlots <= 1) tightFitSets += 1;
    totalActiveSkills += s.activatedSkills.length;
    if (s.activatedSkills.some((a) => a.targetPoints === null)) extraActiveSets += 1;
    totalUnbuildable += computeUnbuildableMetrics(
      s.finalPoints,
      s.unusedSlots,
      targetSet,
      hunterClass
    ).unbuiltPts;
    totalUnused += s.unusedSlots;

    const effPts = s.placements.reduce((acc, p) => acc + p.effectivePoints, 0);
    sumEff += s.usedSlots > 0 ? effPts / s.usedSlots : 2.0;

    for (const p of s.placements) {
      totalDecos += 1;
      if (p.decoration.primaryPoints >= 2) multiPointDecos += 1;
    }

    for (const a of s.activatedSkills) {
      totalInnatePts += Math.max(0, s.basePoints[a.skillId] || 0);
    }
  }

  return {
    checkedSets,
    evalBudget,
    totalViableSets,
    viableRatePct: checkedSets > 0 ? (totalViableSets / checkedSets) * 100 : 0,
    returnedSets: count,
    exactFitSets,
    tightFitSets,
    extraActiveSets,
    avgActiveSkills: totalActiveSkills / count,
    avgUnbuildablePts: totalUnbuildable / count,
    avgUnusedSlots: totalUnused / count,
    avgSlotEfficiency: sumEff / count,
    multiPointDecoPct: totalDecos > 0 ? (multiPointDecos / totalDecos) * 100 : 100,
    avgInnatePoints: totalInnatePts / count,
  };
}

function filterCleanActiveSolutions(
  pool: ArmorSetSolution[],
  targets: { skillId: string; points: number }[],
  hunterClass: 'blademaster' | 'gunner'
): ArmorSetSolution[] {
  if (pool.length === 0) return [];
  const targetSet = new Set(targets.map((t) => t.skillId));

  // Skip sets carrying excessive unbuildable partial points that cannot activate simultaneously
  const lowClutter = pool.filter((s) => {
    const m = computeUnbuildableMetrics(s.finalPoints, s.unusedSlots, targetSet, hunterClass);
    return m.unbuiltPts <= 14 && m.unbuiltCount <= 3 && m.strictlyUnbuildablePts <= 12;
  });
  if (lowClutter.length > 0) return lowClutter;

  const moderateClutter = pool.filter((s) => {
    const m = computeUnbuildableMetrics(s.finalPoints, s.unusedSlots, targetSet, hunterClass);
    return m.unbuiltPts <= 20 && m.unbuiltCount <= 4 && m.strictlyUnbuildablePts <= 18;
  });
  return moderateClutter.length > 0 ? moderateClutter : pool;
}

export function computeFlexibleMaxEvals(
  options: Pick<
    SearchSetsOptions,
    | 'maxEvals'
    | 'extendedTime'
    | 'flexibleBudget'
    | 'targets'
    | 'allowedRanks'
    | 'weaponSlots'
    | 'lockedPieces'
    | 'strictPreferredFamilies'
  >,
  ctx: ReturnType<typeof prepareSearchContext>
): number {
  const base = options.maxEvals ?? (options.extendedTime ? 3200 : 1600);
  const candidateSpace = ARMOR_SLOTS.reduce(
    (prod, s) => Math.min(200_000, prod * Math.max(1, ctx.candidatesBySlot[s].length)),
    1
  );
  if (candidateSpace <= base) {
    return Math.max(1, candidateSpace);
  }
  if (options.flexibleBudget === false) {
    return base;
  }

  const extraTargets = Math.max(0, options.targets.length - 2);
  const hasTwenty = options.targets.some((t) => t.points >= 20);
  const hasFifteen = options.targets.some((t) => t.points >= 15);
  const lockCount = Object.values(options.lockedPieces || {}).filter(Boolean).length;

  let bonus = extraTargets * 600;
  if (hasTwenty) bonus += 1200;
  else if (hasFifteen) bonus += 600;
  if (options.allowedRanks.length >= 3) bonus += 750;
  else if (options.allowedRanks.length === 2) bonus += 400;
  if (options.weaponSlots > 0) bonus += 400;
  if (lockCount >= 2 || options.strictPreferredFamilies) {
    bonus = Math.round(bonus * 0.45);
  }

  const maxCap = base >= 5000 ? 8400 : base >= 3000 ? 5800 : 3600;
  return Math.min(candidateSpace, maxCap, base + bonus);
}

function runSinglePassSearchSync(
  armorCatalog: ArmorPiece[],
  options: SearchSetsOptions
): ArmorSetSolution[] {
  const { targets, maxUnusedSlots, maxResults = 24 } = options;
  if (targets.length === 0) return [];

  const ctx = prepareSearchContext(armorCatalog, options);
  if (ctx.impossible) return [];

  const poolFamilyCounts = buildPoolFamilyCounts(
    armorCatalog,
    options.hunterClass,
    options.allowedRanks
  );
  const enrichedOpts = { ...options, poolFamilyCounts, armorCatalogRef: armorCatalog };

  const effectiveMaxEvals = computeFlexibleMaxEvals(options, ctx);
  const combos = collectFeasibleSets(ctx, options, effectiveMaxEvals);
  const uniqueMap = new Map<string, ArmorSetSolution>();

  for (const pieces of combos) {
    const sol = optimizeDecorationsForSet(pieces, enrichedOpts);
    if (sol && !uniqueMap.has(sol.id)) {
      uniqueMap.set(sol.id, sol);
    }
  }

  const allUnique = Array.from(uniqueMap.values()).filter((s) => {
    if (!ARMOR_SLOTS.every((slot) => isPieceAllowedForClass(s.pieces[slot], options.hunterClass))) {
      return false;
    }
    if (options.compoundOnly && isFullSingleFamilySet(s)) {
      return false;
    }
    return true;
  });
  const strictMatches = allUnique.filter((s) => s.unusedSlots <= maxUnusedSlots);
  const rawPool = strictMatches.length > 0 ? strictMatches : allUnique;
  const cleanPool = filterCleanActiveSolutions(rawPool, targets, options.hunterClass);

  return selectDiverseSolutions(cleanPool, maxResults, options.randomSeed ?? 0);
}

/**
 * Unified single-pass active-skill armor set search (no open-slot packing).
 * Strictly prefers same-class & shared-BG headpieces first; only falls back to opposite-class
 * caps/helms if zero solutions exist without them.
 */
export function searchArmorSets(
  armorCatalog: ArmorPiece[],
  options: SearchSetsOptions
): ArmorSetSolution[] {
  const primary = runSinglePassSearchSync(armorCatalog, {
    ...options,
    allowOppositeClassHead: options.allowOppositeClassHead ?? false,
  });
  if (primary.length > 0 || options.allowOppositeClassHead) {
    return primary;
  }
  return runSinglePassSearchSync(armorCatalog, {
    ...options,
    allowOppositeClassHead: true,
  });
}

const yieldToMainThread = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

async function runSinglePassSearchAsync(
  armorCatalog: ArmorPiece[],
  options: SearchSetsOptions,
  callbacks: {
    signal?: AbortSignal;
    onProgress?: (info: SearchProgress) => void;
  } = {}
): Promise<ArmorSetSolution[]> {
  const { targets, maxUnusedSlots, maxResults = 24 } = options;
  const { signal, onProgress } = callbacks;

  if (targets.length === 0) return [];

  const startMs = performance.now();
  const ctx = prepareSearchContext(armorCatalog, options);
  if (ctx.impossible) return [];

  const poolFamilyCounts = buildPoolFamilyCounts(
    armorCatalog,
    options.hunterClass,
    options.allowedRanks
  );
  const enrichedOpts = { ...options, poolFamilyCounts, armorCatalogRef: armorCatalog };

  const effectiveMaxEvals = computeFlexibleMaxEvals(options, ctx);
  const combos = collectFeasibleSets(ctx, options, effectiveMaxEvals);
  const totalCombos = combos.length;
  if (totalCombos === 0) {
    onProgress?.({
      phase: 'optimizing',
      progress: 1,
      evaluated: 0,
      estimatedTotal: 0,
      foundCount: 0,
      elapsedMs: performance.now() - startMs,
      etaMs: 0,
      stats: computeGenerationStats(0, effectiveMaxEvals, 0, [], targets, options.hunterClass),
    });
    return [];
  }

  const baseSolutions: ArmorSetSolution[] = [];
  const CHUNK_MS = 12;

  let idx = 0;
  let wasAborted = false;
  while (idx < totalCombos) {
    if (signal?.aborted) {
      wasAborted = true;
      break;
    }
    const sliceStart = performance.now();
    while (idx < totalCombos && performance.now() - sliceStart < CHUNK_MS) {
      if (signal?.aborted) {
        wasAborted = true;
        break;
      }
      const sol = optimizeDecorationsForSet(combos[idx], enrichedOpts);
      if (sol) baseSolutions.push(sol);
      idx += 1;
    }
    if (wasAborted) break;

    const elapsedMs = performance.now() - startMs;
    const progress = Math.min(0.99, idx / totalCombos);
    const etaMs = progress > 0.02 ? (elapsedMs / progress) * (1 - progress) : 0;

    onProgress?.({
      phase: 'scanning',
      progress,
      evaluated: idx,
      estimatedTotal: totalCombos,
      foundCount: baseSolutions.length,
      elapsedMs,
      etaMs,
    });

    if (idx < totalCombos) {
      await yieldToMainThread();
    }
  }

  if (baseSolutions.length === 0 && wasAborted) return [];

  const uniqueMap = new Map<string, ArmorSetSolution>();
  for (const s of baseSolutions) {
    if (!uniqueMap.has(s.id)) uniqueMap.set(s.id, s);
  }

  const allUnique = Array.from(uniqueMap.values()).filter((s) => {
    if (!ARMOR_SLOTS.every((slot) => isPieceAllowedForClass(s.pieces[slot], options.hunterClass))) {
      return false;
    }
    if (options.compoundOnly && isFullSingleFamilySet(s)) {
      return false;
    }
    return true;
  });
  const totalUniqueViableSets = allUnique.length;
  const strictMatches = allUnique.filter((s) => s.unusedSlots <= maxUnusedSlots);
  const rawPool = strictMatches.length > 0 ? strictMatches : allUnique;
  const cleanPool = filterCleanActiveSolutions(rawPool, targets, options.hunterClass);
  const selected = selectDiverseSolutions(cleanPool, maxResults, options.randomSeed ?? 0);

  const stats = computeGenerationStats(
    totalCombos,
    effectiveMaxEvals,
    totalUniqueViableSets,
    selected,
    targets,
    options.hunterClass
  );

  onProgress?.({
    phase: 'optimizing',
    progress: 1,
    evaluated: totalCombos,
    estimatedTotal: totalCombos,
    foundCount: cleanPool.length,
    elapsedMs: performance.now() - startMs,
    etaMs: 0,
    stats,
  });

  return selected;
}

/**
 * Non-blocking chunked async armor set search with live progress & ETA estimation.
 * Strictly uses matching-class & shared-BG headpieces first; only falls back to opposite-class
 * caps/helms if zero matching-class solutions exist.
 */
export async function searchArmorSetsAsync(
  armorCatalog: ArmorPiece[],
  options: SearchSetsOptions,
  callbacks: {
    signal?: AbortSignal;
    onProgress?: (info: SearchProgress) => void;
  } = {}
): Promise<ArmorSetSolution[]> {
  const primary = await runSinglePassSearchAsync(
    armorCatalog,
    {
      ...options,
      allowOppositeClassHead: options.allowOppositeClassHead ?? false,
    },
    callbacks
  );
  if (callbacks.signal?.aborted || primary.length > 0 || options.allowOppositeClassHead) {
    return primary;
  }
  return runSinglePassSearchAsync(
    armorCatalog,
    {
      ...options,
      allowOppositeClassHead: true,
    },
    callbacks
  );
}

/**
 * Evaluate whether switching between Non-Weapon Tight (0s) and Weapon Dependent (3s)
 * unlocks a previously impossible build, achieves the same skills without weapon slots,
 * or produces a generally higher-efficiency build.
 */
export function recommendWeaponSlotUpgrade(
  armorCatalog: ArmorPiece[],
  options: SearchSetsOptions,
  currentSolutions: ArmorSetSolution[]
): WeaponSlotRecommendation | null {
  if (options.targets.length === 0) return null;

  // Case 1: Current search has 0 solutions -> test toggling between 0s and 3s
  if (currentSolutions.length === 0) {
    const altSlots: 0 | 3 = options.weaponSlots === 0 ? 3 : 0;
    const res = searchArmorSets(armorCatalog, {
      ...options,
      weaponSlots: altSlots,
      tightNonWeapon: altSlots === 0,
      randomSeed: 0,
      maxEvals: 320,
      flexibleBudget: false,
      maxResults: 5,
    });
    if (res.length > 0) {
      return {
        recommendedSlots: altSlots,
        recommendedMode: altSlots === 0 ? 'non-weapon' : 'weapon-dependent',
        reason:
          altSlots === 0
            ? `Non-Weapon Tight (0s) satisfies all target skills with Def ${res[0].totalDefense} and ${res[0].unusedSlots} open slots.`
            : `Weapon Dependent (3s) unlocks all target skills with ${res[0].unusedSlots} open slots (Def ${res[0].totalDefense}).`,
        topSolution: res[0],
      };
    }
    return null;
  }

  const bestCurrent = currentSolutions[0];

  // Case 2: If currently in Weapon Dependent (3s), check if Non-Weapon Tight (0s) works cleanly
  if (options.weaponSlots > 0) {
    const tightRes = searchArmorSets(armorCatalog, {
      ...options,
      weaponSlots: 0,
      tightNonWeapon: true,
      randomSeed: 0,
      maxEvals: 320,
      flexibleBudget: false,
      maxResults: 5,
    });
    if (tightRes.length > 0) {
      const topTight = tightRes[0];
      const tightMatchesDefense = topTight.totalDefense >= bestCurrent.totalDefense - 15;
      const tightBetterOrEqual =
        topTight.score >= bestCurrent.score - 20 ||
        (topTight.activatedSkills.length >= bestCurrent.activatedSkills.length &&
          tightMatchesDefense);

      if (tightBetterOrEqual) {
        return {
          recommendedSlots: 0,
          recommendedMode: 'non-weapon',
          reason: `Non-Weapon Tight (0s) achieves your target skills without requiring weapon slots (Def ${topTight.totalDefense}, ${topTight.unusedSlots} open).`,
          topSolution: topTight,
        };
      }
    }
    return null;
  }

  // Case 3: Currently Non-Weapon (0s) -> check if Weapon Dependent (3s) yields a clear upgrade
  const altRes = searchArmorSets(armorCatalog, {
    ...options,
    weaponSlots: 3,
    tightNonWeapon: false,
    randomSeed: 0,
    maxEvals: 320,
    flexibleBudget: false,
    maxResults: 5,
  });
  if (altRes.length === 0) return null;

  const topAlt = altRes[0];
  const extraSkillGain = topAlt.activatedSkills.length - bestCurrent.activatedSkills.length;
  const defGain = topAlt.totalDefense - bestCurrent.totalDefense;
  const scoreGain = topAlt.score - bestCurrent.score;

  let reason: string | null = null;
  if (extraSkillGain > 0) {
    const gainedLabels = topAlt.activatedSkills
      .filter((sk) => !bestCurrent.activatedSkills.some((cur) => cur.skillId === sk.skillId))
      .map((sk) => sk.activeLabel)
      .join(', ');
    reason = `Weapon Dependent (3s) unlocks ${gainedLabels || 'an extra active skill'} (${topAlt.activatedSkills.length} active skills, ${topAlt.unusedSlots} open, Def ${topAlt.totalDefense}).`;
  } else if (defGain >= 25 && topAlt.unusedSlots >= bestCurrent.unusedSlots + 2) {
    reason = `Weapon Dependent (3s) adds +${defGain} Def (${topAlt.totalDefense} total) while leaving ${topAlt.unusedSlots} open slots.`;
  } else if (scoreGain > 80 && topAlt.unusedSlots >= bestCurrent.unusedSlots + 2) {
    reason = `Weapon Dependent (3s) gives higher slot efficiency with ${topAlt.unusedSlots} open slots left (Def ${topAlt.totalDefense}).`;
  }

  if (!reason) return null;
  return {
    recommendedSlots: 3,
    recommendedMode: 'weapon-dependent',
    reason,
    topSolution: topAlt,
  };
}

export function countFivePointDecos(solution: ArmorSetSolution): number {
  return solution.placements.filter(
    (p) => p.decoration.slotsRequired === 3 && p.decoration.primaryPoints >= 5
  ).length;
}

/**
 * Generate similar & more efficient build variants directly below a solved armor card:
 * 1. Sister-family / single-piece swaps using fewer hard-to-craft +5 (3-slot) jewels
 *    (e.g. Basarios 4 + Rathian Heart Vambraces Z with Beloved +3 instead of 2x Tenderness +5),
 *    or vice versa when 2+ +5 jewels open extra flexibility.
 * 2. Full-monster-set tier upgrades (e.g. Full Rathian Heart Z hitting Gunnery King +15 + Wide Area +2
 *    + Divine Protection at 0 weapon slots while accepting a single 1-slot-negatable negative skill).
 */
export function generateSimilarBuildVariants(
  armorCatalog: ArmorPiece[],
  solution: ArmorSetSolution,
  options: Pick<
    SearchSetsOptions,
    | 'hunterClass'
    | 'allowedRanks'
    | 'minRarity'
    | 'maxRarity'
    | 'targets'
    | 'allowPointOvershoot'
    | 'gunnerWeaponMode'
    | 'excludedSkillIds'
  >
): SimilarBuildVariant[] {
  const {
    hunterClass,
    allowedRanks,
    minRarity,
    maxRarity,
    targets,
    allowPointOvershoot = true,
    gunnerWeaponMode = 'all',
    excludedSkillIds,
  } = options;

  if (targets.length === 0) return [];
  if (ARMOR_SLOTS.some((s) => !isPieceAllowedForClass(solution.pieces[s], hunterClass))) {
    return [];
  }

  const curFiveCount = countFivePointDecos(solution);
  const familyCounts = new Map<string, number>();
  for (const slot of ARMOR_SLOTS) {
    const fam = extractArmorFamilyName(solution.pieces[slot].name);
    familyCounts.set(fam, (familyCounts.get(fam) || 0) + 1);
  }
  const presentFamilies = Array.from(familyCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([fam]) => fam);

  const eligible = armorCatalog.filter((p) => {
    if (UNOBTAINABLE_DUMMY_IDS.has(p.id)) return false;
    if (!isPieceAllowedForClass(p, hunterClass)) return false;
    if (!allowedRanks.includes(p.rank)) return false;
    if (p.rarity < minRarity || p.rarity > maxRarity) return false;
    return true;
  });

  const variants: SimilarBuildVariant[] = [];
  const seenPieceKeys = new Set<string>([
    ARMOR_SLOTS.map((s) => solution.pieces[s].id).join('|'),
  ]);

  // 1. Check Full-Monster-Set upgrades for main families in the mix
  for (const fam of presentFamilies.slice(0, 2)) {
    const fullSet: Partial<Record<ArmorSlot, ArmorPiece>> = {};
    let complete = true;
    for (const slot of ARMOR_SLOTS) {
      const match = eligible
        .filter((p) => p.slot === slot && extractArmorFamilyName(p.name) === fam)
        .sort((a, b) => b.defense - a.defense || b.slots - a.slots)[0];
      if (!match) {
        complete = false;
        break;
      }
      fullSet[slot] = match;
    }
    if (!complete) continue;

    const fullPieces = fullSet as Record<ArmorSlot, ArmorPiece>;
    const fullKey = ARMOR_SLOTS.map((s) => fullPieces[s].id).join('|');
    if (seenPieceKeys.has(fullKey)) continue;

    for (const t of targets) {
      const def = SKILL_MAP[t.skillId];
      const nextThresh = def?.thresholds
        .filter((th) => !th.isNegative && th.points > t.points)
        .sort((a, b) => a.points - b.points)[0];
      if (!nextThresh) continue;

      const upgradedTargets = targets.map((item) =>
        item.skillId === t.skillId ? { ...item, points: nextThresh.points } : item
      );
      const targetVariants = [
        upgradedTargets,
        ...targets
          .filter((other) => other.skillId !== t.skillId && !isPrioritySkill(other.skillId))
          .map((drop) => upgradedTargets.filter((x) => x.skillId !== drop.skillId)),
        ...(targets.some((x) => x.skillId === 'defense' && x.skillId !== t.skillId)
          ? [upgradedTargets.filter((x) => x.skillId !== 'defense')]
          : []),
      ];

      let matchedFull: ArmorSetSolution | null = null;
      let droppedLabel = '';
      for (let i = 0; i < targetVariants.length; i++) {
        const tv = targetVariants[i];
        for (const ws of [0, solution.weaponSlots] as const) {
          const sol = optimizeDecorationsForSet(fullPieces, {
            hunterClass,
            gunnerWeaponMode,
            excludedSkillIds,
            weaponSlots: ws,
            targets: tv,
            allowPointOvershoot,
          });
          if (sol) {
            matchedFull = sol;
            const dropped = targets.filter((orig) => !tv.some((x) => x.skillId === orig.skillId));
            droppedLabel = dropped.map((d) => SKILL_MAP[d.skillId]?.name || d.skillId).join(', ');
            break;
          }
        }
        if (matchedFull) break;
      }

      if (matchedFull) {
        seenPieceKeys.add(fullKey);
        const fiveCount = countFivePointDecos(matchedFull);
        const dropText = droppedLabel ? ` · trades ${droppedLabel}` : '';
        variants.push({
          id: `full-${fam}-${matchedFull.id}`,
          title: `Full ${fam} (${nextThresh.label})`,
          variantKind: 'full-family-upgrade',
          summary: `Upgrades to ${nextThresh.label} with ${matchedFull.weaponSlots} weapon slots, ${fiveCount}x +5 decos, and ${matchedFull.unusedSlots} open slots${dropText}.`,
          fivePointDecoCount: fiveCount,
          solution: matchedFull,
        });
        break;
      }
    }
  }

  // 2. Sister-family & 1-piece / 2-piece swaps for fewer +5 decos or better slot efficiency
  const familyPiecesBySlot: Record<ArmorSlot, ArmorPiece[]> = {
    head: [],
    chest: [],
    arms: [],
    waist: [],
    legs: [],
  };
  for (const slot of ARMOR_SLOTS) {
    const famMatches = eligible.filter(
      (p) =>
        p.slot === slot &&
        p.id !== solution.pieces[slot].id &&
        presentFamilies.includes(extractArmorFamilyName(p.name))
    );
    const topTargetMatches = eligible
      .filter(
        (p) =>
          p.slot === slot &&
          p.id !== solution.pieces[slot].id &&
          !presentFamilies.includes(extractArmorFamilyName(p.name)) &&
          targets.some((t) => (p.skills[t.skillId] || 0) >= 3)
      )
      .sort((a, b) => b.defense + b.slots * 15 - (a.defense + a.slots * 15))
      .slice(0, 2);
    familyPiecesBySlot[slot] = [...famMatches, ...topTargetMatches].slice(0, 5);
  }

  const candidateSets: Record<ArmorSlot, ArmorPiece>[] = [];
  for (const s1 of ARMOR_SLOTS) {
    for (const alt1 of familyPiecesBySlot[s1]) {
      candidateSets.push({ ...solution.pieces, [s1]: alt1 });
    }
  }
  for (let i = 0; i < ARMOR_SLOTS.length; i++) {
    for (let j = i + 1; j < ARMOR_SLOTS.length; j++) {
      const s1 = ARMOR_SLOTS[i];
      const s2 = ARMOR_SLOTS[j];
      const f1 = familyPiecesBySlot[s1].filter((p) =>
        presentFamilies.includes(extractArmorFamilyName(p.name))
      );
      const f2 = familyPiecesBySlot[s2].filter((p) =>
        presentFamilies.includes(extractArmorFamilyName(p.name))
      );
      for (const a1 of f1.slice(0, 3)) {
        for (const a2 of f2.slice(0, 3)) {
          candidateSets.push({ ...solution.pieces, [s1]: a1, [s2]: a2 });
        }
      }
    }
  }

  let bestFewerFiveVariant: SimilarBuildVariant | null = null;
  let bestOverallEfficientVariant: SimilarBuildVariant | null = null;

  for (const cand of candidateSets) {
    const key = ARMOR_SLOTS.map((s) => cand[s].id).join('|');
    if (seenPieceKeys.has(key)) continue;

    const sol = optimizeDecorationsForSet(cand, {
      hunterClass,
      gunnerWeaponMode,
      excludedSkillIds,
      weaponSlots: solution.weaponSlots,
      targets,
      allowPointOvershoot,
    });
    if (!sol) continue;

    const fiveCount = countFivePointDecos(sol);
    const changedSlots = ARMOR_SLOTS.filter((s) => cand[s].id !== solution.pieces[s].id);
    const swapNames = changedSlots.map((s) => cand[s].name).join(' + ');

    if (fiveCount < curFiveCount) {
      if (
        !bestFewerFiveVariant ||
        fiveCount < bestFewerFiveVariant.fivePointDecoCount ||
        (fiveCount === bestFewerFiveVariant.fivePointDecoCount &&
          sol.score > bestFewerFiveVariant.solution.score)
      ) {
        bestFewerFiveVariant = {
          id: `fewer5-${sol.id}`,
          title: `Fewer +5 Decos: ${swapNames}`,
          variantKind: 'fewer-five-pt-decos',
          summary: `Uses ${fiveCount}x +5 decos (down from ${curFiveCount}x) using ${sol.usedSlots}/${sol.totalSlots} slots · Def ${sol.totalDefense}.`,
          fivePointDecoCount: fiveCount,
          solution: sol,
        };
      }
    } else if (
      (sol.unusedSlots >= solution.unusedSlots + 2 ||
        sol.totalDefense >= solution.totalDefense + 20 ||
        (fiveCount >= 2 && sol.usedSlots < solution.usedSlots)) &&
      (!bestOverallEfficientVariant || sol.score > bestOverallEfficientVariant.solution.score)
    ) {
      bestOverallEfficientVariant = {
        id: `eff-${sol.id}`,
        title: `Alt Mix: ${swapNames}`,
        variantKind: 'efficient-priority-swap',
        summary: `${
          fiveCount >= 2 ? `Uses ${fiveCount}x +5 decos for higher efficiency: ` : ''
        }${sol.unusedSlots} open slots · Def ${sol.totalDefense} · ${sol.usedSlots}/${sol.totalSlots} used.`,
        fivePointDecoCount: fiveCount,
        solution: sol,
      };
    }
  }

  if (bestFewerFiveVariant) variants.push(bestFewerFiveVariant);
  if (bestOverallEfficientVariant) variants.push(bestOverallEfficientVariant);

  return variants.slice(0, 3);
}

export interface AutogenRngSkillEntry {
  skillId: string;
  skillName: string;
  bucket: 'plus4-only' | 'plus3';
  defaultPoints: number;
  availableThresholds: number[];
  decoBadge: string;
}

export interface AutogenSkillRngPoolSummary {
  plusFourOnly: AutogenRngSkillEntry[];
  plusThree: AutogenRngSkillEntry[];
}

export interface AutogenSkillRollResult {
  mode: 'split-4-3' | 'pair-3-3';
  modeLabel: string;
  picked: AutogenRngSkillEntry[];
  targets: { skillId: string; points: number }[];
}

/**
 * Classifies all MHFU skills eligible for hunterClass into:
 * - plusFourOnly (60% split): skills whose best slot jewel is +4 (3s) and have NO +3 jewel (popular & slot-expensive).
 * - plusThree (40% pool): skills with a +3 (2s) jewel, excluding +3 skills that have a +2 (1s) counterpart
 *   as well as All Resist and Dragon Res.
 */
export function getAutogenSkillRngPools(
  hunterClass: 'blademaster' | 'gunner',
  excludeStatusEffects = false,
  gunnerWeaponMode: GunnerWeaponMode = 'all',
  excludedSkillIds?: readonly string[]
): AutogenSkillRngPoolSummary {
  const plusFourOnly: AutogenRngSkillEntry[] = [];
  const plusThree: AutogenRngSkillEntry[] = [];
  const excludedSkillSet =
    excludedSkillIds && excludedSkillIds.length > 0 ? new Set(excludedSkillIds) : undefined;

  for (const sk of SKILLS) {
    if (!isSkillAutoFillAllowed(sk.id, hunterClass, gunnerWeaponMode, excludedSkillSet)) continue;
    if (excludeStatusEffects && STATUS_EFFECT_SKILLS.has(sk.id)) continue;

    const decos = DECOS_BY_SKILL[sk.id] || [];
    if (decos.length === 0) continue;

    const hasPlus3 = decos.some((d) => d.primaryPoints === 3);
    const hasPlus4 = decos.some((d) => d.primaryPoints === 4);
    if (!hasPlus3 && !hasPlus4) continue;

    const posThresholds = sk.thresholds
      .filter((t) => !t.isNegative)
      .sort((a, b) => a.points - b.points)
      .map((t) => t.points);
    const defaultPoints = sk.id === 'hearing' && posThresholds.includes(15) ? 15 : posThresholds[0] ?? 10;

    if (hasPlus3) {
      if (isExcludedPlusThreeSupportSkill(sk.id)) continue;
      const d3 = decos.find((d) => d.primaryPoints === 3)!;
      plusThree.push({
        skillId: sk.id,
        skillName: sk.name,
        bucket: 'plus3',
        defaultPoints,
        availableThresholds: posThresholds,
        decoBadge: `+3/${d3.slotsRequired}s`,
      });
    } else {
      const d4 = decos.find((d) => d.primaryPoints === 4)!;
      plusFourOnly.push({
        skillId: sk.id,
        skillName: sk.name,
        bucket: 'plus4-only',
        defaultPoints,
        availableThresholds: posThresholds,
        decoBadge: `+4/${d4.slotsRequired}s`,
      });
    }
  }

  return { plusFourOnly, plusThree };
}

function pickViableThresholdForRoll(
  entry: AutogenRngSkillEntry,
  rng: () => number,
  allowTwenty: boolean
): number {
  const candidates = entry.availableThresholds.filter((pt) => allowTwenty || pt < 20);
  if (candidates.length <= 1) return candidates[0] ?? entry.defaultPoints;
  const r = rng();
  if (candidates.length >= 3) {
    if (r < 0.5) return candidates[0]; // +10
    if (r < 0.84) return candidates[1]; // +15
    return candidates[2]; // +20
  }
  return r < 0.62 ? candidates[0] : candidates[1];
}

/**
 * Picks 2 basis skills for Autogen across viable +10 / +15 / +20 tiers:
 * - 60% chance: +4-only + +3 split (1 expensive +4-only skill + 1 efficient +3 skill)
 * - 40% chance: +3 + +3 pair (2 efficient +3 skills)
 */
export function rollAutogenBasisSkills(
  hunterClass: 'blademaster' | 'gunner',
  excludeStatusEffects = false,
  rng: () => number = Math.random,
  gunnerWeaponMode: GunnerWeaponMode = 'all',
  excludedSkillIds?: readonly string[]
): AutogenSkillRollResult {
  const { plusFourOnly, plusThree } = getAutogenSkillRngPools(
    hunterClass,
    excludeStatusEffects,
    gunnerWeaponMode,
    excludedSkillIds
  );

  const pickRandom = <T,>(arr: T[], exclude?: T): T | undefined => {
    const pool = exclude !== undefined ? arr.filter((x) => x !== exclude) : arr;
    if (pool.length === 0) return undefined;
    return pool[Math.floor(rng() * pool.length) % pool.length];
  };

  const useSplit = plusFourOnly.length > 0 && plusThree.length > 0 && rng() < 0.6;
  let picked: AutogenRngSkillEntry[] = [];

  if (useSplit) {
    const s4 = pickRandom(plusFourOnly);
    const s3 = pickRandom(plusThree);
    if (s4 && s3) picked = [s4, s3];
  } else {
    const first = pickRandom(plusThree);
    const second = first ? pickRandom(plusThree, first) : undefined;
    if (first && second) picked = [first, second];
  }

  let hasTwenty = false;
  const targets = picked.map((p) => {
    const pts = pickViableThresholdForRoll(p, rng, !hasTwenty && p.bucket === 'plus3');
    if (pts >= 20) hasTwenty = true;
    return { skillId: p.skillId, points: pts };
  });

  return {
    mode: useSplit ? 'split-4-3' : 'pair-3-3',
    modeLabel: useSplit
      ? '60% Split (+4-Only + +3)'
      : '40% Efficient (+3 + +3)',
    picked,
    targets,
  };
}

export interface AutogenVariationOptions extends SearchSetsOptions {
  /** Skill IDs set to "All (+10/+15)" mode so 15/10 split variations are always explored */
  allThresholdSkillIds?: string[];
  /** Enable automatic 15+15+Skill and 15A+10B / 10A+15B variations when 2+ targets are >=15 or in All mode */
  enableAutogenVariations?: boolean;
}

/**
 * Autogen wrapper that runs the primary search and, when "+10/+15 All" is selected or
 * two +15 targets (15A + 15B) are searched:
 * 1. Surfaces `15 + 15 + Probable Buildable Skill` variations when viable.
 * 2. When 15A + 15B leaves inefficient/unusable bonus slots (or "All" is enabled),
 *    generates `15A + 10B (+ Extra Skills)` and `10A + 15B (+ Extra Skills)` variations.
 */
export async function searchAutogenWithVariationsAsync(
  armorCatalog: ArmorPiece[],
  options: AutogenVariationOptions,
  callbacks: {
    signal?: AbortSignal;
    onProgress?: (info: SearchProgress) => void;
  } = {}
): Promise<ArmorSetSolution[]> {
  const {
    allThresholdSkillIds = [],
    enableAutogenVariations = true,
    targets,
    hunterClass,
  } = options;
  const { signal, onProgress } = callbacks;

  const primary = await searchArmorSetsAsync(armorCatalog, options, {
    signal,
    onProgress,
  });
  const allSet = new Set(allThresholdSkillIds);
  if (signal?.aborted || (!enableAutogenVariations && allSet.size === 0)) {
    return primary;
  }
  if (targets.length < 2 && allSet.size === 0) {
    return primary;
  }

  const getSkillPosThresholds = (skillId: string): number[] => {
    const def = SKILL_MAP[skillId];
    if (!def) return [10];
    const pts = Array.from(
      new Set(def.thresholds.filter((th) => !th.isNegative && th.points >= 10).map((th) => th.points))
    ).sort((a, b) => a - b);
    return pts.length > 0 ? pts : [10];
  };

  // Single-skill "All" mode: explicitly search every valid tier (+10, +15, +20)
  if (targets.length === 1) {
    const onlyTarget = targets[0];
    if (!allSet.has(onlyTarget.skillId)) return primary;
    const onlyPtsList = getSkillPosThresholds(onlyTarget.skillId);
    if (onlyPtsList.length < 2) return primary;
    const onlyName = SKILL_MAP[onlyTarget.skillId]?.name || onlyTarget.skillId;
    const resultList: ArmorSetSolution[] = [...primary];
    const seenIds = new Set(primary.map((s) => s.id));
    for (const pts of onlyPtsList) {
      if (signal?.aborted) break;
      if (pts === onlyTarget.points) continue;
      const tierRes = searchArmorSets(armorCatalog, {
        ...options,
        targets: [{ skillId: onlyTarget.skillId, points: pts }],
        maxEvals: 560,
        flexibleBudget: false,
        maxResults: 14,
      });
      for (const sol of tierRes.slice(0, 10)) {
        if (seenIds.has(sol.id)) continue;
        seenIds.add(sol.id);
        resultList.push({
          ...sol,
          variationLabel: `${onlyName} ${pts}`,
        });
      }
    }
    return resultList;
  }

  const fifteenCapableTargets = targets
    .filter((t) => {
      const pts = getSkillPosThresholds(t.skillId);
      const has10 = pts.includes(10);
      const has15 = pts.some((p) => p >= 15);
      return has10 && has15 && (t.points >= 15 || allSet.has(t.skillId));
    })
    .sort((a, b) => {
      const aAll = allSet.has(a.skillId) ? 1 : 0;
      const bAll = allSet.has(b.skillId) ? 1 : 0;
      return bAll - aAll;
    });

  if (fifteenCapableTargets.length === 0 && allSet.size === 0) {
    return primary;
  }

  const pairA = fifteenCapableTargets[0] ?? targets[0];
  const pairB =
    fifteenCapableTargets.length >= 2
      ? fifteenCapableTargets[1]
      : targets.find((t) => t.skillId !== pairA.skillId);
  if (!pairA || !pairB) return primary;

  const ptsListA = getSkillPosThresholds(pairA.skillId);
  const ptsListB = getSkillPosThresholds(pairB.skillId);
  const aHas15 = ptsListA.includes(15);
  const bHas15 = ptsListB.includes(15);
  const aHas20 = ptsListA.includes(20);
  const bHas20 = ptsListB.includes(20);
  const aCan10 = ptsListA.includes(10);
  const bCan10 = ptsListB.includes(10);
  const aInAll = allSet.has(pairA.skillId);
  const bInAll = allSet.has(pairB.skillId);

  const resultList: ArmorSetSolution[] = [...primary];
  const seenIds = new Set(primary.map((s) => s.id));
  const targetIdSet = new Set(targets.map((t) => t.skillId));
  const excludedSkillSetProbe =
    options.excludedSkillIds && options.excludedSkillIds.length > 0
      ? new Set(options.excludedSkillIds)
      : undefined;

  const nameA = SKILL_MAP[pairA.skillId]?.name || pairA.skillId;
  const nameB = SKILL_MAP[pairB.skillId]?.name || pairB.skillId;

  // 1. Probe Primary + Probable Buildable Skill variations when primary sets exist
  if (primary.length > 0 && fifteenCapableTargets.length >= 2) {
    const candidateScore = new Map<string, number>();
    for (const sol of primary.slice(0, 14)) {
      for (const [sk, basePts] of Object.entries(sol.basePoints)) {
        if (targetIdSet.has(sk) || LOW_VALUE_FILLER_SKILLS.has(sk)) continue;
        if (excludedSkillSetProbe?.has(sk)) continue;
        if (!isSkillAutoFillAllowed(sk, hunterClass, options.gunnerWeaponMode ?? 'all', excludedSkillSetProbe)) continue;
        if ((sol.finalPoints[sk] || 0) >= 10) continue;
        if (basePts >= 4 && getDecosForSkill(sk).length > 0) {
          const boost = isPopularSkillAtPoints(sk, basePts) ? 4 : 2;
          candidateScore.set(sk, (candidateScore.get(sk) || 0) + basePts * boost);
        }
      }
      const remOpts = analyzeRemainingSlots(
        sol.remainingContainers,
        sol.finalPoints,
        sol.torsoIncMultiplier,
        hunterClass,
        options.gunnerWeaponMode ?? 'all',
        options.excludedSkillIds
      );
      for (const opt of remOpts.slice(0, 4)) {
        if (targetIdSet.has(opt.skillId) || LOW_VALUE_FILLER_SKILLS.has(opt.skillId)) continue;
        if (opt.thresholdPoints === 10) {
          const boost = isPopularSkillAtPoints(opt.skillId, opt.thresholdPoints) ? 18 : 10;
          candidateScore.set(opt.skillId, (candidateScore.get(opt.skillId) || 0) + boost);
        }
      }
    }

    const topProbableBonus = Array.from(candidateScore.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([sk]) => sk);

    for (const bonusSk of topProbableBonus) {
      if (signal?.aborted) break;
      const bonusName = SKILL_MAP[bonusSk]?.name || bonusSk;
      const bonusTargets = [...targets, { skillId: bonusSk, points: 10 }];
      const bonusRes = searchArmorSets(armorCatalog, {
        ...options,
        targets: bonusTargets,
        maxEvals: 500,
        flexibleBudget: false,
        maxResults: 5,
      });
      for (const sol of bonusRes) {
        if (seenIds.has(sol.id)) continue;
        seenIds.add(sol.id);
        resultList.push({
          ...sol,
          variationLabel: `${pairA.points} + ${pairB.points} + ${bonusName}`,
        });
      }
    }
  }

  // 2. Build threshold-valid split/upgrade variations (never forcing 15 onto a 10-capped skill)
  const topPrimary = primary.slice(0, 8);
  const primaryHasBonusSkill = topPrimary.some(
    (s) => s.activatedSkills.length > targets.length
  );
  const primaryHasCleanFiveOpen = topPrimary.some((s) => s.unusedSlots >= 5);
  const primaryInefficient =
    primary.length < 4 || (!primaryHasBonusSkill && !primaryHasCleanFiveOpen);

  if (!primaryInefficient && allSet.size === 0) {
    return resultList;
  }

  const splitSpecs: {
    targets: { skillId: string; points: number }[];
    label: string;
  }[] = [];
  const seenCombos = new Set<string>([`${pairA.points}:${pairB.points}`]);

  const addCombo = (ptsA: number, ptsB: number, suffix = '') => {
    if (!ptsListA.includes(ptsA) || !ptsListB.includes(ptsB)) return;
    const key = `${ptsA}:${ptsB}`;
    if (seenCombos.has(key)) return;
    seenCombos.add(key);
    splitSpecs.push({
      targets: targets.map((t) =>
        t.skillId === pairA.skillId
          ? { ...t, points: ptsA }
          : t.skillId === pairB.skillId
          ? { ...t, points: ptsB }
          : t
      ),
      label: `${nameA} ${ptsA} + ${nameB} ${ptsB}${suffix}`,
    });
  };

  if (fifteenCapableTargets.length >= 2) {
    if (aInAll && bInAll) {
      // Both skills in All mode: explore every valid 10 / 15 / 20 pair (including 10+10!)
      const orderedA = [...ptsListA].sort((x, y) => y - x);
      const orderedB = [...ptsListB].sort((x, y) => y - x);
      for (const pA of orderedA) {
        for (const pB of orderedB) {
          addCombo(pA, pB, pA === 10 || pB === 10 ? ' + Extra' : '');
        }
      }
    } else if (aInAll) {
      // pairA in All mode: always test 20, 15, and 10 paired with pairB (and pairB's 10 if pairB >= 15)
      if (aHas20) addCombo(20, pairB.points);
      if (aHas15) addCombo(15, pairB.points);
      if (aCan10) addCombo(10, pairB.points, ' + Extra');
      if (bCan10 && pairB.points >= 15) {
        if (aHas15) addCombo(15, 10, ' + Extra');
        if (aCan10) addCombo(10, 10, ' + Extra');
      }
    } else if (bInAll) {
      if (bHas20) addCombo(pairA.points, 20);
      if (bHas15) addCombo(pairA.points, 15);
      if (bCan10) addCombo(pairA.points, 10, ' + Extra');
      if (aCan10 && pairA.points >= 15) {
        if (bHas15) addCombo(10, 15, ' + Extra');
        if (bCan10) addCombo(10, 10, ' + Extra');
      }
    } else {
      // Automatic variation mode (no explicit All button selected)
      if (aHas20 && pairA.points >= 15) {
        if (bHas15) addCombo(20, 15);
        if (bCan10) addCombo(20, 10, ' + Extra');
      }
      if (bHas20 && pairB.points >= 15) {
        if (aHas15) addCombo(15, 20);
        if (aCan10) addCombo(10, 20, ' + Extra');
      }
      if (aHas15 && bCan10) addCombo(15, 10, ' + Extra');
      if (aCan10 && bHas15) addCombo(10, 15, ' + Extra');
    }
  } else {
    // Only pairA supports 15/20; keep pairB strictly at its actual target (never force 15!)
    if (aHas20 && aInAll) addCombo(20, pairB.points);
    if (aHas15 && aInAll) addCombo(15, pairB.points);
    if (aCan10 && aInAll) addCombo(10, pairB.points, ' + Extra');
  }

  // If 3+ targets and an extra target beyond pairA/pairB is in All mode, also probe its 10/15/20 tiers
  for (const extraTarget of targets) {
    if (extraTarget.skillId === pairA.skillId || extraTarget.skillId === pairB.skillId) continue;
    if (!allSet.has(extraTarget.skillId)) continue;
    const extraPtsList = getSkillPosThresholds(extraTarget.skillId);
    const extraName = SKILL_MAP[extraTarget.skillId]?.name || extraTarget.skillId;
    for (const ep of extraPtsList) {
      if (ep === extraTarget.points) continue;
      splitSpecs.push({
        targets: targets.map((t) =>
          t.skillId === extraTarget.skillId ? { ...t, points: ep } : t
        ),
        label: `${extraName} ${ep}${ep === 10 ? ' + Extra' : ''}`,
      });
    }
  }

  const maxSpecs = allSet.size > 0 ? 12 : 6;
  const maxPerSpec = allSet.size > 0 ? 10 : 6;
  for (const spec of splitSpecs.slice(0, maxSpecs)) {
    if (signal?.aborted) break;
    const splitRes = searchArmorSets(armorCatalog, {
      ...options,
      targets: spec.targets,
      maxEvals: allSet.size > 0 ? 480 : 560,
      flexibleBudget: false,
      maxResults: Math.max(12, maxPerSpec),
    });
    // Prefer split sets that actually convert freed slots into an extra active skill or >=5 open bonus slots
    const sortedSplit = [...splitRes].sort((a, b) => {
      const aExtra = a.activatedSkills.length > spec.targets.length ? 1 : 0;
      const bExtra = b.activatedSkills.length > spec.targets.length ? 1 : 0;
      if (bExtra !== aExtra) return bExtra - aExtra;
      const aFive = a.unusedSlots >= 5 ? 1 : 0;
      const bFive = b.unusedSlots >= 5 ? 1 : 0;
      if (bFive !== aFive) return bFive - aFive;
      return b.score - a.score;
    });
    for (const sol of sortedSplit.slice(0, maxPerSpec)) {
      if (seenIds.has(sol.id)) continue;
      seenIds.add(sol.id);
      resultList.push({
        ...sol,
        variationLabel: spec.label,
      });
    }
  }

  return resultList;
}

export interface FullSetNegativeSkillDetail {
  skillId: string;
  skillName: string;
  points: number;
  activeLabel: string;
  isTriggered: boolean;
  /** Minimum points needed to negate below -10 threshold (e.g. -11 needs +2 -> -9) */
  pointsToNegate: number;
  fixableZeroWeapon: boolean;
  minWeaponSlotsToFix: 0 | 1 | 2 | 3 | null;
  decoSummary: string;
  slotsNeeded: number;
}

export interface FullSetNegativeRow {
  id: string;
  familyName: string;
  hunterClass: 'blademaster' | 'gunner';
  rank: ArmorRank;
  minRarity: number;
  maxRarity: number;
  totalDefense: number;
  totalArmorSlots: number;
  pieces: Record<ArmorSlot, ArmorPiece>;
  positiveSkills: { skillId: string; skillName: string; label: string; points: number }[];
  negativeSkills: FullSetNegativeSkillDetail[];
  minorNegatives: { skillId: string; skillName: string; points: number }[];
  allFixableZeroWeapon: boolean;
  minWeaponSlotsForAll: 0 | 1 | 2 | 3 | null;
  allFixDecoSummary: string;
  allFixSlotsUsed: number;
  allFixSlotsRemainingArmor: number;
  allFixPlacements: SlottedDecoration[];
}

/**
 * Generates a factual reference list of every complete 5-piece matching-class full armor set
 * that carries negative skills (active <= -10 or minor -1..-9), separated by G / High / Low rank,
 * and evaluates whether decorating out each negative skill (and all combined) is possible.
 */
export function buildFullSetNegativeReport(armorCatalog: ArmorPiece[]): FullSetNegativeRow[] {
  type Bucket = {
    familyName: string;
    hunterClass: 'blademaster' | 'gunner';
    slots: Record<ArmorSlot, ArmorPiece[]>;
  };
  const buckets = new Map<string, Bucket>();
  const sharedHeads = new Map<string, ArmorPiece[]>();

  for (const p of armorCatalog) {
    if (UNOBTAINABLE_DUMMY_IDS.has(p.id)) continue;
    const fam = extractArmorFamilyName(p.name);
    if (p.slot === 'head' && p.hunterClass === 'both') {
      const sh = sharedHeads.get(fam);
      if (sh) sh.push(p);
      else sharedHeads.set(fam, [p]);
    }
    const role = getArmorPieceClassRole(p, armorCatalog);
    const classes: ('blademaster' | 'gunner')[] =
      role === 'both' ? ['blademaster', 'gunner'] : [role];
    for (const cls of classes) {
      const key = `${cls}|${fam}`;
      let b = buckets.get(key);
      if (!b) {
        b = {
          familyName: fam,
          hunterClass: cls,
          slots: { head: [], chest: [], arms: [], waist: [], legs: [] },
        };
        buckets.set(key, b);
      }
      b.slots[p.slot].push(p);
    }
  }

  const rankOrder: Record<ArmorRank, number> = { low: 0, high: 1, g: 2 };
  const rows: FullSetNegativeRow[] = [];

  for (const b of buckets.values()) {
    if (b.slots.head.length === 0) {
      const sh = sharedHeads.get(b.familyName) || [];
      b.slots.head = sh.filter(
        (h) => !evaluatePieceClassSuitability(h, b.hunterClass, armorCatalog).isNoGood
      );
    }
    if (!ARMOR_SLOTS.every((s) => b.slots[s].length > 0)) continue;

    const picked = {} as Record<ArmorSlot, ArmorPiece>;
    for (const s of ARMOR_SLOTS) {
      picked[s] = [...b.slots[s]].sort((a, bPc) => {
        if (s === 'head') {
          const rA = getArmorPieceClassRole(a, armorCatalog) === b.hunterClass ? 0 : 1;
          const rB = getArmorPieceClassRole(bPc, armorCatalog) === b.hunterClass ? 0 : 1;
          if (rA !== rB) return rA - rB;
        }
        if (bPc.slots !== a.slots) return bPc.slots - a.slots;
        return bPc.defense - a.defense;
      })[0];
    }

    const { torsoIncMultiplier, basePoints, totalDefense } = computeBaseArmorStats(picked);
    const totalArmorSlots = ARMOR_SLOTS.reduce((acc, s) => acc + picked[s].slots, 0);

    let topRank: ArmorRank = 'low';
    let minRarity = 10;
    let maxRarity = 1;
    for (const s of ARMOR_SLOTS) {
      const pc = picked[s];
      if (rankOrder[pc.rank] > rankOrder[topRank]) topRank = pc.rank;
      if (pc.rarity < minRarity) minRarity = pc.rarity;
      if (pc.rarity > maxRarity) maxRarity = pc.rarity;
    }

    const positiveSkills: FullSetNegativeRow['positiveSkills'] = [];
    const negativeSkills: FullSetNegativeSkillDetail[] = [];
    const minorNegatives: FullSetNegativeRow['minorNegatives'] = [];

    for (const [sk, pts] of Object.entries(basePoints)) {
      if (pts === 0) continue;
      const def = SKILL_MAP[sk];
      if (!def) continue;
      if (pts >= 10) {
        const hit = [...def.thresholds]
          .filter((t) => !t.isNegative && pts >= t.points)
          .sort((x, y) => y.points - x.points)[0];
        if (hit) {
          positiveSkills.push({ skillId: sk, skillName: def.name, label: hit.label, points: pts });
        }
      } else if (pts <= -10) {
        const negThresh = [...def.thresholds]
          .filter((t) => t.isNegative && pts <= t.points)
          .sort((x, y) => x.points - y.points)[0];
        if (!negThresh) {
          minorNegatives.push({ skillId: sk, skillName: def.name, points: pts });
          continue;
        }
        const highestNeg = Math.max(
          ...def.thresholds.filter((t) => t.isNegative).map((t) => t.points)
        );
        // To negate, push score strictly above the first negative threshold (usually -10 -> -9)
        const pointsToNegate = Math.max(1, highestNeg + 1 - pts);
        let minWs: 0 | 1 | 2 | 3 | null = null;
        let decoSummary = 'No positive jewel';
        let slotsNeeded = 0;

        for (const ws of [0, 1, 2, 3] as const) {
          const conts: Record<ContainerName, number> = {
            head: picked.head.slots,
            chest: picked.chest.slots,
            arms: picked.arms.slots,
            waist: picked.waist.slots,
            legs: picked.legs.slots,
            weapon: ws,
          };
          const attempt = packSkillsIntoContainers(
            conts,
            basePoints,
            [{ skillId: sk, needed: pointsToNegate }],
            torsoIncMultiplier,
            true
          );
          if (attempt.success) {
            minWs = ws;
            slotsNeeded = attempt.placements.reduce(
              (acc, pl) => acc + pl.decoration.slotsRequired,
              0
            );
            const counts = new Map<string, number>();
            for (const pl of attempt.placements) {
              counts.set(pl.decoration.name, (counts.get(pl.decoration.name) || 0) + 1);
            }
            decoSummary = Array.from(counts.entries())
              .map(([name, c]) => (c > 1 ? `${c}x ${name}` : name))
              .join(' + ');
            break;
          }
        }
        negativeSkills.push({
          skillId: sk,
          skillName: def.name,
          points: pts,
          activeLabel: negThresh.label,
          isTriggered: true,
          pointsToNegate,
          fixableZeroWeapon: minWs === 0,
          minWeaponSlotsToFix: minWs,
          decoSummary: minWs !== null ? decoSummary : `Cannot fit (needs +${pointsToNegate})`,
          slotsNeeded,
        });
      } else if (pts < 0) {
        minorNegatives.push({ skillId: sk, skillName: def.name, points: pts });
      }
    }

    if (negativeSkills.length === 0 && minorNegatives.length === 0) continue;

    let minWeaponSlotsForAll: 0 | 1 | 2 | 3 | null = negativeSkills.length === 0 ? 0 : null;
    let allFixDecoSummary = negativeSkills.length === 0 ? 'None triggered' : 'Cannot fix all';
    let allFixSlotsUsed = 0;
    let allFixSlotsRemainingArmor = totalArmorSlots;
    let allFixPlacements: SlottedDecoration[] = [];

    if (negativeSkills.length > 0) {
      const combinedDeficits = negativeSkills.map((ns) => ({
        skillId: ns.skillId,
        needed: ns.pointsToNegate,
      }));
      for (const ws of [0, 1, 2, 3] as const) {
        const conts: Record<ContainerName, number> = {
          head: picked.head.slots,
          chest: picked.chest.slots,
          arms: picked.arms.slots,
          waist: picked.waist.slots,
          legs: picked.legs.slots,
          weapon: ws,
        };
        const attempt = packSkillsIntoContainers(
          conts,
          basePoints,
          combinedDeficits,
          torsoIncMultiplier,
          true
        );
        if (attempt.success) {
          minWeaponSlotsForAll = ws;
          allFixPlacements = attempt.placements;
          allFixSlotsUsed = attempt.placements.reduce(
            (acc, pl) => acc + pl.decoration.slotsRequired,
            0
          );
          allFixSlotsRemainingArmor = ARMOR_SLOTS.reduce(
            (acc, s) => acc + attempt.remainingContainers[s],
            0
          );
          const counts = new Map<string, number>();
          for (const pl of attempt.placements) {
            counts.set(pl.decoration.name, (counts.get(pl.decoration.name) || 0) + 1);
          }
          allFixDecoSummary = Array.from(counts.entries())
            .map(([name, c]) => (c > 1 ? `${c}x ${name}` : name))
            .join(' + ');
          break;
        }
      }
    }

    rows.push({
      id: `${b.hunterClass}|${b.familyName}`,
      familyName: b.familyName,
      hunterClass: b.hunterClass,
      rank: topRank,
      minRarity,
      maxRarity,
      totalDefense,
      totalArmorSlots,
      pieces: picked,
      positiveSkills: positiveSkills.sort((a, z) => z.points - a.points),
      negativeSkills: negativeSkills.sort((a, z) => a.points - z.points),
      minorNegatives: minorNegatives.sort((a, z) => a.points - z.points),
      allFixableZeroWeapon: minWeaponSlotsForAll === 0,
      minWeaponSlotsForAll,
      allFixDecoSummary,
      allFixSlotsUsed,
      allFixSlotsRemainingArmor,
      allFixPlacements,
    });
  }

  return rows.sort((a, b) => {
    if (rankOrder[b.rank] !== rankOrder[a.rank]) return rankOrder[b.rank] - rankOrder[a.rank];
    if (b.maxRarity !== a.maxRarity) return b.maxRarity - a.maxRarity;
    const famCmp = a.familyName.localeCompare(b.familyName);
    if (famCmp !== 0) return famCmp;
    return a.hunterClass.localeCompare(b.hunterClass);
  });
}

export interface AutogenRngCombinedUtilityPreset {
  id: string;
  label: string;
  mode: 'four-plus-3' | 'three-plus-3';
  targets: { skillId: string; points: number }[];
  hunterClass: 'blademaster' | 'gunner';
}

/**
 * Generates an RNG-based Combined Utility Skill List with 2 skills per preset:
 * one 60/40 roll (60% +4-only, 40% +3) PLUS one priority +3 skill.
 */
export function rollAutogenCombinedUtilities(
  hunterClass: 'blademaster' | 'gunner',
  excludeStatusEffects = false,
  count = 6,
  rng: () => number = Math.random,
  gunnerWeaponMode: GunnerWeaponMode = 'all',
  excludedSkillIds?: readonly string[]
): AutogenRngCombinedUtilityPreset[] {
  const { plusFourOnly, plusThree } = getAutogenSkillRngPools(
    hunterClass,
    excludeStatusEffects,
    gunnerWeaponMode,
    excludedSkillIds
  );
  const prioPlusThreePool = plusThree.filter(
    (entry) => POPULAR_FIT_SKILLS.has(entry.skillId) || isPrioritySkill(entry.skillId)
  );
  const thirdPool = prioPlusThreePool.length > 0 ? prioPlusThreePool : plusThree;

  const presets: AutogenRngCombinedUtilityPreset[] = [];
  const seenKeys = new Set<string>();
  let attempts = 0;

  while (presets.length < count && attempts < count * 12) {
    attempts += 1;
    const usePlusFour =
      plusFourOnly.length > 0 && (plusThree.length === 0 || rng() < 0.6);
    const primaryPool = usePlusFour ? plusFourOnly : plusThree;
    if (primaryPool.length === 0) break;

    const firstPick =
      primaryPool[Math.floor(rng() * primaryPool.length) % primaryPool.length];
    const firstPts = pickViableThresholdForRoll(
      firstPick,
      rng,
      firstPick.bucket === 'plus3'
    );

    const candidates = thirdPool.filter((e) => e.skillId !== firstPick.skillId);
    if (candidates.length === 0) break;

    const prioPick =
      candidates[Math.floor(rng() * candidates.length) % candidates.length];
    const prioPts = prioPick.availableThresholds.includes(10)
      ? 10
      : prioPick.defaultPoints;

    const targets = [
      { skillId: firstPick.skillId, points: firstPts },
      { skillId: prioPick.skillId, points: prioPts },
    ];
    const key = targets
      .map((t) => `${t.skillId}:${t.points}`)
      .sort()
      .join('|');
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);

    const label = targets
      .map((t) => {
        const nm = SKILL_MAP[t.skillId]?.name || t.skillId;
        return t.points >= 15 ? `${nm}+${t.points}` : nm;
      })
      .join(' + ');

    presets.push({
      id: `rng-util-${presets.length}-${key}`,
      label,
      mode: usePlusFour ? 'four-plus-3' : 'three-plus-3',
      targets,
      hunterClass,
    });
  }

  return presets;
}
