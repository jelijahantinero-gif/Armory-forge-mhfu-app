import { DiscoveredOpenSkillTag, DiscoveredSetEntry, OpenSkillRole } from '../data/discoveredSets';

const VOTES_KEY = 'mhfu_forge_discovered_votes_v1';
const CUSTOM_SETS_KEY = 'mhfu_forge_custom_discovered_sets_v1';
const SKILL_TAGS_KEY = 'mhfu_forge_discovered_skill_tags_v1';

export interface DiscoveredVoteRecord {
  up: number;
  down: number;
  userVote: -1 | 0 | 1;
}

export type DiscoveredVotesMap = Record<string, DiscoveredVoteRecord>;
export type DiscoveredSkillTagsMap = Record<string, DiscoveredOpenSkillTag[]>;

function safeReadJson<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors in private mode
  }
}

export function loadDiscoveredVotes(): DiscoveredVotesMap {
  return safeReadJson<DiscoveredVotesMap>(VOTES_KEY, {});
}

export function saveDiscoveredVotes(votes: DiscoveredVotesMap): void {
  safeWriteJson(VOTES_KEY, votes);
}

export function toggleDiscoveredVote(
  current: DiscoveredVotesMap,
  setId: string,
  direction: 1 | -1
): DiscoveredVotesMap {
  const prev = current[setId] || { up: 0, down: 0, userVote: 0 as const };
  let up = prev.up;
  let down = prev.down;
  let userVote: -1 | 0 | 1 = prev.userVote;

  if (prev.userVote === direction) {
    // Toggle off
    if (direction === 1) up = Math.max(0, up - 1);
    else down = Math.max(0, down - 1);
    userVote = 0;
  } else {
    // Undo previous vote if switching
    if (prev.userVote === 1) up = Math.max(0, up - 1);
    if (prev.userVote === -1) down = Math.max(0, down - 1);
    if (direction === 1) up += 1;
    else down += 1;
    userVote = direction;
  }

  return {
    ...current,
    [setId]: { up, down, userVote },
  };
}

export function loadCustomDiscoveredSets(): DiscoveredSetEntry[] {
  const raw = safeReadJson<DiscoveredSetEntry[]>(CUSTOM_SETS_KEY, []);
  return Array.isArray(raw) ? raw : [];
}

export function saveCustomDiscoveredSets(entries: DiscoveredSetEntry[]): void {
  safeWriteJson(CUSTOM_SETS_KEY, entries);
}

export function loadDiscoveredSkillTags(): DiscoveredSkillTagsMap {
  return safeReadJson<DiscoveredSkillTagsMap>(SKILL_TAGS_KEY, {});
}

export function saveDiscoveredSkillTags(tags: DiscoveredSkillTagsMap): void {
  safeWriteJson(SKILL_TAGS_KEY, tags);
}

export function setSkillTagForSet(
  map: DiscoveredSkillTagsMap,
  setId: string,
  skillId: string,
  role: OpenSkillRole | null,
  baseTags: DiscoveredOpenSkillTag[] = []
): DiscoveredSkillTagsMap {
  const existing = [...(map[setId] ?? baseTags)].filter((t) => t.skillId !== skillId);
  if (role) {
    existing.push({ skillId, role });
  }
  return {
    ...map,
    [setId]: existing,
  };
}
