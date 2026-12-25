import {
  Timestamp,
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { DiscoveredOpenSkillTag, DiscoveredSetEntry } from '../data/discoveredSets';
import { OperationType, User, db, handleFirestoreError } from '../lib/firebase';
import { ContainerName } from '../types/mhfu';

const COLLECTION = 'discoveredSets';
const VALID_ID_RE = /^[a-zA-Z0-9_-]+$/;
const VALID_CONTAINERS = new Set<ContainerName>([
  'head',
  'chest',
  'arms',
  'waist',
  'legs',
  'weapon',
]);

function clampStr(value: string | undefined, max: number, fallback = ''): string {
  const s = (value ?? fallback).trim();
  return s.length > max ? s.slice(0, max) : s;
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  if (cleaned && VALID_ID_RE.test(cleaned)) return cleaned;
  return `custom-${Date.now()}`;
}

function deriveAuthorLabel(user: User): string {
  const display = user.displayName?.trim();
  if (display) {
    // Use first name only to avoid exposing full names unnecessarily
    const first = display.split(/\s+/)[0];
    return clampStr(first, 60, 'Hunter') || 'Hunter';
  }
  return 'Hunter';
}

function clampOpenSkillTags(
  tags: DiscoveredOpenSkillTag[] | undefined
): DiscoveredOpenSkillTag[] {
  return (tags ?? [])
    .filter(
      (t) =>
        t &&
        typeof t.skillId === 'string' &&
        t.skillId.length > 0 &&
        (t.role === 'open-prio' || t.role === 'open-support')
    )
    .slice(0, 24)
    .map((t) => ({
      skillId: clampStr(t.skillId, 64),
      role: t.role,
    }));
}

export function sanitizeDiscoveredSetForCloud(entry: DiscoveredSetEntry, user: User) {
  const id = sanitizeId(entry.id || `custom-${Date.now()}`);
  const weaponSlots = Math.max(0, Math.min(3, Math.round(Number(entry.weaponSlots) || 0)));

  const targets = (entry.targets ?? [])
    .filter((t) => t && typeof t.skillId === 'string' && Number.isFinite(t.points))
    .slice(0, 12)
    .map((t) => ({
      skillId: clampStr(t.skillId, 64),
      points: Number(t.points),
    }));

  const tags = (entry.tags ?? [])
    .filter((t) => typeof t === 'string' && t.trim().length > 0)
    .slice(0, 12)
    .map((t) => clampStr(t, 60));

  const placements = (entry.placements ?? [])
    .filter(
      (p) =>
        p &&
        VALID_CONTAINERS.has(p.container) &&
        typeof p.decorationId === 'string' &&
        p.decorationId.trim().length > 0
    )
    .slice(0, 24)
    .map((p) => ({
      container: p.container,
      decorationId: clampStr(p.decorationId, 96),
    }));

  return {
    id,
    name: clampStr(entry.name, 120, 'Custom Mixed Set') || 'Custom Mixed Set',
    category: entry.category === 'popular' ? 'popular' : 'slot-efficient',
    archetype: clampStr(entry.archetype, 100, 'Custom Mixed Set') || 'Custom Mixed Set',
    hunterClass: entry.hunterClass === 'gunner' ? 'gunner' : 'blademaster',
    weaponFocus: clampStr(entry.weaponFocus, 120, ''),
    weaponSlots,
    pieceIds: {
      head: clampStr(entry.pieceIds.head, 128),
      chest: clampStr(entry.pieceIds.chest, 128),
      arms: clampStr(entry.pieceIds.arms, 128),
      waist: clampStr(entry.pieceIds.waist, 128),
      legs: clampStr(entry.pieceIds.legs, 128),
    },
    targets,
    notes: clampStr(entry.notes, 600, ''),
    tags,
    isCommunityCustom: true,
    openSkillTags: clampOpenSkillTags(entry.openSkillTags),
    placements,
    ownerId: sanitizeId(user.uid),
    authorLabel: deriveAuthorLabel(user),
    visibility: 'public' as const,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
}

function docToDiscoveredSet(id: string, data: Record<string, unknown>): DiscoveredSetEntry {
  const createdRaw = data.createdAt;
  const createdAt =
    createdRaw instanceof Timestamp
      ? createdRaw.toMillis()
      : typeof createdRaw === 'number'
      ? createdRaw
      : Date.now();

  const pieceIds = (data.pieceIds ?? {}) as Record<string, string>;
  return {
    id,
    name: String(data.name ?? 'Custom Mixed Set'),
    category: data.category === 'popular' ? 'popular' : 'slot-efficient',
    archetype: String(data.archetype ?? 'Custom Mixed Set'),
    hunterClass: data.hunterClass === 'gunner' ? 'gunner' : 'blademaster',
    weaponFocus: String(data.weaponFocus ?? ''),
    weaponSlots: Math.max(0, Math.min(3, Number(data.weaponSlots) || 0)) as 0 | 1 | 2 | 3,
    pieceIds: {
      head: String(pieceIds.head ?? ''),
      chest: String(pieceIds.chest ?? ''),
      arms: String(pieceIds.arms ?? ''),
      waist: String(pieceIds.waist ?? ''),
      legs: String(pieceIds.legs ?? ''),
    },
    targets: Array.isArray(data.targets)
      ? (data.targets as { skillId: string; points: number }[])
      : [],
    notes: String(data.notes ?? ''),
    tags: Array.isArray(data.tags) ? (data.tags as string[]) : ['Community'],
    isCommunityCustom: true,
    createdAt,
    openSkillTags: Array.isArray(data.openSkillTags)
      ? (data.openSkillTags as DiscoveredOpenSkillTag[])
      : [],
    placements: Array.isArray(data.placements)
      ? (data.placements as { container: ContainerName; decorationId: string }[])
      : [],
    ownerId: typeof data.ownerId === 'string' ? data.ownerId : undefined,
    authorLabel: typeof data.authorLabel === 'string' ? data.authorLabel : undefined,
    isLocalOnly: false,
  };
}

export function subscribePublicDiscoveredSets(
  onData: (sets: DiscoveredSetEntry[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const q = query(
    collection(db, COLLECTION),
    where('visibility', '==', 'public'),
    limit(100)
  );
  return onSnapshot(
    q,
    (snapshot) => {
      const entries = snapshot.docs
        .map((d) => docToDiscoveredSet(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
      onData(entries);
    },
    (error) => {
      if (onError) onError(error);
      try {
        handleFirestoreError(error, OperationType.LIST, COLLECTION);
      } catch {
        // Already logged structured error inside handleFirestoreError
      }
    }
  );
}

export async function publishDiscoveredSetToCloud(
  entry: DiscoveredSetEntry,
  user: User
): Promise<string> {
  const payload = sanitizeDiscoveredSetForCloud(entry, user);
  const path = `${COLLECTION}/${payload.id}`;
  try {
    await setDoc(doc(db, COLLECTION, payload.id), payload);
    return payload.id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateDiscoveredSetTagsInCloud(
  setId: string,
  tags: DiscoveredOpenSkillTag[]
): Promise<void> {
  const path = `${COLLECTION}/${setId}`;
  try {
    await updateDoc(doc(db, COLLECTION, setId), {
      openSkillTags: clampOpenSkillTags(tags),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateDiscoveredSetDetailsInCloud(
  setId: string,
  details: { name: string; notes: string }
): Promise<void> {
  const path = `${COLLECTION}/${setId}`;
  const cleanName = clampStr(details.name, 120, 'Custom Mixed Set') || 'Custom Mixed Set';
  const cleanNotes = clampStr(details.notes, 600, '');
  try {
    await updateDoc(doc(db, COLLECTION, setId), {
      name: cleanName,
      notes: cleanNotes,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteDiscoveredSetFromCloud(setId: string): Promise<void> {
  const path = `${COLLECTION}/${setId}`;
  try {
    await deleteDoc(doc(db, COLLECTION, setId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}
