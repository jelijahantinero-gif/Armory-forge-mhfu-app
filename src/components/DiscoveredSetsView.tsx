import { useMemo, useState } from 'react';
import {
  ArrowBigDown,
  ArrowBigUp,
  BookmarkPlus,
  Cloud,
  CloudUpload,
  LogIn,
  LogOut,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  Tag,
  Trash2,
  Wrench,
} from 'lucide-react';
import type { User } from '../lib/firebase';
import {
  DISCOVERED_SETS,
  DiscoveredOpenSkillTag,
  DiscoveredSetEntry,
  OpenSkillRole,
} from '../data/discoveredSets';
import { DECORATION_MAP, getDecorationColorStyle } from '../data/decorations';
import { SKILL_MAP } from '../data/skills';
import {
  DiscoveredSkillTagsMap,
  DiscoveredVotesMap,
  loadDiscoveredSkillTags,
  loadDiscoveredVotes,
  saveDiscoveredSkillTags,
  saveDiscoveredVotes,
  setSkillTagForSet,
  toggleDiscoveredVote,
} from '../engine/discoveredStore';
import {
  analyzeRemainingSlots,
  autoCompactManualPlacements,
  computeBaseArmorStats,
  countFivePointDecos,
  evaluateSkillPoints,
  optimizeDecorationsForSet,
} from '../engine/slotOptimizer';
import {
  ArmorPiece,
  ArmorSetSolution,
  ArmorSlot,
  BuildCategory,
  ContainerName,
  PossibleExtraSkillOption,
  SlottedDecoration,
} from '../types/mhfu';
import { SlotPips } from './SlotPips';

interface DiscoveredSetsViewProps {
  armorCatalog: ArmorPiece[];
  customSets: DiscoveredSetEntry[];
  currentUser: User | null;
  localOnlyCount: number;
  syncBusy: boolean;
  syncError: string | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onSyncLocalSets: () => void;
  onUpdateCloudSetTags: (setId: string, tags: DiscoveredOpenSkillTag[]) => void;
  onUpdateSetDetails: (setId: string, details: { name: string; notes: string }) => void;
  onDeleteCustomSet: (id: string) => void;
  onOpenWorkbenchNew: () => void;
  onOpenInWorkbench: (solution: ArmorSetSolution) => void;
  onLoadInSolver: (entry: DiscoveredSetEntry) => void;
  onSaveBuild: (solution: ArmorSetSolution, label: string) => void;
}

