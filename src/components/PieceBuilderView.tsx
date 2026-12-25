import { useMemo, useState } from 'react';
import { Plus, RotateCcw, Send, ShieldCheck, Trash2, Wand2, X } from 'lucide-react';
import { DECORATIONS, DECORATION_MAP, getDecorationColorStyle } from '../data/decorations';
import { DiscoveredSetEntry, OpenSkillRole } from '../data/discoveredSets';
import { SKILL_MAP, SKILLS } from '../data/skills';
import {
  autoCompactManualPlacements,
  compareArmorPiecesByTierAlpha,
  compareOpenContainerGeometry,
  computeBaseArmorStats,
  computeWorkbenchEvaluation,
  evaluatePieceClassSuitability,
  evaluateSkillPoints,
  findNegationPlanForSkill,
  getArmorPieceClassRole,
  getNegativeSkillFixInfo,
  getSkillSystemType,
  isPieceAllowedForClass,
  isSkillAllowedForClass,
  optimizeDecorationsForSet,
} from '../engine/slotOptimizer';
import {
  ArmorPiece,
  ArmorSetSolution,
  ArmorSlot,
  ContainerName,
  SlottedDecoration,
} from '../types/mhfu';
import { SlotPips } from './SlotPips';

interface PieceBuilderViewProps {
  armorCatalog: ArmorPiece[];
  initialLoadout?: {
    hunterClass: 'blademaster' | 'gunner';
    weaponSlots: 0 | 1 | 2 | 3;
    pieces: Record<ArmorSlot, ArmorPiece>;
    placements: SlottedDecoration[];
  } | null;
  onSaveBuild: (solution: ArmorSetSolution, label: string) => void;
  onPublishToDiscovered?: (entry: DiscoveredSetEntry) => void;
}

const SLOTS: { key: ArmorSlot; label: string }[] = [
  { key: 'head', label: 'Head' },
  { key: 'chest', label: 'Chest' },
  { key: 'arms', label: 'Arms' },
  { key: 'waist', label: 'Waist' },
  { key: 'legs', label: 'Legs' },
];

const CONTAINERS: { key: ContainerName; label: string }[] = [
  { key: 'head', label: 'Head' },
  { key: 'chest', label: 'Chest' },
  { key: 'arms', label: 'Arms' },
  { key: 'waist', label: 'Waist' },
  { key: 'legs', label: 'Legs' },
  { key: 'weapon', label: 'Weapon' },
];

