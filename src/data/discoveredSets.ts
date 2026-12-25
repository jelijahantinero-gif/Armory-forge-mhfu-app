import { ArmorSlot, BuildCategory, ContainerName } from '../types/mhfu';

export type OpenSkillRole = 'open-prio' | 'open-support';

export interface DiscoveredOpenSkillTag {
  skillId: string;
  role: OpenSkillRole;
}

export interface DiscoveredSetEntry {
  id: string;
  name: string;
  category: BuildCategory;
  archetype: string;
  hunterClass: 'blademaster' | 'gunner';
  weaponFocus: string;
  weaponSlots: 0 | 1 | 2 | 3;
  pieceIds: Record<ArmorSlot, string>;
  targets: { skillId: string; points: number }[];
  notes: string;
  tags: string[];
  isCommunityCustom?: boolean;
  createdAt?: number;
  openSkillTags?: DiscoveredOpenSkillTag[];
  placements?: { container: ContainerName; decorationId: string }[];
  ownerId?: string;
  authorLabel?: string;
  isLocalOnly?: boolean;
}

export const DISCOVERED_SETS: DiscoveredSetEntry[] = [
  {
    id: 'basarios-4-rathian-vambraces-w2',
    name: 'Basarios X + Rathian Heart Vambraces Z (0x +5 Decos)',
    category: 'slot-efficient',
    archetype: 'Protection Bridge · Zero +5 Decos',
    hunterClass: 'blademaster',
    weaponFocus: 'Gunlance · Wide-Area Support (2-Slot Weapon)',
    weaponSlots: 2,
    pieceIds: {
      head: 'head-basarios-helm-x',
      chest: 'chest-basarios-mail-x',
      arms: 'arms-rathianhrtvambracesz',
      waist: 'waist-basarios-tasset-x',
      legs: 'legs-basarios-greaves-x',
    },
    targets: [
      { skillId: 'wide_area', points: 20 },
      { skillId: 'gunnery', points: 10 },
      { skillId: 'protection', points: 10 },
      { skillId: 'defense', points: 10 },
    ],
    notes:
      'Swapping Basarios Vambraces X for Rathian Heart Vambraces Z (+5 Wide-Area, +2 Protection) hits all 4 skills using 5x Beloved Jewel (+3, 2s) + 1x Howitzer Jewel — skipping hard-to-craft Tenderness (+5) jewels completely with a 2-slot weapon and zero negative skills.',
    tags: ['Slot Efficient', '0x +5 Decos', '2-Slot Weapon'],
  },
  {
    id: 'melahoa-z-narga-x-gunner',
    name: 'Melahoa Z + Narga X (Evade Gunner)',
    category: 'slot-efficient',
    archetype: 'Melahoa + Narga Evasion',
    hunterClass: 'gunner',
    weaponFocus: 'Heavy Bowgun · Light Bowgun (3-Slot Weapon)',
    weaponSlots: 3,
    pieceIds: {
      head: 'head-melahoa-bloom-z',
      chest: 'chest-narga-vest-x',
      arms: 'arms-narga-guards-x',
      waist: 'waist-melahoa-trunk-z',
      legs: 'legs-melahoa-taproot-z',
    },
    targets: [
      { skillId: 'evade', points: 15 },
      { skillId: 'evade_dist', points: 10 },
      { skillId: 'speed_setup', points: 10 },
    ],
    notes:
      'Evade Gunner mix combining Melahoa Z (Head/Waist/Legs) with Narga X (Chest/Arms) for Evade +2, Evade Distance Up, and Trap Expert. With a 3-slot weapon, 9/14 slots are used leaving 5 open slots (Waist 2s + Weapon 3s) for any full +2 support skill.',
    tags: ['Slot Efficient', 'Melahoa Z + Narga X', '5 Open Slots', '3-Slot Weapon'],
  },
];