const SLOT_LABELS: { key: ArmorSlot; label: string }[] = [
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

type ClassFilter = 'all' | 'blademaster' | 'gunner' | 'zero-weapon';
type CategoryFilter = 'all' | BuildCategory | 'community';
type SortMode = 'default' | 'top' | 'newest';

interface ResolvedCatalogItem {
  entry: DiscoveredSetEntry;
  solution: ArmorSetSolution;
  priorityFits: PossibleExtraSkillOption[];
  supportFits: PossibleExtraSkillOption[];
}

function resolveSolutionFromEntry(
  entry: DiscoveredSetEntry,
  pieces: Record<ArmorSlot, ArmorPiece>
): ArmorSetSolution | null {
  if (entry.placements && entry.placements.length > 0) {
    const baseStats = computeBaseArmorStats(pieces);
    const cap: Record<ContainerName, number> = {
      head: pieces.head.slots,
      chest: pieces.chest.slots,
      arms: pieces.arms.slots,
      waist: pieces.waist.slots,
      legs: pieces.legs.slots,
      weapon: entry.weaponSlots,
    };
    const finalPoints: Record<string, number> = { ...baseStats.basePoints };
    const placements: SlottedDecoration[] = [];
    for (const item of entry.placements) {
      const deco = DECORATION_MAP[item.decorationId];
      if (!deco || cap[item.container] < deco.slotsRequired) continue;
      cap[item.container] -= deco.slotsRequired;
      const mult = item.container === 'chest' ? baseStats.torsoIncMultiplier : 1;
      const eff = deco.primaryPoints * mult;
      finalPoints[deco.primarySkill] = (finalPoints[deco.primarySkill] || 0) + eff;
      if (deco.secondarySkill && deco.secondaryPoints) {
        finalPoints[deco.secondarySkill] =
          (finalPoints[deco.secondarySkill] || 0) + deco.secondaryPoints * mult;
      }
      placements.push({ container: item.container, decoration: deco, effectivePoints: eff });
    }
    const totalSlots =
      pieces.head.slots +
      pieces.chest.slots +
      pieces.arms.slots +
      pieces.waist.slots +
      pieces.legs.slots +
      entry.weaponSlots;
    const compacted = autoCompactManualPlacements(
      pieces,
      entry.weaponSlots,
      placements,
      true
    );
    const usedSlots = compacted.placements.reduce(
      (s, p) => s + p.decoration.slotsRequired,
      0
    );
    const { activated, negative } = evaluateSkillPoints(finalPoints);
    return {
      id: entry.id,
      pieces,
      weaponSlots: entry.weaponSlots,
      torsoIncMultiplier: baseStats.torsoIncMultiplier,
      totalDefense: baseStats.totalDefense,
      resistances: baseStats.resistances,
      basePoints: baseStats.basePoints,
      finalPoints,
      activatedSkills: activated,
      negativeSkills: negative,
      placements: compacted.placements,
      totalSlots,
      usedSlots,
      unusedSlots: totalSlots - usedSlots,
      remainingContainers: compacted.remainingContainers,
      bonusActivatedSkills: [],
      score: 0,
    };
  }

  return optimizeDecorationsForSet(pieces, {
    hunterClass: entry.hunterClass,
    weaponSlots: entry.weaponSlots,
    targets: entry.targets,
    allowPointOvershoot: true,
  });
}

export function DiscoveredSetsView({
  armorCatalog,
  customSets,
  currentUser,
  localOnlyCount,
  syncBusy,
  syncError,
  onSignIn,
  onSignOut,
  onSyncLocalSets,
  onUpdateCloudSetTags,
  onUpdateSetDetails,
  onDeleteCustomSet,
  onOpenWorkbenchNew,
  onOpenInWorkbench,
  onLoadInSolver,
  onSaveBuild,
}: DiscoveredSetsViewProps) {
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [filter, setFilter] = useState<ClassFilter>('all');
  const [sortMode, setSortMode] = useState<SortMode>('default');
  const [query, setQuery] = useState('');
  const [votes, setVotes] = useState<DiscoveredVotesMap>(() => loadDiscoveredVotes());
  const [skillTagsMap, setSkillTagsMap] = useState<DiscoveredSkillTagsMap>(() =>
    loadDiscoveredSkillTags()
  );
  const [editingTagsSetId, setEditingTagsSetId] = useState<string | null>(null);
  const [editingDetailsSetId, setEditingDetailsSetId] = useState<string | null>(null);
  const [editNameDraft, setEditNameDraft] = useState('');
  const [editNotesDraft, setEditNotesDraft] = useState('');

  const pieceById = useMemo(() => {
    const map = new Map<string, ArmorPiece>();
    for (const p of armorCatalog) map.set(p.id, p);
    return map;
  }, [armorCatalog]);

  const allEntries = useMemo(() => [...customSets, ...DISCOVERED_SETS], [customSets]);

  const resolvedCatalog = useMemo(() => {
    return allEntries
      .map((entry) => {
        const pieces: Record<ArmorSlot, ArmorPiece> = {
          head: pieceById.get(entry.pieceIds.head)!,
          chest: pieceById.get(entry.pieceIds.chest)!,
          arms: pieceById.get(entry.pieceIds.arms)!,
          waist: pieceById.get(entry.pieceIds.waist)!,
          legs: pieceById.get(entry.pieceIds.legs)!,
        };
        const valid = Object.values(pieces).every(Boolean);
        const solution = valid ? resolveSolutionFromEntry(entry, pieces) : null;
        if (!solution) return null;

        const extraFits = analyzeRemainingSlots(
          solution.remainingContainers,
          solution.finalPoints,
          solution.torsoIncMultiplier,
          entry.hunterClass
        );
        const priorityFits = extraFits.filter((o) => o.categoryGroup === 'priority');
        const supportFits = extraFits.filter((o) => o.categoryGroup === 'support');

        return { entry, solution, priorityFits, supportFits };
      })
      .filter((item): item is ResolvedCatalogItem => Boolean(item));
  }, [allEntries, pieceById]);

  const getVoteScore = (setId: string) => {
    const rec = votes[setId];
    return rec ? rec.up - rec.down : 0;
  };

  const getEffectiveTags = (entry: DiscoveredSetEntry): DiscoveredOpenSkillTag[] => {
    if (!entry.isLocalOnly && entry.ownerId) {
      return entry.openSkillTags ?? [];
    }
    return skillTagsMap[entry.id] ?? entry.openSkillTags ?? [];
  };

  const handleVote = (setId: string, dir: 1 | -1) => {
    setVotes((prev) => {
      const next = toggleDiscoveredVote(prev, setId, dir);
      saveDiscoveredVotes(next);
      return next;
    });
  };

  const handleToggleSkillTag = (
    entry: DiscoveredSetEntry,
    skillId: string,
    role: OpenSkillRole | null
  ) => {
    const isOwnedCloudSet =
      !entry.isLocalOnly &&
      Boolean(entry.ownerId) &&
      Boolean(currentUser) &&
      entry.ownerId === currentUser?.uid;

    if (isOwnedCloudSet) {
      const base = entry.openSkillTags ?? [];
      const nextTags = base.filter((t) => t.skillId !== skillId);
      if (role) nextTags.push({ skillId, role });
      onUpdateCloudSetTags(entry.id, nextTags);
      return;
    }

    setSkillTagsMap((prev) => {
      const next = setSkillTagForSet(prev, entry.id, skillId, role, entry.openSkillTags ?? []);
      saveDiscoveredSkillTags(next);
      return next;
    });
  };

  const filteredSets = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = resolvedCatalog.filter(({ entry, solution }) => {
      if (categoryFilter === 'community' && !entry.isCommunityCustom) return false;
      if (
        categoryFilter !== 'all' &&
        categoryFilter !== 'community' &&
        entry.category !== categoryFilter
      ) {
        return false;
      }
      if (filter === 'blademaster' && entry.hunterClass !== 'blademaster') return false;
      if (filter === 'gunner' && entry.hunterClass !== 'gunner') return false;
      if (filter === 'zero-weapon' && entry.weaponSlots !== 0) return false;
      if (!q) return true;

      const pieceNames = Object.values(solution.pieces)
        .map((p) => p.name.toLowerCase())
        .join(' ');
      const skillNames = solution.activatedSkills
        .map((s) => `${s.skillName} ${s.activeLabel || ''}`.toLowerCase())
        .join(' ');
      const tagLabels = getEffectiveTags(entry)
        .map((t) => `${SKILL_MAP[t.skillId]?.name || t.skillId} ${t.role}`.toLowerCase())
        .join(' ');

      return (
        entry.name.toLowerCase().includes(q) ||
        entry.archetype.toLowerCase().includes(q) ||
        entry.weaponFocus.toLowerCase().includes(q) ||
        entry.notes.toLowerCase().includes(q) ||
        entry.tags.some((t) => t.toLowerCase().includes(q)) ||
        pieceNames.includes(q) ||
        skillNames.includes(q) ||
        tagLabels.includes(q)
      );
    });

    if (sortMode === 'top') {
      return [...filtered].sort((a, b) => {
        const diff = getVoteScore(b.entry.id) - getVoteScore(a.entry.id);
        if (diff !== 0) return diff;
        return (b.entry.createdAt ?? 0) - (a.entry.createdAt ?? 0);
      });
    }
    if (sortMode === 'newest') {
      return [...filtered].sort(
        (a, b) => (b.entry.createdAt ?? 0) - (a.entry.createdAt ?? 0)
      );
    }
    return filtered;
  }, [resolvedCatalog, categoryFilter, filter, query, sortMode, votes, skillTagsMap]);

  const slotEfficientCount = resolvedCatalog.filter(
    (item) => item.entry.category === 'slot-efficient'
  ).length;
  const popularCount = resolvedCatalog.filter(
    (item) => item.entry.category === 'popular'
  ).length;
  const communityCount = resolvedCatalog.filter(
    (item) => item.entry.isCommunityCustom
  ).length;

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Header & Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b border-slate-800 pb-6">
        <div className="space-y-2 max-w-2xl">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-50 tracking-tight">
              Discovered MHFU Set Catalog
            </h1>
            <button
              type="button"
              onClick={onOpenWorkbenchNew}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Own via Workbench
            </button>
            {currentUser ? (
              <button
                type="button"
                onClick={onSignOut}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-slate-900 border border-slate-700 hover:border-slate-500 text-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                title={currentUser.email || 'Signed in'}
              >
                <Cloud className="w-3.5 h-3.5 text-emerald-400" />
                <span>{currentUser.displayName?.split(/\s+/)[0] || 'Signed In'}</span>
                <LogOut className="w-3 h-3 text-slate-400 ml-0.5" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onSignIn}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium bg-slate-900 border border-slate-700 hover:border-amber-500/60 text-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5 text-amber-400" />
                Sign in to Sync Sets
              </button>
            )}
          </div>
          <p className="text-sm text-slate-400">
            Community-tested mixed sets verified against the equipment and decoration tables.
            Sign in with Google to publish and sync added sets across the AI Studio preview and
            shared app view.
          </p>
          {localOnlyCount > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/35 text-xs text-amber-200">
              <span>
                {localOnlyCount} {localOnlyCount === 1 ? 'set is' : 'sets are'} currently saved
                only in this browser.
              </span>
              <button
                type="button"
                disabled={syncBusy}
                onClick={onSyncLocalSets}
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-semibold cursor-pointer whitespace-nowrap"
              >
                <CloudUpload className="w-3.5 h-3.5" />
                {syncBusy ? 'Syncing...' : currentUser ? 'Sync to Cloud' : 'Sign in & Sync'}
              </button>
            </div>
          )}
          {syncError && (
            <p className="text-xs text-rose-400">{syncError}</p>
          )}
        </div>

        <div className="flex flex-col items-stretch sm:items-end gap-2.5">
          <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-lg overflow-x-auto">
            {(
              [
                { id: 'all', label: `All (${resolvedCatalog.length})` },
                { id: 'slot-efficient', label: `Slot Efficient (${slotEfficientCount})` },
                { id: 'popular', label: `Popular (${popularCount})` },
                { id: 'community', label: `Added (${communityCount})` },
              ] as { id: CategoryFilter; label: string }[]
            ).map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setCategoryFilter(cat.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums min-h-[32px] ${
                  categoryFilter === cat.id
                    ? 'bg-emerald-500 text-slate-950 font-semibold'
                    : 'text-slate-400 hover:text-slate-100'
                }`}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 flex-wrap sm:justify-end">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search armor, skill, Open Prio, Open Support..."
                className="w-full sm:w-64 pl-9 pr-3 py-2 text-xs bg-slate-900 border border-slate-800 rounded-lg text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-500 min-h-[38px]"
              />
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-lg overflow-x-auto">
              {(
                [
                  { id: 'default', label: 'Default' },
                  { id: 'top', label: 'Top Voted' },
                  { id: 'newest', label: 'Newest' },
                ] as { id: SortMode; label: string }[]
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSortMode(s.id)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[30px] ${
                    sortMode === s.id
                      ? 'bg-slate-800 text-amber-300 font-semibold'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-lg overflow-x-auto">
              {(
                [
                  { id: 'all', label: 'All Classes' },
                  { id: 'blademaster', label: 'Blademaster' },
                  { id: 'gunner', label: 'Gunner' },
                  { id: 'zero-weapon', label: '0-Slot Weapon' },
                ] as { id: ClassFilter; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums min-h-[30px] ${
                    filter === tab.id
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Empty State */}
      {filteredSets.length === 0 ? (
        <div className="bg-slate-900 border border-slate-800 rounded-xl p-10 text-center space-y-3">
          <p className="text-sm font-medium text-slate-200">
            No discovered sets match your filters{query ? ` ("${query}")` : ''}.
          </p>
          <p className="text-xs text-slate-400">
            {categoryFilter === 'community'
              ? 'Build a set in the Workbench and click Publish to Discovered to add your own entry.'
              : 'Try clearing your search or switching back to all categories and hunter classes.'}
          </p>
          <div className="flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setCategoryFilter('all');
                setFilter('all');
              }}
              className="px-4 py-2 text-xs font-semibold bg-amber-500 text-slate-950 rounded-lg hover:bg-amber-400 transition-colors cursor-pointer whitespace-nowrap"
            >
              Reset Filters
            </button>
            {categoryFilter === 'community' && (
              <button
                type="button"
                onClick={onOpenWorkbenchNew}
                className="px-4 py-2 text-xs font-semibold bg-slate-800 text-slate-100 rounded-lg hover:bg-slate-700 transition-colors cursor-pointer whitespace-nowrap"
              >
                Open Workbench
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
          {filteredSets.map(({ entry, solution, priorityFits, supportFits }) => {
            const voteRec = votes[entry.id] || { up: 0, down: 0, userVote: 0 as const };
            const netScore = voteRec.up - voteRec.down;
            const effectiveTags = getEffectiveTags(entry);
            const tagBySkillId = new Map(effectiveTags.map((t) => [t.skillId, t.role]));
            const isEditingTags = editingTagsSetId === entry.id;

            const decoCountsByContainer = CONTAINERS.map((c) => {
              const items = solution.placements.filter((p) => p.container === c.key);
              return { container: c.label, items };
            }).filter((g) => g.items.length > 0);

            const extraTaggedOnly = effectiveTags.filter(
              (t) => !solution.activatedSkills.some((sk) => sk.skillId === t.skillId)
            );

            return (
              <article
                key={entry.id}
                className="bg-slate-900 border border-slate-800 rounded-xl p-5 flex flex-col justify-between gap-5"
              >
                <div className="space-y-4">
                  {/* Card Header & Upvote/Downvote Column */}
                  <div className="flex items-start gap-3 border-b border-slate-800/80 pb-4">
                    {/* Upvote / Downvote Scoring Control */}
                    <div className="flex flex-col items-center justify-center bg-slate-950 border border-slate-800 rounded-lg px-1 py-1 shrink-0 min-w-[40px]">
                      <button
                        type="button"
                        onClick={() => handleVote(entry.id, 1)}
                        title="Upvote set"
                        aria-label="Upvote set"
                        className={`p-0.5 rounded transition-colors cursor-pointer ${
                          voteRec.userVote === 1
                            ? 'text-emerald-400 bg-emerald-500/15'
                            : 'text-slate-500 hover:text-emerald-300'
                        }`}
                      >
                        <ArrowBigUp className="w-4 h-4" />
                      </button>
                      <span
                        className={`text-xs font-mono font-semibold tabular-nums leading-tight py-0.5 ${
                          netScore > 0
                            ? 'text-emerald-400'
                            : netScore < 0
                            ? 'text-rose-400'
                            : 'text-slate-400'
                        }`}
                      >
                        {netScore > 0 ? `+${netScore}` : netScore}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleVote(entry.id, -1)}
                        title="Downvote set"
                        aria-label="Downvote set"
                        className={`p-0.5 rounded transition-colors cursor-pointer ${
                          voteRec.userVote === -1
                            ? 'text-rose-400 bg-rose-500/15'
                            : 'text-slate-500 hover:text-rose-300'
                        }`}
                      >
                        <ArrowBigDown className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="flex-1 min-w-0 flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                      <div className="space-y-1 min-w-0">
                        <div className="text-xs text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          {entry.isCommunityCustom && (
                            <>
                              <span
                                className={
                                  entry.isLocalOnly
                                    ? 'text-amber-300 font-semibold'
                                    : 'text-emerald-300 font-semibold'
                                }
                              >
                                {entry.isLocalOnly ? 'Local Only' : 'Synced'}
                              </span>
                              {entry.authorLabel && !entry.isLocalOnly && (
                                <span className="text-slate-400">by {entry.authorLabel}</span>
                              )}
                              <span aria-hidden="true">·</span>
                            </>
                          )}
                          <span
                            className={
                              entry.category === 'slot-efficient'
                                ? 'text-emerald-400 font-medium'
                                : 'text-sky-400 font-medium'
                            }
                          >
                            {entry.category === 'slot-efficient' ? 'Slot Efficient' : 'Popular'}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-400 font-medium capitalize">
                            {entry.hunterClass}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{entry.archetype}</span>
                          {entry.weaponFocus && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{entry.weaponFocus}</span>
                            </>
                          )}
                        </div>
                        {editingDetailsSetId === entry.id ? (
                          <div className="space-y-2 pt-1 max-w-xl">
                            <input
                              type="text"
                              value={editNameDraft}
                              maxLength={120}
                              onChange={(e) => setEditNameDraft(e.target.value)}
                              placeholder="Set name"
                              className="w-full px-2.5 py-1.5 text-sm font-semibold bg-slate-950 border border-amber-500/60 rounded-lg text-slate-50 focus:outline-none"
                            />
                            <textarea
                              value={editNotesDraft}
                              maxLength={600}
                              rows={2}
                              onChange={(e) => setEditNotesDraft(e.target.value)}
                              placeholder="Notes (optional)"
                              className="w-full px-2.5 py-1.5 text-xs bg-slate-950 border border-slate-700 rounded-lg text-slate-200 focus:outline-none focus:border-amber-500"
                            />
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                disabled={syncBusy || !editNameDraft.trim()}
                                onClick={() => {
                                  onUpdateSetDetails(entry.id, {
                                    name: editNameDraft.trim(),
                                    notes: editNotesDraft,
                                  });
                                  setEditingDetailsSetId(null);
                                }}
                                className="px-2.5 py-1 text-xs font-semibold bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 rounded cursor-pointer"
                              >
                                Save
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingDetailsSetId(null)}
                                className="px-2.5 py-1 text-xs font-medium text-slate-300 bg-slate-800 hover:bg-slate-700 rounded cursor-pointer"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : (
                          <h2 className="font-display text-sm sm:text-[15px] font-semibold leading-snug text-slate-50 break-words">
                            {entry.name}
                          </h2>
                        )}
                      </div>

                      <div className="text-xs font-mono tabular-nums text-slate-300 shrink-0 sm:text-right">
                        <div>
                          {entry.weaponSlots === 0
                            ? '0 Weapon Slots'
                            : `${entry.weaponSlots}-Slot Weapon`}
                          {' · '}
                          {countFivePointDecos(solution)}x +5 decos
                        </div>
                        <div className="text-slate-400">
                          Def {solution.totalDefense} · {solution.usedSlots}/{solution.totalSlots}{' '}
                          used
                          {solution.unusedSlots > 0 ? ` · ${solution.unusedSlots} open` : ''}
                        </div>
                      </div>
                    </div>
                  </div>

                  {entry.notes && (
                    <p className="text-xs text-slate-300 leading-relaxed">{entry.notes}</p>
                  )}

                  {/* 5 Armor Pieces + Activated Skills Grid */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-1">
                    {/* Equipment Table */}
                    <div>
                      <h3 className="text-xs font-semibold text-slate-300 pb-2 border-b border-slate-800">
                        Armor Pieces
                      </h3>
                      <div className="divide-y divide-slate-800/70">
                        {SLOT_LABELS.map(({ key, label }) => {
                          const piece = solution.pieces[key];
                          return (
                            <div
                              key={key}
                              className="py-1.5 flex items-center justify-between gap-3 text-xs"
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="text-slate-500 w-11 shrink-0">{label}</span>
                                <span className="text-slate-100 font-medium truncate">
                                  {piece.name}
                                </span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="text-[11px] font-mono tabular-nums text-slate-400">
                                  R{piece.rarity}
                                </span>
                                <SlotPips total={piece.slots} />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Activated Skills, Open Prio/Support Tags, Negative Skills & Jewel Loadout */}
                    <div className="space-y-4">
                      <div>
                        <div className="flex items-center justify-between pb-2 border-b border-slate-800 gap-2">
                          <h3 className="text-xs font-semibold text-slate-300">
                            Activated Skills
                          </h3>
                          <button
                            type="button"
                            onClick={() =>
                              setEditingTagsSetId(isEditingTags ? null : entry.id)
                            }
                            className={`inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded border cursor-pointer transition-colors ${
                              isEditingTags
                                ? 'border-amber-500/60 bg-amber-500/15 text-amber-200'
                                : 'border-slate-800 bg-slate-950 text-slate-400 hover:text-slate-200'
                            }`}
                          >
                            <Tag className="w-3 h-3" />
                            {isEditingTags ? 'Done' : 'Tag Open Prio / Support'}
                          </button>
                        </div>

                        <div className="divide-y divide-slate-800/70">
                          {solution.activatedSkills.map((sk) => {
                            const role = tagBySkillId.get(sk.skillId);
                            return (
                              <div
                                key={sk.skillId}
                                className="py-1.5 flex items-center justify-between gap-2 text-xs flex-wrap"
                              >
                                <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                                  <span className="text-emerald-400 font-medium">
                                    {sk.activeLabel || sk.skillName}
                                  </span>
                                  {role === 'open-prio' && (
                                    <span className="text-[10px] font-semibold px-1.5 py-0.2 rounded bg-amber-500/20 border border-amber-500/50 text-amber-200 whitespace-nowrap">
                                      Open Prio
                                    </span>
                                  )}
                                  {role === 'open-support' && (
                                    <span className="text-[10px] font-semibold px-1.5 py-0.2 rounded bg-sky-500/20 border border-sky-500/50 text-sky-200 whitespace-nowrap">
                                      Open Support
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  {isEditingTags ? (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleToggleSkillTag(
                                            entry,
                                            sk.skillId,
                                            role === 'open-prio' ? null : 'open-prio'
                                          )
                                        }
                                        className={`text-[10px] px-1.5 py-0.5 rounded border cursor-pointer ${
                                          role === 'open-prio'
                                            ? 'bg-amber-500 text-slate-950 border-amber-400 font-semibold'
                                            : 'bg-slate-950 text-amber-300 border-amber-500/40 hover:bg-amber-500/15'
                                        }`}
                                      >
                                        Open Prio
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() =>
                                          handleToggleSkillTag(
                                            entry,
                                            sk.skillId,
                                            role === 'open-support' ? null : 'open-support'
                                          )
                                        }
                                        className={`text-[10px] px-1.5 py-0.5 rounded border cursor-pointer ${
                                          role === 'open-support'
                                            ? 'bg-sky-500 text-slate-950 border-sky-400 font-semibold'
                                            : 'bg-slate-950 text-sky-300 border-sky-500/40 hover:bg-sky-500/15'
                                        }`}
                                      >
                                        Open Support
                                      </button>
                                    </>
                                  ) : (
                                    <span className="font-mono tabular-nums text-slate-400">
                                      {sk.skillName} +{sk.points}
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                          {extraTaggedOnly.map((t) => (
                            <div
                              key={`extra-${t.skillId}`}
                              className="py-1.5 flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="flex items-center gap-1.5">
                                <span className="text-slate-200 font-medium">
                                  {SKILL_MAP[t.skillId]?.name || t.skillId}
                                </span>
                                <span
                                  className={`text-[10px] font-semibold px-1.5 py-0.2 rounded border whitespace-nowrap ${
                                    t.role === 'open-prio'
                                      ? 'bg-amber-500/20 border-amber-500/50 text-amber-200'
                                      : 'bg-sky-500/20 border-sky-500/50 text-sky-200'
                                  }`}
                                >
                                  {t.role === 'open-prio' ? 'Open Prio' : 'Open Support'}
                                </span>
                              </div>
                              {isEditingTags && (
                                <button
                                  type="button"
                                  onClick={() => handleToggleSkillTag(entry, t.skillId, null)}
                                  className="text-[10px] text-slate-400 hover:text-rose-400 cursor-pointer"
                                >
                                  Remove
                                </button>
                              )}
                            </div>
                          ))}
                          {solution.negativeSkills.map((neg) => (
                            <div
                              key={neg.skillId}
                              className="py-1.5 flex items-center justify-between gap-2 text-xs"
                            >
                              <span className="text-rose-400 font-medium">
                                {neg.activeLabel || neg.skillName}
                              </span>
                              <span className="font-mono tabular-nums text-rose-400">
                                {neg.skillName} {neg.points}
                              </span>
                            </div>
                          ))}
                        </div>

                        {(() => {
                          const activeIds = new Set([
                            ...solution.activatedSkills.map((a) => a.skillId),
                            ...solution.negativeSkills.map((n) => n.skillId),
                          ]);
                          const partial = Object.entries(solution.finalPoints)
                            .filter(
                              ([id, pts]) => !activeIds.has(id) && pts !== 0 && pts > -10 && pts < 10
                            )
                            .sort((a, b) => {
                              if (a[1] > 0 && b[1] <= 0) return -1;
                              if (a[1] <= 0 && b[1] > 0) return 1;
                              return Math.abs(b[1]) - Math.abs(a[1]);
                            });
                          if (partial.length === 0) return null;
                          return (
                            <div className="pt-2 mt-1 border-t border-slate-800/70 flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] tabular-nums">
                              <span className="text-slate-500">Unbuilt:</span>
                              {partial.slice(0, 6).map(([id, pts]) => (
                                <span
                                  key={id}
                                  className={pts > 0 ? 'text-slate-300' : 'text-slate-500'}
                                >
                                  {SKILL_MAP[id]?.name || id}{' '}
                                  <span className="font-mono">{pts > 0 ? `+${pts}` : pts}</span>
                                </span>
                              ))}
                            </div>
                          );
                        })()}
                      </div>

                      <div>
                        <h3 className="text-xs font-semibold text-slate-300 pb-1.5 border-b border-slate-800">
                          Decoration Plan
                        </h3>
                        <div className="pt-2 space-y-1 text-xs text-slate-300">
                          {decoCountsByContainer.length === 0 ? (
                            <div className="text-slate-500">
                              All base target skills active without jewels.
                            </div>
                          ) : (
                            decoCountsByContainer.map((group) => (
                              <div key={group.container} className="flex items-start gap-2">
                                <span className="text-slate-500 w-14 shrink-0 pt-0.5">
                                  {group.container}
                                </span>
                                <div className="flex flex-wrap gap-1.5">
                                  {group.items.map((it, idx) => {
                                    const style = getDecorationColorStyle(
                                      it.decoration,
                                      SKILL_MAP[it.decoration.primarySkill]?.category
                                    );
                                    return (
                                      <span
                                        key={`${it.decoration.id}-${idx}`}
                                        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[11px] leading-tight ${style.badgeClass}`}
                                        title={`${SKILL_MAP[it.decoration.primarySkill]?.name || it.decoration.primarySkill} +${it.effectivePoints} (${style.slotLabel})`}
                                      >
                                        <span
                                          className={`w-1.5 h-1.5 rounded-full shrink-0 ${style.dotClass}`}
                                        />
                                        <span>{it.decoration.name}</span>
                                        <span className="font-mono text-[10px] opacity-80">
                                          {style.slotLabel}
                                        </span>
                                      </span>
                                    );
                                  })}
                                </div>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Open Slots Advisory */}
                  {solution.unusedSlots > 0 && (
                    <div className="pt-3 border-t border-slate-800 space-y-1.5 text-xs">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-300">
                        <span className="font-semibold text-slate-200">
                          Open Slots ({solution.unusedSlots}):
                        </span>
                        <span className="text-slate-400">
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
                  )}
                </div>

                {/* Actions Footer */}
                <div className="pt-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <span>{entry.tags.join(' · ')}</span>
                    {entry.isCommunityCustom &&
                      (entry.isLocalOnly ||
                        (Boolean(currentUser) && entry.ownerId === currentUser?.uid)) && (
                        <>
                          <button
                            type="button"
                            disabled={syncBusy}
                            onClick={() => {
                              setEditingDetailsSetId(entry.id);
                              setEditNameDraft(entry.name);
                              setEditNotesDraft(entry.notes);
                            }}
                            title="Edit set name and notes"
                            className="inline-flex items-center gap-1 text-slate-400 hover:text-amber-300 disabled:opacity-50 cursor-pointer ml-1"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                            <span>Edit</span>
                          </button>
                          <button
                            type="button"
                            disabled={syncBusy}
                            onClick={() => onDeleteCustomSet(entry.id)}
                            title="Remove added set"
                            className="inline-flex items-center gap-1 text-slate-500 hover:text-rose-400 disabled:opacity-50 cursor-pointer ml-1"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>Remove</span>
                          </button>
                        </>
                      )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onLoadInSolver(entry)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[36px]"
                    >
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                      Search Alternatives
                    </button>
                    <button
                      type="button"
                      onClick={() => onSaveBuild(solution, entry.name)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-200 bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[36px]"
                    >
                      <BookmarkPlus className="w-3.5 h-3.5" />
                      Save Build
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenInWorkbench(solution)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-950 bg-amber-500 hover:bg-amber-400 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[36px]"
                    >
                      <Wrench className="w-3.5 h-3.5" />
                      Open in Workbench
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