export function PieceBuilderView({
  armorCatalog,
  initialLoadout,
  onSaveBuild,
  onPublishToDiscovered,
}: PieceBuilderViewProps) {
  const findPiece = (id: string, fallbackSlot: ArmorSlot): ArmorPiece =>
    armorCatalog.find((p) => p.id === id) ||
    armorCatalog.find((p) => p.slot === fallbackSlot)!;

  const [hunterClass, setHunterClass] = useState<'blademaster' | 'gunner'>(
    initialLoadout?.hunterClass || 'gunner'
  );
  const [weaponSlots, setWeaponSlots] = useState<0 | 1 | 2 | 3>(
    initialLoadout?.weaponSlots ?? 3
  );
  const [pieces, setPieces] = useState<Record<ArmorSlot, ArmorPiece>>(
    initialLoadout?.pieces || {
      head: findPiece('head-melahoa-bloom-z', 'head'),
      chest: findPiece('chest-narga-vest-x', 'chest'),
      arms: findPiece('arms-narga-guards-x', 'arms'),
      waist: findPiece('waist-melahoa-trunk-z', 'waist'),
      legs: findPiece('legs-melahoa-taproot-z', 'legs'),
    }
  );
  const [manualPlacements, setManualPlacements] = useState<
    { container: ContainerName; decorationId: string }[]
  >(
    initialLoadout?.placements.map((p) => ({
      container: p.container,
      decorationId: p.decoration.id,
    })) || []
  );

  const [addingToContainer, setAddingToContainer] = useState<ContainerName>('head');
  const [selectedDecoId, setSelectedDecoId] = useState<string>(DECORATIONS[0].id);
  const [benchSkillTab, setBenchSkillTab] = useState<
    'all' | 'system' | 'offense' | 'defense' | 'support'
  >('all');
  const [publishOpen, setPublishOpen] = useState(false);
  const [pubName, setPubName] = useState('');
  const [pubCategory, setPubCategory] = useState<'slot-efficient' | 'popular'>('slot-efficient');
  const [pubArchetype, setPubArchetype] = useState('Custom Mixed Set');
  const [pubWeaponFocus, setPubWeaponFocus] = useState('');
  const [pubNotes, setPubNotes] = useState('');
  const [pubSkillRoles, setPubSkillRoles] = useState<Record<string, OpenSkillRole>>({});
  const [pubExtraSkillId, setPubExtraSkillId] = useState('');
  const [pubExtraRole, setPubExtraRole] = useState<OpenSkillRole>('open-prio');
  const [pubAutoAdjust, setPubAutoAdjust] = useState(true);

  const loadPresetSet = (preset: 'ceanataur-hypno' | 'melahoa-narga') => {
    if (preset === 'ceanataur-hypno') {
      setHunterClass('blademaster');
      setWeaponSlots(0);
      setPieces({
        head: findPiece('head-ceanataur-helm-x', 'head'),
        chest: findPiece('chest-hypno-mail-x', 'chest'),
        arms: findPiece('arms-ceanataurvambracesx', 'arms'),
        waist: findPiece('waist-ceanataur-tasset-x', 'waist'),
        legs: findPiece('legs-ceanataur-greaves-x', 'legs'),
      });
      setManualPlacements([]);
    } else {
      setHunterClass('gunner');
      setWeaponSlots(3);
      setPieces({
        head: findPiece('head-melahoa-bloom-z', 'head'),
        chest: findPiece('chest-narga-vest-x', 'chest'),
        arms: findPiece('arms-narga-guards-x', 'arms'),
        waist: findPiece('waist-melahoa-trunk-z', 'waist'),
        legs: findPiece('legs-melahoa-taproot-z', 'legs'),
      });
      setManualPlacements([]);
    }
  };

  const baseStats = useMemo(() => computeBaseArmorStats(pieces), [pieces]);

  // Compute remaining capacity per container & final points
  const computed = useMemo(() => {
    const cap: Record<ContainerName, number> = {
      head: pieces.head.slots,
      chest: pieces.chest.slots,
      arms: pieces.arms.slots,
      waist: pieces.waist.slots,
      legs: pieces.legs.slots,
      weapon: weaponSlots,
    };

    const points: Record<string, number> = { ...baseStats.basePoints };
    const validPlacements: SlottedDecoration[] = [];

    for (const item of manualPlacements) {
      const deco = DECORATION_MAP[item.decorationId];
      if (!deco) continue;
      if (cap[item.container] < deco.slotsRequired) continue;
      cap[item.container] -= deco.slotsRequired;
      const mult = item.container === 'chest' ? baseStats.torsoIncMultiplier : 1;
      const eff = deco.primaryPoints * mult;
      points[deco.primarySkill] = (points[deco.primarySkill] || 0) + eff;
      if (deco.secondarySkill && deco.secondaryPoints) {
        points[deco.secondarySkill] =
          (points[deco.secondarySkill] || 0) + deco.secondaryPoints * mult;
      }
      validPlacements.push({
        container: item.container,
        decoration: deco,
        effectivePoints: eff,
      });
    }

    const totalSlots =
      pieces.head.slots +
      pieces.chest.slots +
      pieces.arms.slots +
      pieces.waist.slots +
      pieces.legs.slots +
      weaponSlots;
    const usedSlots = validPlacements.reduce(
      (s, p) => s + p.decoration.slotsRequired,
      0
    );

    const { activated, negative } = evaluateSkillPoints(points);

    return {
      remainingContainers: cap,
      finalPoints: points,
      placements: validPlacements,
      totalSlots,
      usedSlots,
      unusedSlots: totalSlots - usedSlots,
      activated,
      negative,
    };
  }, [pieces, weaponSlots, manualPlacements, baseStats]);

  const workbenchEval = useMemo(
    () =>
      computeWorkbenchEvaluation(
        pieces,
        computed.finalPoints,
        hunterClass,
        armorCatalog
      ),
    [pieces, computed.finalPoints, hunterClass, armorCatalog]
  );

  const matchesBenchSkillTab = (skillId: string): boolean => {
    const def = SKILL_MAP[skillId];
    if (!def) return benchSkillTab === 'all';
    if (benchSkillTab === 'system') {
      return getSkillSystemType(skillId) === hunterClass;
    }
    if (benchSkillTab === 'offense') {
      return def.category === 'offense' || def.category === 'gunner';
    }
    if (benchSkillTab === 'defense') {
      return def.category === 'defense';
    }
    if (benchSkillTab === 'support') {
      return def.category === 'support' || def.category === 'utility';
    }
    return true;
  };

  const isWorkbenchSecondaryGroup = (skillId: string): boolean => {
    const def = SKILL_MAP[skillId];
    if (def?.hasTwoPointOneSlotDeco) return true;
    if (def?.category === 'support' || def?.category === 'utility') return true;
    if (skillId === 'all_resist' || skillId.includes('ward')) return true;
    return false;
  };

  const { primaryDecosSorted, secondaryDecosSorted, filteredDecosSorted } = useMemo(() => {
    const sortDecos = (a: (typeof DECORATIONS)[number], b: (typeof DECORATIONS)[number]) => {
      const nameA = SKILL_MAP[a.primarySkill]?.name || a.name;
      const nameB = SKILL_MAP[b.primarySkill]?.name || b.name;
      const cmp = nameA.localeCompare(nameB);
      if (cmp !== 0) return cmp;
      return b.primaryPoints - a.primaryPoints;
    };
    const allowed = DECORATIONS.filter((d) => {
      if (!isSkillAllowedForClass(d.primarySkill, hunterClass)) return false;
      return matchesBenchSkillTab(d.primarySkill);
    });
    const primary = allowed
      .filter((d) => !isWorkbenchSecondaryGroup(d.primarySkill) && d.tier !== 'support-2-in-1')
      .sort(sortDecos);
    const secondary = allowed
      .filter((d) => isWorkbenchSecondaryGroup(d.primarySkill) || d.tier === 'support-2-in-1')
      .sort(sortDecos);
    return {
      primaryDecosSorted: primary,
      secondaryDecosSorted: secondary,
      filteredDecosSorted: [...primary, ...secondary],
    };
  }, [hunterClass, benchSkillTab]);

  // Non-activated allowed skills grouped A-Z for Publish open-slot tagging
  const { primaryTagSkillOptions, secondaryTagSkillOptions } = useMemo(() => {
    const activeIds = new Set(computed.activated.map((a) => a.skillId));
    const allowed = SKILLS.filter(
      (sk) => !activeIds.has(sk.id) && isSkillAllowedForClass(sk.id, hunterClass)
    );
    const sortByName = (a: (typeof SKILLS)[number], b: (typeof SKILLS)[number]) =>
      a.name.localeCompare(b.name);
    return {
      primaryTagSkillOptions: allowed
        .filter((sk) => !isWorkbenchSecondaryGroup(sk.id))
        .sort(sortByName),
      secondaryTagSkillOptions: allowed
        .filter((sk) => isWorkbenchSecondaryGroup(sk.id))
        .sort(sortByName),
    };
  }, [computed.activated, hunterClass]);

  // Generalized weapon slot impact (0..3) showing +4/+5 (3s), +3 (2s), and +2 Support (1s) capacity
  const weaponComparison = useMemo(() => {
    const usedOnWeapon = computed.placements
      .filter((p) => p.container === 'weapon')
      .reduce((s, p) => s + p.decoration.slotsRequired, 0);

    return ([0, 1, 2, 3] as const).map((ws) => {
      const simCap: Record<ContainerName, number> = {
        ...computed.remainingContainers,
        weapon: Math.max(0, ws - usedOnWeapon),
      };
      const vals = Object.values(simCap);
      const count3 = vals.filter((v) => v >= 3).length;
      const count2 = vals.filter((v) => v === 2).length;
      const count1 = vals.filter((v) => v === 1).length;
      const totalFree = vals.reduce((a, b) => a + b, 0);

      // Maximum single-tier jewels that fit across the open container geometry
      const maxThreeSlotDecos = count3;
      const maxTwoSlotDecos = count3 + count2; // each 3s or 2s container fits one 2-slot deco
      const maxOneSlotDecos = totalFree; // each slot fits one +2 support (1s) deco

      const geometryParts: string[] = [];
      if (count3 > 0) geometryParts.push(`${count3}×3s`);
      if (count2 > 0) geometryParts.push(`${count2}×2s`);
      if (count1 > 0) geometryParts.push(`${count1}×1s`);

      return {
        weaponSlots: ws,
        totalFree,
        geometryLabel: geometryParts.length > 0 ? geometryParts.join(' · ') : 'Full',
        maxThreeSlotDecos,
        maxTwoSlotDecos,
        maxOneSlotDecos,
        fourPtSwing: maxThreeSlotDecos * 4,
        threePtSwing: maxTwoSlotDecos * 3,
        supportTwoSwing: maxOneSlotDecos * 2,
      };
    });
  }, [computed]);

  const handleHunterClassChange = (cls: 'blademaster' | 'gunner') => {
    if (cls === hunterClass) return;
    setHunterClass(cls);
    const updatedPieces: Record<ArmorSlot, ArmorPiece> = { ...pieces };
    const changedSlots = new Set<ArmorSlot>();

    for (const { key } of SLOTS) {
      if (!isPieceAllowedForClass(updatedPieces[key], cls)) {
        const replacement =
          armorCatalog
            .filter((p) => p.slot === key && isPieceAllowedForClass(p, cls))
            .sort(compareArmorPiecesByTierAlpha)[0] || updatedPieces[key];
        updatedPieces[key] = replacement;
        changedSlots.add(key);
      }
    }

    if (changedSlots.size > 0) {
      setPieces(updatedPieces);
      setManualPlacements((prev) => {
        const rem: Record<ArmorSlot, number> = {
          head: updatedPieces.head.slots,
          chest: updatedPieces.chest.slots,
          arms: updatedPieces.arms.slots,
          waist: updatedPieces.waist.slots,
          legs: updatedPieces.legs.slots,
        };
        return prev.filter((item) => {
          if (item.container === 'weapon') return true;
          const deco = DECORATION_MAP[item.decorationId];
          if (deco && rem[item.container] >= deco.slotsRequired) {
            rem[item.container] -= deco.slotsRequired;
            return true;
          }
          return false;
        });
      });
    }
  };

  const handlePieceChange = (slot: ArmorSlot, pieceId: string) => {
    const found = armorCatalog.find((p) => p.id === pieceId);
    if (!found || !isPieceAllowedForClass(found, hunterClass)) return;
    setPieces((prev) => ({ ...prev, [slot]: found }));
    // Prune any placements in that slot that exceed new slot capacity
    setManualPlacements((prev) => {
      let rem = found.slots;
      return prev.filter((item) => {
        if (item.container !== slot) return true;
        const deco = DECORATION_MAP[item.decorationId];
        if (deco && rem >= deco.slotsRequired) {
          rem -= deco.slotsRequired;
          return true;
        }
        return false;
      });
    });
  };

  const handleAutoOptimize = () => {
    // Preserve any already-activated skills or skills close to threshold (>=6), and optimize the whole set
    const activeTargets = Object.entries(computed.finalPoints)
      .filter(([, pts]) => pts >= 6)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4)
      .map(([skillId, pts]) => {
        const def = SKILL_MAP[skillId];
        const thresh =
          def?.thresholds
            .filter((t) => !t.isNegative && t.points >= 10)
            .sort((a, b) => a.points - b.points)
            .find((t) => t.points >= pts) ||
          def?.thresholds.filter((t) => !t.isNegative).sort((a, b) => b.points - a.points)[0];
        return { skillId, points: thresh?.points || 10 };
      });

    const sol = optimizeDecorationsForSet(pieces, {
      hunterClass,
      weaponSlots,
      targets: activeTargets,
      allowPointOvershoot: true,
    });

    if (sol) {
      setManualPlacements(
        sol.placements.map((p) => ({
          container: p.container,
          decorationId: p.decoration.id,
        }))
      );
    }
  };

  const effectiveSelectedDecoId = filteredDecosSorted.some((d) => d.id === selectedDecoId)
    ? selectedDecoId
    : filteredDecosSorted[0]?.id || selectedDecoId;

  const addManualDecoration = () => {
    const deco = DECORATION_MAP[effectiveSelectedDecoId];
    if (!deco) return;
    if (computed.remainingContainers[addingToContainer] < deco.slotsRequired) return;
    setManualPlacements((prev) => [
      ...prev,
      { container: addingToContainer, decorationId: deco.id },
    ]);
  };

  const removePlacement = (container: ContainerName, indexWithinContainer: number) => {
    let seen = 0;
    setManualPlacements((prev) =>
      prev.filter((item) => {
        if (item.container !== container) return true;
        if (seen === indexWithinContainer) {
          seen += 1;
          return false;
        }
        seen += 1;
        return true;
      })
    );
  };

  const handleSaveCurrent = () => {
    const sol: ArmorSetSolution = {
      id: `wb-${Date.now()}`,
      pieces,
      weaponSlots,
      torsoIncMultiplier: baseStats.torsoIncMultiplier,
      totalDefense: baseStats.totalDefense,
      resistances: baseStats.resistances,
      basePoints: baseStats.basePoints,
      finalPoints: computed.finalPoints,
      activatedSkills: computed.activated,
      negativeSkills: computed.negative,
      placements: computed.placements,
      totalSlots: computed.totalSlots,
      usedSlots: computed.usedSlots,
      unusedSlots: computed.unusedSlots,
      remainingContainers: computed.remainingContainers,
      bonusActivatedSkills: [],
      score: 0,
    };
    const label =
      computed.activated.map((a) => a.activeLabel || a.skillName).join(' + ') ||
      `${pieces.head.name} Mix`;
    onSaveBuild(sol, label);
  };

  const openPublishPanel = () => {
    const defaultName =
      computed.activated.map((a) => a.activeLabel || a.skillName).join(' + ') ||
      `${pieces.head.name} Mix`;
    setPubName(defaultName);
    setPubArchetype(
      computed.unusedSlots >= 4 ? 'Open-Slot Mixed Set' : 'Custom Mixed Set'
    );
    setPubWeaponFocus(
      hunterClass === 'blademaster' ? 'Blademaster General' : 'Gunner General'
    );
    setPubNotes('');
    setPubSkillRoles({});
    setPubExtraSkillId('');
    setPublishOpen(true);
  };

  const handleAutoAdjustSlots = () => {
    if (computed.placements.length === 0) return;
    const compacted = autoCompactManualPlacements(
      pieces,
      weaponSlots,
      computed.placements,
      true
    );
    setManualPlacements(
      compacted.placements.map((p) => ({
        container: p.container,
        decorationId: p.decoration.id,
      }))
    );
  };

  const handleConfirmPublish = () => {
    if (!onPublishToDiscovered) return;
    const targets = computed.activated.map((a) => ({
      skillId: a.skillId,
      points: a.targetPoints ?? Math.max(10, Math.floor(a.points / 5) * 5),
    }));

    let finalPlacementsToSave = manualPlacements;
    let finalUnusedSlots = computed.unusedSlots;
    if (pubAutoAdjust && computed.placements.length > 0) {
      // First compact exact manual jewels across armor + weapon preserving intact 2s/3s containers
      const compacted = autoCompactManualPlacements(
        pieces,
        weaponSlots,
        computed.placements,
        true
      );
      finalPlacementsToSave = compacted.placements.map((p) => ({
        container: p.container,
        decorationId: p.decoration.id,
      }));
      let bestRem = compacted.remainingContainers;
      let bestUsed = compacted.placements.reduce(
        (s, p) => s + p.decoration.slotsRequired,
        0
      );

      // Also check if re-optimizing for all currently activated skills yields fewer slots or cleaner 2s/3s open containers
      if (targets.length > 0) {
        const opt = optimizeDecorationsForSet(pieces, {
          hunterClass,
          weaponSlots,
          targets,
          allowPointOvershoot: true,
        });
        if (opt) {
          const allKept = computed.activated.every((a) =>
            opt.activatedSkills.some(
              (oa) => oa.skillId === a.skillId && oa.points >= (a.targetPoints ?? a.points)
            )
          );
          const optBetterNeg = opt.negativeSkills.length <= computed.negative.length;
          const optGeomDiff = compareOpenContainerGeometry(opt.remainingContainers, bestRem);
          if (
            allKept &&
            optBetterNeg &&
            (opt.usedSlots < bestUsed || (opt.usedSlots === bestUsed && optGeomDiff > 0))
          ) {
            finalPlacementsToSave = opt.placements.map((p) => ({
              container: p.container,
              decorationId: p.decoration.id,
            }));
            bestRem = opt.remainingContainers;
            bestUsed = opt.usedSlots;
          }
        }
      }
      finalUnusedSlots = computed.totalSlots - bestUsed;
    }

    const openSkillTags = Object.entries(pubSkillRoles).map(([skillId, role]) => ({
      skillId,
      role,
    }));
    const hasOpenPrio = openSkillTags.some((t) => t.role === 'open-prio');
    const hasOpenSupport = openSkillTags.some((t) => t.role === 'open-support');
    const tags = ['Community'];
    if (finalUnusedSlots > 0) tags.push(`${finalUnusedSlots} Open Slots`);
    if (hasOpenPrio) tags.push('Open Prio');
    if (hasOpenSupport) tags.push('Open Support');

    const entry: DiscoveredSetEntry = {
      id: `custom-${Date.now()}`,
      name: pubName.trim() || `${pieces.head.name} Mix`,
      category: pubCategory,
      archetype: pubArchetype.trim() || 'Custom Mixed Set',
      hunterClass,
      weaponFocus:
        pubWeaponFocus.trim() || (hunterClass === 'blademaster' ? 'Blademaster' : 'Gunner'),
      weaponSlots,
      pieceIds: {
        head: pieces.head.id,
        chest: pieces.chest.id,
        arms: pieces.arms.id,
        waist: pieces.waist.id,
        legs: pieces.legs.id,
      },
      targets,
      notes:
        pubNotes.trim() ||
        `Added from Workbench (${hunterClass}, ${weaponSlots}-slot weapon, ${finalUnusedSlots} open slots).`,
      tags,
      isCommunityCustom: true,
      createdAt: Date.now(),
      openSkillTags,
      placements: finalPlacementsToSave,
    };
    onPublishToDiscovered(entry);
    setPublishOpen(false);
  };

  const handleNegateNegativeSkill = (skillId: string) => {
    const plan = findNegationPlanForSkill(
      skillId,
      computed.finalPoints,
      computed.remainingContainers,
      baseStats.torsoIncMultiplier
    );
    if (!plan.success || plan.placements.length === 0) return;
    setManualPlacements((prev) => [
      ...prev,
      ...plan.placements.map((p) => ({
        container: p.container,
        decorationId: p.decoration.id,
      })),
    ]);
  };

  const { primarySkillRows, secondarySkillRows, negativeSkillRows } = useMemo(() => {
    const rows = Object.entries(computed.finalPoints)
      .filter(([skillId, pts]) => pts !== 0 && matchesBenchSkillTab(skillId))
      .map(([skillId, total]) => {
        const def = SKILL_MAP[skillId];
        const base = baseStats.basePoints[skillId] || 0;
        const deco = total - base;
        const activePos = def?.thresholds
          .filter((t) => !t.isNegative && t.points <= total)
          .sort((a, b) => b.points - a.points)[0];
        const nextPos = def?.thresholds
          .filter((t) => !t.isNegative && t.points > total)
          .sort((a, b) => a.points - b.points)[0];
        const negInfo = getNegativeSkillFixInfo(skillId, total);
        const oppositeClassSkill = total > 0 && !isSkillAllowedForClass(skillId, hunterClass);
        const overshoot = activePos ? Math.max(0, total - activePos.points) : 0;
        const negPlan =
          total < 0 && negInfo.isTriggered
            ? findNegationPlanForSkill(
                skillId,
                computed.finalPoints,
                computed.remainingContainers,
                baseStats.torsoIncMultiplier
              )
            : null;

        return {
          skillId,
          name: def?.name || skillId,
          base,
          deco,
          total,
          activeLabel: activePos?.label || negInfo.activeLabel || null,
          isNegative: negInfo.isTriggered,
          negInfo,
          negPlan,
          oppositeClassSkill,
          overshoot,
          nextThreshold: total > 0 ? (nextPos?.points ?? null) : null,
        };
      });
    const positiveRows = rows.filter((r) => r.total > 0);
    const negRows = rows
      .filter((r) => r.total < 0)
      .sort((a, b) => {
        // Triggered negatives first (closest to -9/-14/-19 first), then already-safe negatives A-Z
        if (a.isNegative !== b.isNegative) return a.isNegative ? -1 : 1;
        if (a.isNegative && b.isNegative) {
          if (a.negInfo.pointsToStep !== b.negInfo.pointsToStep) {
            return a.negInfo.pointsToStep - b.negInfo.pointsToStep;
          }
        }
        return a.name.localeCompare(b.name);
      });
    return {
      primarySkillRows: positiveRows
        .filter((r) => !isWorkbenchSecondaryGroup(r.skillId))
        .sort((a, b) => a.name.localeCompare(b.name)),
      secondarySkillRows: positiveRows
        .filter((r) => isWorkbenchSecondaryGroup(r.skillId))
        .sort((a, b) => a.name.localeCompare(b.name)),
      negativeSkillRows: negRows,
    };
  }, [
    computed.finalPoints,
    computed.remainingContainers,
    baseStats.basePoints,
    baseStats.torsoIncMultiplier,
    benchSkillTab,
    hunterClass,
  ]);

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-6">
      {/* Top Toolbar */}
      <section className="bg-slate-900 border border-slate-800 rounded-xl p-4 sm:p-5 flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="font-display text-lg sm:text-xl font-semibold text-slate-50">
            Piece-by-Piece Workbench &amp; Slot-Math Lab
          </h1>
          <p className="text-xs text-slate-400 mt-0.5">
            Test any mixed armor combination from Head to Legs, inspect Torso Inc multipliers, and check what +2 support or +3/+4 priority skills fit your remaining slots.
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => loadPresetSet('ceanataur-hypno')}
            className="px-3 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-lg cursor-pointer whitespace-nowrap min-h-[38px]"
          >
            Load Ceanataur X + Hypno Mail
          </button>
          <button
            type="button"
            onClick={() => loadPresetSet('melahoa-narga')}
            className="px-3 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-100 rounded-lg cursor-pointer whitespace-nowrap min-h-[38px]"
          >
            Load Melahoa Z + Narga X Gunner
          </button>
          <button
            type="button"
            onClick={handleAutoOptimize}
            className="px-3.5 py-2 text-xs font-semibold bg-emerald-500 hover:bg-emerald-400 text-slate-950 rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap min-h-[38px]"
          >
            <Wand2 className="w-3.5 h-3.5" />
            Optimize Decorations
          </button>
          <button
            type="button"
            onClick={handleSaveCurrent}
            className="px-3.5 py-2 text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg cursor-pointer whitespace-nowrap min-h-[38px]"
          >
            Save Build
          </button>
          {onPublishToDiscovered && (
            <button
              type="button"
              onClick={openPublishPanel}
              className="px-3.5 py-2 text-xs font-semibold bg-sky-500 hover:bg-sky-400 text-slate-950 rounded-lg flex items-center gap-1.5 cursor-pointer whitespace-nowrap min-h-[38px]"
            >
              <Send className="w-3.5 h-3.5" />
              Publish to Discovered
            </button>
          )}
        </div>
      </section>

      {/* Inline Publish to Discovered Sets Panel */}
      {publishOpen && onPublishToDiscovered && (
        <section className="bg-slate-900 border border-sky-500/40 rounded-xl p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-sky-300">
                Publish Current Build to Discovered Sets
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Mark any activated skill (or add an open-slot fit) as <span className="text-amber-300 font-medium">Open Prio</span> or <span className="text-sky-300 font-medium">Open Support</span>. Sign in with Google on Discovered Sets to sync across views.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setPublishOpen(false)}
              className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer"
              aria-label="Close publish panel"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <label className="space-y-1">
              <span className="text-slate-400">Set Name</span>
              <input
                type="text"
                value={pubName}
                onChange={(e) => setPubName(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 text-slate-100"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Category</span>
              <select
                value={pubCategory}
                onChange={(e) => setPubCategory(e.target.value as 'slot-efficient' | 'popular')}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 text-slate-100"
              >
                <option value="slot-efficient">Slot Efficient</option>
                <option value="popular">Popular Online</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Archetype</span>
              <input
                type="text"
                value={pubArchetype}
                onChange={(e) => setPubArchetype(e.target.value)}
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 text-slate-100"
              />
            </label>
            <label className="space-y-1">
              <span className="text-slate-400">Weapon Focus</span>
              <input
                type="text"
                value={pubWeaponFocus}
                onChange={(e) => setPubWeaponFocus(e.target.value)}
                placeholder="e.g. GS / LS / HBG"
                className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 text-slate-100"
              />
            </label>
          </div>

          <label className="block space-y-1 text-xs">
            <span className="text-slate-400">Notes (optional)</span>
            <input
              type="text"
              value={pubNotes}
              onChange={(e) => setPubNotes(e.target.value)}
              placeholder="Explain open slots, deco swaps, or monster matchup..."
              className="w-full bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 text-slate-100"
            />
          </label>

          {/* Activated Skills tagging */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-200">
              Tag Activated Skills (Core / Open Prio / Open Support)
            </div>
            {computed.activated.length === 0 ? (
              <div className="text-xs text-slate-500">
                No skills are currently at +10 yet. You can still add an open-slot skill tag below.
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {computed.activated.map((sk) => {
                  const currentRole = pubSkillRoles[sk.skillId];
                  return (
                    <div
                      key={sk.skillId}
                      className="flex items-center gap-1.5 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs"
                    >
                      <span className="text-emerald-400 font-medium">
                        {sk.activeLabel || sk.skillName}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setPubSkillRoles((prev) => {
                            const next = { ...prev };
                            if (next[sk.skillId] === 'open-prio') delete next[sk.skillId];
                            else next[sk.skillId] = 'open-prio';
                            return next;
                          })
                        }
                        className={`text-[10px] px-1.5 py-0.5 rounded border cursor-pointer ${
                          currentRole === 'open-prio'
                            ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
                            : 'text-amber-300 border-amber-500/40 hover:bg-amber-500/15'
                        }`}
                      >
                        Open Prio
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPubSkillRoles((prev) => {
                            const next = { ...prev };
                            if (next[sk.skillId] === 'open-support') delete next[sk.skillId];
                            else next[sk.skillId] = 'open-support';
                            return next;
                          })
                        }
                        className={`text-[10px] px-1.5 py-0.5 rounded border cursor-pointer ${
                          currentRole === 'open-support'
                            ? 'bg-sky-500 text-slate-950 border-sky-400 font-semibold'
                            : 'text-sky-300 border-sky-500/40 hover:bg-sky-500/15'
                        }`}
                      >
                        Open Support
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Add an open-slot skill tag from compatible remaining skills */}
            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
              <span className="text-slate-400">Add open-slot skill tag:</span>
              <select
                value={pubExtraSkillId}
                onChange={(e) => {
                  const sid = e.target.value;
                  setPubExtraSkillId(sid);
                  if (sid) {
                    setPubExtraRole(
                      isWorkbenchSecondaryGroup(sid) ? 'open-support' : 'open-prio'
                    );
                  }
                }}
                className="bg-slate-950 border border-slate-800 rounded-lg px-2 py-1.5 text-slate-200 min-w-[180px]"
              >
                <option value="">Choose open-slot skill...</option>
                {primaryTagSkillOptions.length > 0 && (
                  <optgroup label="Normal / Priority (A–Z)">
                    {primaryTagSkillOptions.map((sk) => (
                      <option key={sk.id} value={sk.id}>
                        {sk.name} (Prio)
                      </option>
                    ))}
                  </optgroup>
                )}
                {secondaryTagSkillOptions.length > 0 && (
                  <optgroup label="+2 Point / Utility / Support / Res (A–Z)">
                    {secondaryTagSkillOptions.map((sk) => (
                      <option key={sk.id} value={sk.id}>
                        {sk.name} (Support)
                      </option>
                    ))}
                  </optgroup>
                )}
              </select>
              <select
                value={pubExtraRole}
                onChange={(e) => setPubExtraRole(e.target.value as OpenSkillRole)}
                className="bg-slate-950 border border-slate-800 rounded-lg px-2 py-1.5 text-slate-200"
              >
                <option value="open-prio">Open Prio</option>
                <option value="open-support">Open Support</option>
              </select>
              <button
                type="button"
                disabled={!pubExtraSkillId}
                onClick={() => {
                  if (!pubExtraSkillId) return;
                  setPubSkillRoles((prev) => ({ ...prev, [pubExtraSkillId]: pubExtraRole }));
                  setPubExtraSkillId('');
                }}
                className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-100 cursor-pointer"
              >
                Add Tag
              </button>
            </div>

            {Object.entries(pubSkillRoles).some(
              ([id]) => !computed.activated.some((a) => a.skillId === id)
            ) && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {Object.entries(pubSkillRoles)
                  .filter(([id]) => !computed.activated.some((a) => a.skillId === id))
                  .map(([id, role]) => (
                    <span
                      key={id}
                      className={`inline-flex items-center gap-1.5 text-[11px] px-2 py-0.5 rounded border ${
                        role === 'open-prio'
                          ? 'bg-amber-500/15 border-amber-500/50 text-amber-200'
                          : 'bg-sky-500/15 border-sky-500/50 text-sky-200'
                      }`}
                    >
                      {SKILL_MAP[id]?.name || id} ·{' '}
                      {role === 'open-prio' ? 'Open Prio' : 'Open Support'}
                      <button
                        type="button"
                        onClick={() =>
                          setPubSkillRoles((prev) => {
                            const next = { ...prev };
                            delete next[id];
                            return next;
                          })
                        }
                        className="hover:text-rose-300 cursor-pointer"
                      >
                        ×
                      </button>
                    </span>
                  ))}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
            <label className="flex items-center gap-2 text-xs text-emerald-200 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={pubAutoAdjust}
                onChange={(e) => setPubAutoAdjust(e.target.checked)}
                className="rounded border-slate-700 bg-slate-950 text-emerald-500"
              />
              <span>Auto-adjust decorations to keep 2s/3s open slots intact</span>
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPublishOpen(false)}
                className="px-3 py-2 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmPublish}
                className="px-4 py-2 text-xs font-semibold bg-sky-500 hover:bg-sky-400 text-slate-950 rounded-lg cursor-pointer"
              >
                Add to Discovered Sets
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Main 2-Column Workbench */}
      <div className="grid grid-cols-1 xl:grid-cols-[1.15fr_1fr] gap-6 items-start">
        {/* Left: Armor Pieces + Manual Slotting */}
        <div className="space-y-6">
          <section className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div className="flex items-center gap-3">
                <div className="flex gap-1 p-1 bg-slate-950 border border-slate-800 rounded-lg">
                  {(['blademaster', 'gunner'] as const).map((cls) => (
                    <button
                      key={cls}
                      type="button"
                      onClick={() => handleHunterClassChange(cls)}
                      className={`px-3 py-1 text-xs font-medium rounded cursor-pointer whitespace-nowrap ${
                        hunterClass === cls
                          ? 'bg-amber-500 text-slate-950 font-semibold'
                          : 'text-slate-400 hover:text-slate-100'
                      }`}
                    >
                      {cls === 'blademaster' ? 'Blademaster' : 'Gunner'}
                    </button>
                  ))}
                </div>
                <div className="flex items-center gap-1.5 text-xs text-slate-400">
                  <span>Weapon:</span>
                  <div className="flex gap-1 p-1 bg-slate-950 border border-slate-800 rounded-lg">
                    {([0, 1, 2, 3] as const).map((ws) => (
                      <button
                        key={ws}
                        type="button"
                        onClick={() => setWeaponSlots(ws)}
                        className={`px-2 py-0.5 text-xs font-mono rounded cursor-pointer ${
                          weaponSlots === ws
                            ? 'bg-amber-500 text-slate-950 font-semibold'
                            : 'text-slate-400 hover:text-slate-100'
                        }`}
                      >
                        {ws === 0 ? '0' : 'O'.repeat(ws)}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2.5 flex-wrap text-xs text-slate-300 tabular-nums">
                <span>
                  Def <span className="font-mono font-semibold text-slate-50">{baseStats.totalDefense}</span>
                </span>
                <span className="text-slate-600">·</span>
                <span
                  className={
                    computed.unusedSlots === 0
                      ? 'text-emerald-400 font-semibold'
                      : computed.unusedSlots === 1
                      ? 'text-amber-300 font-semibold'
                      : 'text-slate-300'
                  }
                >
                  {computed.unusedSlots} unused {computed.unusedSlots === 1 ? 'slot' : 'slots'}
                </span>
                {baseStats.torsoIncMultiplier > 1 && (
                  <>
                    <span className="text-slate-600">·</span>
                    <span className="text-sky-400 font-medium">
                      Chest {baseStats.torsoIncMultiplier}x
                    </span>
                  </>
                )}
                <span className="text-slate-600">·</span>
                <span
                  className={`font-mono font-semibold px-2 py-0.5 rounded border ${
                    workbenchEval.noGoodSlots.length > 0 || workbenchEval.negativePenalty > 0
                      ? 'border-rose-500/50 bg-rose-500/10 text-rose-300'
                      : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  }`}
                >
                  Score {workbenchEval.netScore}
                  {workbenchEval.negativePenalty > 0
                    ? ` (−${workbenchEval.negativePenalty} neg)`
                    : ''}
                </span>
                {workbenchEval.isFullSameClass && (
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded border border-emerald-500/40 bg-emerald-500/10 text-emerald-300">
                    Full {hunterClass === 'blademaster' ? 'BM' : 'Gunner'} Set
                  </span>
                )}
                {workbenchEval.noGoodSlots.length > 0 && (
                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded border border-rose-500/60 bg-rose-500/15 text-rose-300">
                    No Good ({workbenchEval.noGoodSlots.length} opposite-class skill piece)
                  </span>
                )}
              </div>
            </div>

            {/* Piece Selector Table */}
            <div className="divide-y divide-slate-800">
              {SLOTS.map(({ key, label }) => {
                const current = pieces[key];
                const seenSig = new Set<string>();
                const eligible = armorCatalog
                  .filter((p) => {
                    if (p.slot !== key) return false;
                    if (!isPieceAllowedForClass(p, hunterClass)) return false;
                    const sig = `${p.name}|${p.rank}|${p.defense}|${p.slots}`;
                    if (seenSig.has(sig) && current.id !== p.id) return false;
                    seenSig.add(sig);
                    return true;
                  })
                  .sort(compareArmorPiecesByTierAlpha);

                const rankGroups: { rank: 'g' | 'high' | 'low'; label: string }[] = [
                  { rank: 'g', label: 'G-Rank' },
                  { rank: 'high', label: 'High Rank' },
                  { rank: 'low', label: 'Low Rank' },
                ];

                const containerDecos = manualPlacements
                  .filter((m) => m.container === key)
                  .map((m) => DECORATION_MAP[m.decorationId])
                  .filter(Boolean);
                const usedInSlot = containerDecos.reduce(
                  (s, d) => s + d.slotsRequired,
                  0
                );

                return (
                  <div key={key} className="py-3 space-y-2">
                    <div className="grid grid-cols-1 sm:grid-cols-[64px_1fr_auto] items-center gap-3">
                      <span className="text-xs font-medium text-slate-400">
                        {label}
                      </span>
                      <select
                        value={current.id}
                        onChange={(e) => handlePieceChange(key, e.target.value)}
                        className="w-full min-w-0 bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
                      >
                        {rankGroups.map((rg) => {
                          const groupPieces = eligible
                            .filter((p) => p.rank === rg.rank)
                            .sort((a, b) => a.name.localeCompare(b.name));
                          if (groupPieces.length === 0) return null;
                          return (
                            <optgroup key={rg.rank} label={rg.label}>
                              {groupPieces.map((p) => (
                                <option key={p.id} value={p.id}>
                                  {p.name}
                                </option>
                              ))}
                            </optgroup>
                          );
                        })}
                      </select>
                      <div className="flex items-center gap-2.5 shrink-0">
                        {(() => {
                          const suit = evaluatePieceClassSuitability(
                            current,
                            hunterClass,
                            armorCatalog
                          );
                          const role = suit.role;
                          const isBgHead =
                            current.slot === 'head' && current.hunterClass === 'both';
                          const lbl =
                            role === 'blademaster'
                              ? isBgHead
                                ? 'B·BG'
                                : 'B'
                              : role === 'gunner'
                              ? isBgHead
                                ? 'G·BG'
                                : 'G'
                              : 'BG';
                          return (
                            <>
                              <span
                                className={`font-mono text-[10px] px-1 py-0.2 rounded border ${
                                  role === 'blademaster'
                                    ? 'border-amber-500/50 text-amber-300 bg-amber-500/10'
                                    : role === 'gunner'
                                    ? 'border-sky-500/50 text-sky-300 bg-sky-500/10'
                                    : 'border-slate-700 text-slate-400 bg-slate-900'
                                }`}
                              >
                                {lbl}
                              </span>
                              {(suit.isNoGood || suit.oppositeSkillPts > 0 || suit.isOppositeRole) && (
                                <span className="font-mono text-[10px] px-1.5 py-0.2 rounded border border-rose-500/60 bg-rose-500/15 text-rose-300">
                                  {suit.isNoGood
                                    ? 'No Good'
                                    : `-${suit.negativeScorePenalty} neg`}
                                </span>
                              )}
                            </>
                          );
                        })()}
                        <SlotPips total={current.slots} used={usedInSlot} />
                        <span className="font-mono text-[11px] text-slate-400 tabular-nums w-14 text-right">
                          Def {current.defense}
                        </span>
                      </div>
                    </div>

                    {/* Per-Piece Skill Points */}
                    {current.torsoInc ? (
                      <div className="pl-0 sm:pl-[76px] text-[11px] font-medium text-sky-400">
                        Torso Inc (Chest 2x)
                      </div>
                    ) : (
                      (() => {
                        const pieceSkills = Object.entries(current.skills)
                          .filter(([, pts]) => pts !== 0)
                          .sort((a, b) =>
                            (SKILL_MAP[a[0]]?.name || a[0]).localeCompare(
                              SKILL_MAP[b[0]]?.name || b[0]
                            )
                          );
                        if (pieceSkills.length === 0) return null;
                        return (
                          <div className="pl-0 sm:pl-[76px] flex flex-wrap gap-x-2.5 gap-y-0.5 text-[11px] tabular-nums">
                            {pieceSkills.map(([sk, pts]) => {
                              const wrongClass = pts > 0 && !isSkillAllowedForClass(sk, hunterClass);
                              return (
                                <span
                                  key={sk}
                                  className={
                                    wrongClass
                                      ? 'text-rose-400 line-through'
                                      : pts > 0
                                      ? 'text-emerald-300/90'
                                      : 'text-rose-400/80'
                                  }
                                >
                                  {SKILL_MAP[sk]?.name || sk}{' '}
                                  <span className="font-mono">
                                    {pts > 0 ? `+${pts}` : pts}
                                  </span>
                                </span>
                              );
                            })}
                          </div>
                        );
                      })()
                    )}

                    {containerDecos.length > 0 && (
                      <div className="pl-0 sm:pl-[76px] flex flex-wrap gap-2">
                        {containerDecos.map((d, i) => {
                          const style = getDecorationColorStyle(
                            d,
                            SKILL_MAP[d.primarySkill]?.category
                          );
                          return (
                            <button
                              key={`${d.id}-${i}`}
                              type="button"
                              onClick={() => removePlacement(key, i)}
                              title="Click to remove decoration"
                              className={`inline-flex items-center gap-1.5 px-2 py-0.5 border hover:border-rose-500/70 rounded text-[11px] cursor-pointer ${style.badgeClass}`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full shrink-0 ${style.dotClass}`}
                              />
                              <span>{d.name}</span>
                              <span className="font-mono text-[10px] opacity-80">
                                {style.slotLabel}
                              </span>
                              <span className="font-mono text-amber-300">
                                +{d.primaryPoints * (key === 'chest' ? baseStats.torsoIncMultiplier : 1)}
                              </span>
                              <Trash2 className="w-3 h-3 text-slate-400" />
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* Weapon Row Decos */}
              <div className="py-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-400">
                    Weapon ({weaponSlots} slots)
                  </span>
                  <SlotPips
                    total={weaponSlots}
                    used={manualPlacements
                      .filter((m) => m.container === 'weapon')
                      .reduce(
                        (s, m) => s + (DECORATION_MAP[m.decorationId]?.slotsRequired || 0),
                        0
                      )}
                  />
                </div>
                {manualPlacements.some((m) => m.container === 'weapon') && (
                  <div className="flex flex-wrap gap-2">
                    {manualPlacements
                      .filter((m) => m.container === 'weapon')
                      .map((m) => DECORATION_MAP[m.decorationId])
                      .filter(Boolean)
                      .map((d, i) => (
                        <button
                          key={`${d.id}-${i}`}
                          type="button"
                          onClick={() => removePlacement('weapon', i)}
                          className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-slate-950 border border-slate-700 hover:border-rose-500/70 rounded text-[11px] text-slate-200 cursor-pointer"
                        >
                          <span>{d.name}</span>
                          <span className="font-mono text-amber-400">+{d.primaryPoints}</span>
                          <Trash2 className="w-3 h-3 text-slate-500" />
                        </button>
                      ))}
                  </div>
                )}
              </div>
            </div>

            {/* Total Equipment Points Below Equipment */}
            {(() => {
              const equipEntries = Object.entries(baseStats.basePoints)
                .filter(([, pts]) => pts !== 0)
                .sort((a, b) => {
                  if (a[1] > 0 && b[1] <= 0) return -1;
                  if (a[1] <= 0 && b[1] > 0) return 1;
                  return Math.abs(b[1]) - Math.abs(a[1]);
                });
              const positiveEquipSum = equipEntries.reduce(
                (sum, [, pts]) => (pts > 0 ? sum + pts : sum),
                0
              );
              if (equipEntries.length === 0) return null;
              return (
                <div className="pt-3 border-t border-slate-800 space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-slate-200">
                      Total Equipment Points
                      {baseStats.torsoIncMultiplier > 1
                        ? ` (incl. Chest ${baseStats.torsoIncMultiplier}x)`
                        : ''}
                    </span>
                    <span className="font-mono text-amber-300 tabular-nums">
                      +{positiveEquipSum} total base pts
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] tabular-nums">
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

            {/* Manual Decoration Injector */}
            <div className="pt-3 border-t border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-200">
                  Slot a Decoration Manually
                </span>
                {manualPlacements.length > 0 && (
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={handleAutoAdjustSlots}
                      title="Repack current decorations across armor and weapon to leave 2s/3s containers open"
                      className="text-xs text-emerald-300 hover:text-emerald-200 flex items-center gap-1 cursor-pointer font-medium"
                    >
                      <Wand2 className="w-3 h-3" />
                      Auto-Adjust Slots
                    </button>
                    <button
                      type="button"
                      onClick={() => setManualPlacements([])}
                      className="text-xs text-slate-400 hover:text-rose-400 flex items-center gap-1 cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Clear Decos
                    </button>
                  </div>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <select
                  value={addingToContainer}
                  onChange={(e) => setAddingToContainer(e.target.value as ContainerName)}
                  className="bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 text-xs text-slate-200"
                >
                  {CONTAINERS.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.label} ({computed.remainingContainers[c.key]} free)
                    </option>
                  ))}
                </select>
                <select
                  value={effectiveSelectedDecoId}
                  onChange={(e) => setSelectedDecoId(e.target.value)}
                  className="flex-1 min-w-[200px] bg-slate-950 border border-slate-800 rounded-lg px-2.5 py-2 text-xs text-slate-200"
                >
                  {primaryDecosSorted.length > 0 && (
                    <optgroup label="Normal / Priority Skills (A–Z)">
                      {primaryDecosSorted.map((d) => (
                        <option key={d.id} value={d.id}>
                          {SKILL_MAP[d.primarySkill]?.name || d.primarySkill} · {d.name} ({d.slotsRequired}s · +{d.primaryPoints}
                          {d.secondarySkill ? `, ${SKILL_MAP[d.secondarySkill]?.name} ${d.secondaryPoints}` : ''})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {secondaryDecosSorted.length > 0 && (
                    <optgroup label="+2 Point / Utility / Support / Resistance (A–Z)">
                      {secondaryDecosSorted.map((d) => (
                        <option key={d.id} value={d.id}>
                          {SKILL_MAP[d.primarySkill]?.name || d.primarySkill} · {d.name} ({d.slotsRequired}s · +{d.primaryPoints}
                          {d.secondarySkill ? `, ${SKILL_MAP[d.secondarySkill]?.name} ${d.secondaryPoints}` : ''})
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
                <button
                  type="button"
                  onClick={addManualDecoration}
                  disabled={
                    computed.remainingContainers[addingToContainer] <
                    (DECORATION_MAP[effectiveSelectedDecoId]?.slotsRequired ?? 99)
                  }
                  className="px-3 py-2 text-xs font-medium bg-amber-500 disabled:bg-slate-800 disabled:text-slate-500 hover:bg-amber-400 text-slate-950 rounded-lg flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Insert
                </button>
              </div>
            </div>
          </section>

          {/* Skill Points Ledger (sorted via class-aware tabs + alphabetical like Autogen) */}
          <section className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <h2 className="font-display text-base font-semibold text-slate-50">
                Complete Skill Point Breakdown
              </h2>
              <div className="flex flex-wrap gap-1">
                {(
                  [
                    { id: 'all', label: 'All' },
                    {
                      id: 'system',
                      label:
                        hunterClass === 'blademaster' ? 'Blademaster Only' : 'Gunner Only',
                    },
                    { id: 'offense', label: 'Offense' },
                    { id: 'defense', label: 'Defense & Res' },
                    { id: 'support', label: 'Support & Util' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setBenchSkillTab(tab.id)}
                    className={`px-2 py-1 text-[11px] font-medium rounded border cursor-pointer whitespace-nowrap ${
                      benchSkillTab === tab.id
                        ? 'bg-amber-500/20 border-amber-500/70 text-amber-200'
                        : 'bg-slate-950 border-slate-800 text-slate-400 hover:text-slate-200'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="text-[11px] text-slate-400 border-b border-slate-800">
                    <th className="pb-2 font-medium">Skill Tree (A–Z)</th>
                    <th className="pb-2 font-medium text-right">Base</th>
                    <th className="pb-2 font-medium text-right">Deco</th>
                    <th className="pb-2 font-medium text-right">Total</th>
                    <th className="pb-2 pl-4 font-medium">Active / Negative / Overshoot</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 tabular-nums">
                  {primarySkillRows.map((row) => (
                    <tr key={row.skillId}>
                      <td className="py-2 font-medium text-slate-200">
                        <span>{row.name}</span>
                        {row.oppositeClassSkill && (
                          <span className="ml-1.5 text-[10px] font-mono px-1 py-0.2 rounded bg-rose-500/15 text-rose-300 border border-rose-500/40">
                            Opposite (−neg)
                          </span>
                        )}
                      </td>
                      <td className="py-2 text-right font-mono text-slate-400">{row.base}</td>
                      <td className="py-2 text-right font-mono text-amber-400">
                        {row.deco > 0 ? `+${row.deco}` : row.deco}
                      </td>
                      <td
                        className={`py-2 text-right font-mono font-semibold ${
                          row.oppositeClassSkill || row.isNegative
                            ? 'text-rose-400'
                            : row.activeLabel
                            ? 'text-emerald-400'
                            : 'text-slate-200'
                        }`}
                      >
                        {row.total}
                      </td>
                      <td className="py-2 pl-4">
                        {row.oppositeClassSkill ? (
                          <span className="text-rose-400 font-medium">
                            Unusable on {hunterClass === 'blademaster' ? 'Blademaster' : 'Gunner'} (0 pts)
                          </span>
                        ) : row.activeLabel ? (
                          <span
                            className={
                              row.isNegative
                                ? 'text-rose-400 font-medium'
                                : 'text-emerald-400 font-medium'
                            }
                          >
                            {row.activeLabel}
                            {row.overshoot > 0 && !row.isNegative && (
                              <span className="ml-1.5 text-[11px] font-normal text-slate-400">
                                (+{row.overshoot} overshoot · 0 pts)
                              </span>
                            )}
                          </span>
                        ) : row.nextThreshold ? (
                          <span className="text-slate-400">
                            Needs +{row.nextThreshold - row.total} for {row.nextThreshold}
                          </span>
                        ) : (
                          <span className="text-slate-600">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {secondarySkillRows.length > 0 && (
                    <tr className="bg-slate-950/70">
                      <td
                        colSpan={5}
                        className="py-1.5 px-2 text-[10px] font-semibold uppercase tracking-wider text-sky-300 border-t border-slate-700/80"
                      >
                        +2 Point / Utility / Support / Resistance (A–Z)
                      </td>
                    </tr>
                  )}
                  {secondarySkillRows.map((row) => (
                    <tr key={row.skillId} className="bg-slate-950/25">
                      <td className="py-2 font-medium text-sky-100">
                        <span>{row.name}</span>
                        {row.oppositeClassSkill && (
                          <span className="ml-1.5 text-[10px] font-mono px-1 py-0.2 rounded bg-rose-500/15 text-rose-300 border border-rose-500/40">
                            Opposite (−neg)
                          </span>
                        )}
                      </td>
                      <td className="py-2 text-right font-mono text-slate-400">{row.base}</td>
                      <td className="py-2 text-right font-mono text-amber-400">
                        {row.deco > 0 ? `+${row.deco}` : row.deco}
                      </td>
                      <td
                        className={`py-2 text-right font-mono font-semibold ${
                          row.oppositeClassSkill || row.isNegative
                            ? 'text-rose-400'
                            : row.activeLabel
                            ? 'text-emerald-400'
                            : 'text-slate-200'
                        }`}
                      >
                        {row.total}
                      </td>
                      <td className="py-2 pl-4">
                        {row.oppositeClassSkill ? (
                          <span className="text-rose-400 font-medium">
                            Unusable on {hunterClass === 'blademaster' ? 'Blademaster' : 'Gunner'} (0 pts)
                          </span>
                        ) : row.activeLabel ? (
                          <span
                            className={
                              row.isNegative
                                ? 'text-rose-400 font-medium'
                                : 'text-emerald-400 font-medium'
                            }
                          >
                            {row.activeLabel}
                            {row.overshoot > 0 && !row.isNegative && (
                              <span className="ml-1.5 text-[11px] font-normal text-slate-400">
                                (+{row.overshoot} overshoot · 0 pts)
                              </span>
                            )}
                          </span>
                        ) : row.nextThreshold ? (
                          <span className="text-slate-400">
                            Needs +{row.nextThreshold - row.total} for {row.nextThreshold}
                          </span>
                        ) : (
                          <span className="text-slate-600">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {negativeSkillRows.length > 0 && (
                    <tr className="bg-rose-950/25">
                      <td
                        colSpan={5}
                        className="py-1.5 px-2 text-[10px] font-semibold uppercase tracking-wider text-rose-300 border-t border-rose-900/60"
                      >
                        Negative Skills — Negate at −9 / −14 / −19 (Lower Priority to Build Positive)
                      </td>
                    </tr>
                  )}
                  {negativeSkillRows.map((row) => {
                    const fix = row.negInfo;
                    const plan = row.negPlan;
                    return (
                      <tr
                        key={row.skillId}
                        className={row.isNegative ? 'bg-rose-950/15' : 'bg-slate-950/20'}
                      >
                        <td
                          className={`py-2 font-medium ${
                            row.isNegative ? 'text-rose-200' : 'text-slate-400'
                          }`}
                        >
                          {row.name}
                        </td>
                        <td className="py-2 text-right font-mono text-slate-400">{row.base}</td>
                        <td className="py-2 text-right font-mono text-amber-400">
                          {row.deco > 0 ? `+${row.deco}` : row.deco}
                        </td>
                        <td
                          className={`py-2 text-right font-mono font-semibold ${
                            row.isNegative ? 'text-rose-400' : 'text-slate-400'
                          }`}
                        >
                          {row.total}
                        </td>
                        <td className="py-2 pl-4">
                          {row.isNegative ? (
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="space-y-0.5">
                                <span className="text-rose-400 font-medium">
                                  {row.activeLabel}
                                </span>
                                {fix.stepSafeTarget !== null && (
                                  <div className="text-[11px] text-slate-400 tabular-nums">
                                    <span className="text-amber-300 font-medium">
                                      Negate → {fix.stepSafeTarget} (+{fix.pointsToStep} pt
                                      {fix.pointsToStep === 1 ? '' : 's'})
                                    </span>
                                    {fix.fullSafeTarget !== null &&
                                      fix.fullSafeTarget !== fix.stepSafeTarget && (
                                        <span>
                                          {' '}
                                          · Full → {fix.fullSafeTarget} (+{fix.pointsToFull})
                                        </span>
                                      )}
                                    <span className="text-slate-500">
                                      {' '}
                                      (vs +{fix.pointsToPositive} to go +10)
                                    </span>
                                  </div>
                                )}
                              </div>
                              {plan?.success && (
                                <button
                                  type="button"
                                  onClick={() => handleNegateNegativeSkill(row.skillId)}
                                  title={`Slot ${plan.slotsUsed}s deco${
                                    plan.slotsUsed === 1 ? '' : 's'
                                  } to reach ${row.total + plan.pointsAdded}${
                                    plan.usedWeapon ? ' (uses weapon slot)' : ' (armor only)'
                                  }`}
                                  className="px-2 py-1 text-[10px] font-semibold bg-amber-500/20 hover:bg-amber-500/35 border border-amber-500/50 text-amber-200 rounded flex items-center gap-1 cursor-pointer whitespace-nowrap"
                                >
                                  <ShieldCheck className="w-3 h-3" />
                                  Negate (+{plan.pointsAdded} · {plan.slotsUsed}s)
                                </button>
                              )}
                            </div>
                          ) : (
                            <span className="text-slate-400 tabular-nums">
                              {row.total === -9 ? (
                                <span className="text-emerald-400/90 font-medium">
                                  Safe at −9 (negated)
                                </span>
                              ) : fix.firstNegThreshold !== null ? (
                                <>
                                  Safe ({row.total - fix.firstNegThreshold} above{' '}
                                  {fix.firstNegThreshold})
                                </>
                              ) : (
                                'Safe (below threshold)'
                              )}
                              <span className="ml-1.5 text-[11px] text-slate-600">
                                · +{fix.pointsToPositive} to go +10
                              </span>
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        {/* Right: Generalized Weapon Slot Impact (0–3 Slots) */}
        <div className="space-y-6 xl:sticky xl:top-20 self-start">
          <section className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-50">
                Weapon Slot Impact (0–3 Slots)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Generalized decoration capacity combining your open armor slots with 0–3 weapon slots.
              </p>
              <p className="text-[11px] text-slate-500 mt-1 tabular-nums font-mono">
                Open now: H({computed.remainingContainers.head}) · C({computed.remainingContainers.chest}) · A({computed.remainingContainers.arms}) · W({computed.remainingContainers.waist}) · L({computed.remainingContainers.legs}) · Wep({computed.remainingContainers.weapon})
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {weaponComparison.map((item) => (
                <button
                  key={item.weaponSlots}
                  type="button"
                  onClick={() => setWeaponSlots(item.weaponSlots)}
                  className={`text-left p-3.5 rounded-lg border transition-colors cursor-pointer ${
                    weaponSlots === item.weaponSlots
                      ? 'bg-slate-950 border-amber-500/80'
                      : 'bg-slate-950/50 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-slate-100">
                      {item.weaponSlots}-Slot Weapon
                    </span>
                    <span className="font-mono text-amber-400 tabular-nums">
                      {item.totalFree} free
                    </span>
                  </div>
                  <div className="text-[10px] font-mono text-slate-500 mt-0.5 tabular-nums">
                    {item.geometryLabel}
                  </div>
                  <div className="mt-2.5 space-y-1.5 text-[11px] tabular-nums">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-300">+4 / +5 (3s)</span>
                      <span
                        className={`font-mono font-medium ${
                          item.maxThreeSlotDecos > 0 ? 'text-amber-300' : 'text-slate-600'
                        }`}
                      >
                        {item.maxThreeSlotDecos > 0
                          ? `up to ${item.maxThreeSlotDecos}× (+${item.fourPtSwing}+)`
                          : '—'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-300">+3 Prio (2s)</span>
                      <span
                        className={`font-mono font-medium ${
                          item.maxTwoSlotDecos > 0 ? 'text-amber-200' : 'text-slate-600'
                        }`}
                      >
                        {item.maxTwoSlotDecos > 0
                          ? `up to ${item.maxTwoSlotDecos}× (+${item.threePtSwing})`
                          : '—'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-slate-300">+2 Support (1s)</span>
                      <span
                        className={`font-mono font-medium ${
                          item.maxOneSlotDecos >= 5
                            ? 'text-emerald-400'
                            : item.maxOneSlotDecos > 0
                            ? 'text-sky-300'
                            : 'text-slate-600'
                        }`}
                      >
                        {item.maxOneSlotDecos >= 5
                          ? `${item.maxOneSlotDecos}× (+${item.supportTwoSwing} · full!)`
                          : item.maxOneSlotDecos > 0
                          ? `${item.maxOneSlotDecos}× (+${item.supportTwoSwing})`
                          : '—'}
                      </span>
                    </div>
                  </div>
                </button>
              ))}
            </div>

            <div className="pt-3 border-t border-slate-800 space-y-1.5 text-[11px] text-slate-400">
              <div className="font-semibold text-slate-200">
                MHFU Open-Slot Quick Reference
              </div>
              <p>
                <span className="text-amber-300 font-mono">+4/+5 (3s) &amp; +3 (2s):</span>{' '}
                Priority skills scale on 2s/3s containers (e.g. 6 base + 3s/+4 jewel = 10 pts).
              </p>
              <p>
                <span className="text-emerald-400 font-mono">+2 (1s) Support:</span>{' '}
                5 open slots of any shape cover any 0-base +2 support/resistance skill to +10.
              </p>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
