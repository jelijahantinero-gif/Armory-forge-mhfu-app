import { SKILLS } from '../data/skills';
import { ArmorPiece, ArmorRank, ArmorSlot, HunterClass, SavedBuild } from '../types/mhfu';

const CUSTOM_ARMOR_KEY = 'mhfu_forge_custom_armor_v1';
const SAVED_BUILDS_KEY = 'mhfu_forge_saved_builds_v1';

const SKILL_NAME_LOOKUP: Record<string, string> = {};
for (const sk of SKILLS) {
  SKILL_NAME_LOOKUP[sk.id.toLowerCase()] = sk.id;
  SKILL_NAME_LOOKUP[sk.name.toLowerCase()] = sk.id;
}

// Complete MHFU skill aliases (both JSON tree names and Athena's ASS skills.txt names)
Object.assign(SKILL_NAME_LOOKUP, {
  artisan: 'handicraft',
  'sharpness +1': 'handicraft',
  handicraft: 'handicraft',
  sharpness: 'sharpness',
  'sharp sword': 'sharpness',
  'razor sharp': 'sharpness',
  fencing: 'fencing',
  esp: 'fencing',
  edgemaster: 'swd_mastery',
  swdmastery: 'swd_mastery',
  'true strike': 'swd_mastery',
  swdshrpner: 'sharpener',
  sharpener: 'sharpener',
  'sword draw': 'unsheathe',
  'drawn crit': 'unsheathe',
  unsheathing: 'unsheathe',
  'art of unsheathing': 'unsheathe',
  'crit draw': 'unsheathe',
  shortcharg: 'fast_charge',
  'fast chrge': 'fast_charge',
  fastcharge: 'fast_charge',
  focus: 'fast_charge',
  concentration: 'fast_charge',
  'spc attack': 'status',
  'special attack': 'status',
  status: 'status',
  elementatk: 'element_atk',
  'element atk': 'element_atk',
  expert: 'expert',
  'reckless abandon': 'expert',
  attack: 'attack',
  defence: 'defense',
  defense: 'defense',
  health: 'health',
  'all resist': 'all_resist',
  'ice res': 'ice_res',
  'water res': 'water_res',
  thunderres: 'thunder_res',
  'dragon res': 'dragon_res',
  'fire res': 'fire_res',
  faint: 'faint',
  poison: 'poison',
  paralysis: 'paralysis',
  sleep: 'sleep',
  antiseptic: 'antiseptic',
  fatigue: 'fatigue',
  'snow res': 'snow_res',
  'quake res': 'tremor_res',
  tremor: 'tremor_res',
  hearprotct: 'hearing',
  hearing: 'hearing',
  windpress: 'wind_res',
  'wind press': 'wind_res',
  'anti-theft': 'anti_theft',
  resiststs: 'status_res',
  'status res': 'status_res',
  antifirdrg: 'daora_ward',
  firedrgres: 'daora_ward',
  antidaora: 'chameleos_ward',
  'daora res': 'chameleos_ward',
  antichamel: 'fire_dragon_ward',
  chmleosres: 'fire_dragon_ward',
  guard: 'guard',
  'auto-guard': 'auto_guard',
  'guard up': 'guard_up',
  evade: 'evade',
  evasion: 'evade',
  'evade dist': 'evade_dist',
  'evade inc': 'evade_dist',
  'evade distance': 'evade_dist',
  potential: 'potential',
  gunnery: 'gunnery',
  capacity: 'loading',
  loading: 'loading',
  survival: 'guts',
  guts: 'guts',
  fury: 'rage',
  rage: 'rage',
  'normals up': 'normal_up',
  'normal s up': 'normal_up',
  'pierces up': 'pierce_up',
  'pierce s up': 'pierce_up',
  'pellets up': 'pellet_up',
  'pellet s up': 'pellet_up',
  normalsadd: 'normal_s_add',
  piercesadd: 'pierce_s_add',
  pelletsadd: 'pellet_s_add',
  'crag s add': 'crag_s_add',
  'crags add': 'crag_s_add',
  'clusts add': 'clust_s_add',
  load: 'reload',
  reload: 'reload',
  autoreload: 'speed_fire',
  'speed fire': 'speed_fire',
  recoil: 'recoil',
  precision: 'precision',
  poisoncadd: 'poison_coat_add',
  poisnctadd: 'poison_coat_add',
  paralycadd: 'para_coat_add',
  'para ctadd': 'para_coat_add',
  sleepcadd: 'sleep_coat_add',
  sleepctadd: 'sleep_coat_add',
  powercadd: 'power_coat_add',
  powerctadd: 'power_coat_add',
  clsrngcadd: 'razor_coat_add',
  razorctadd: 'razor_coat_add',
  steadyhand: 'marksman',
  marksman: 'marksman',
  'rec speed': 'rec_speed',
  protection: 'protection',
  map: 'map',
  psychicvis: 'autotracker',
  psychic: 'autotracker',
  autotracker: 'autotracker',
  gathering: 'gathering',
  carving: 'carving',
  hispdgathr: 'hi_spd_gathr',
  backpackng: 'backpacker',
  backpacker: 'backpacker',
  whim: 'whim',
  fishing: 'fishing',
  'heat res': 'heat_res',
  'cold res': 'cold_res',
  terrain: 'terrain',
  stamina: 'stamina',
  hunger: 'hunger',
  sneak: 'sense',
  sense: 'sense',
  fate: 'fate',
  speedsetup: 'speed_setup',
  'set trap': 'speed_setup',
  'trap master': 'speed_setup',
  tranquilzr: 'trapper',
  trapper: 'trapper',
  perceive: 'perception',
  observance: 'perception',
  perception: 'perception',
  recovery: 'rec_level',
  'rec level': 'rec_level',
  everlastng: 'everlasting',
  'wide area': 'wide_area',
  'wide-area': 'wide_area',
  throw: 'throw',
  bombstrup: 'bomb_boost',
  'bomb boost': 'bomb_boost',
  bomber: 'bomb_boost',
  gluttony: 'gluttony',
  cooking: 'eating',
  eating: 'eating',
  bbq: 'bbq',
  horn: 'flute',
  flute: 'flute',
  mixsucrate: 'mix_suc_rate',
  'shot mix': 'shot_mix',
  alchemy: 'alchemy',
  comrdguide: 'flyne_guide',
  flyneguide: 'flyne_guide',
  comradeatk: 'flyne_atk',
  'flyne atk': 'flyne_atk',
  comradedef: 'flyne_def',
  'flyne def': 'flyne_def',
  constitutn: 'constitution',
  constitution: 'constitution',
});

export function normalizeSkillId(rawName: string): string | null {
  const cleaned = rawName.trim().toLowerCase();
  if (!cleaned) return null;
  if (SKILL_NAME_LOOKUP[cleaned]) return SKILL_NAME_LOOKUP[cleaned];
  return cleaned.replace(/[^a-z0-9]+/g, '_');
}

export function detectSlotFromFilename(filename: string, fallback: ArmorSlot): ArmorSlot {
  const lower = filename.toLowerCase();
  if (lower.includes('head') || lower.includes('helm') || lower.includes('cap')) return 'head';
  if (lower.includes('body') || lower.includes('chest') || lower.includes('mail')) return 'chest';
  if (lower.includes('arm') || lower.includes('brace') || lower.includes('guard')) return 'arms';
  if (lower.includes('waist') || lower.includes('tasset') || lower.includes('coat')) return 'waist';
  if (lower.includes('leg') || lower.includes('greave') || lower.includes('boot')) return 'legs';
  return fallback;
}

export function loadCustomArmor(): ArmorPiece[] {
  try {
    const raw = localStorage.getItem(CUSTOM_ARMOR_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomArmor(pieces: ArmorPiece[]) {
  localStorage.setItem(CUSTOM_ARMOR_KEY, JSON.stringify(pieces));
}

export function loadSavedBuilds(): SavedBuild[] {
  try {
    const raw = localStorage.getItem(SAVED_BUILDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveSavedBuilds(builds: SavedBuild[]) {
  localStorage.setItem(SAVED_BUILDS_KEY, JSON.stringify(builds));
}

export interface ImportParseResult {
  pieces: ArmorPiece[];
  errors: string[];
}

const JSON_PART_TO_SLOT: Record<string, ArmorSlot> = {
  helmet: 'head',
  head: 'head',
  plate: 'chest',
  chest: 'chest',
  body: 'chest',
  gauntlet: 'arms',
  arms: 'arms',
  waist: 'waist',
  legging: 'legs',
  legs: 'legs',
};

/**
 * Parses either JSON array of ArmorPiece / armors.json objects OR Athena's ASS / CSV text lines.
 */
export function parseOfflineArmorInput(
  rawText: string,
  defaultSlot: ArmorSlot = 'head'
): ImportParseResult {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return { pieces: [], errors: ['Input is empty.'] };
  }

  // Try JSON first (supports both native ArmorPiece and raw armors.json schema)
  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed);
      const arr = Array.isArray(parsed) ? parsed : [parsed];
      const valid: ArmorPiece[] = [];
      const errors: string[] = [];

      arr.forEach((item, idx) => {
        if (!item || typeof item.name !== 'string') {
          errors.push(`JSON entry #${idx + 1} missing required "name".`);
          return;
        }
        const resolvedSlot: ArmorSlot | undefined =
          item.slot || (typeof item.part === 'string' ? JSON_PART_TO_SLOT[item.part.toLowerCase()] : undefined);
        if (!resolvedSlot) {
          errors.push(`JSON entry #${idx + 1} missing required "slot" or "part".`);
          return;
        }

        const rarity = Number(item.rarity ?? item.rare) || 9;
        let hunterClass: HunterClass = item.hunterClass || 'both';
        if (!item.hunterClass && typeof item['hunter-type'] === 'string') {
          const ht = item['hunter-type'].toUpperCase();
          hunterClass = ht === 'B' ? 'blademaster' : ht === 'G' ? 'gunner' : 'both';
        }

        const skills: Record<string, number> = { ...(item.skills || {}) };
        let torsoInc = Boolean(item.torsoInc);
        if (Array.isArray(item['skill-points'])) {
          for (const sp of item['skill-points']) {
            if (!sp || typeof sp.name !== 'string') continue;
            if (sp.name.toLowerCase().includes('torso')) {
              torsoInc = true;
            } else {
              const skId = normalizeSkillId(sp.name);
              if (skId && typeof sp.points === 'number' && sp.points !== 0) {
                skills[skId] = (skills[skId] || 0) + sp.points;
              }
            }
          }
        }

        valid.push({
          id:
            item.id ||
            `custom-${resolvedSlot}-${item.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${idx}`,
          name: item.name,
          slot: resolvedSlot,
          hunterClass,
          rank: item.rank || (rarity >= 8 ? 'g' : rarity >= 5 ? 'high' : 'low'),
          rarity,
          slots: Math.min(3, Math.max(0, Number(item.slots) || 0)) as 0 | 1 | 2 | 3,
          defense: Number(item.defense) || 50,
          resistances: item.resistances || {
            fire: Number(item['fire-res']) || 0,
            water: Number(item['water-res']) || 0,
            thunder: Number(item['thundr-res']) || 0,
            ice: Number(item['ice-res']) || 0,
            dragon: Number(item['dragon-res']) || 0,
          },
          skills,
          torsoInc,
          source: item.source || 'Offline Import',
          isCustom: true,
        });
      });

      return { pieces: valid, errors };
    } catch (e) {
      return { pieces: [], errors: [`Invalid JSON syntax: ${(e as Error).message}`] };
    }
  }

  const lines = trimmed.split(/\r?\n/);
  const pieces: ArmorPiece[] = [];
  const errors: string[] = [];

  lines.forEach((line, idx) => {
    const clean = line.trim();
    if (!clean || clean.startsWith('#') || clean.startsWith('//')) return;

    const cols = clean.split(',').map((c) => c.trim());
    if (cols.length < 6) {
      errors.push(`Line ${idx + 1}: expected at least 6 comma-separated fields.`);
      return;
    }

    const name = cols[0];
    const slotRaw = cols[1].toLowerCase();
    const validSlots: Record<string, ArmorSlot> = {
      head: 'head',
      helm: 'head',
      cap: 'head',
      chest: 'chest',
      body: 'chest',
      mail: 'chest',
      vest: 'chest',
      arms: 'arms',
      arm: 'arms',
      braces: 'arms',
      waist: 'waist',
      tassets: 'waist',
      legs: 'legs',
      leg: 'legs',
      greaves: 'legs',
    };

    let slot: ArmorSlot = defaultSlot;
    let hunterClass: HunterClass = 'both';
    let rarity = 9;
    let slotsCount = 0;
    let defense = 80;
    let resistances = { fire: 0, water: 0, thunder: 0, ice: 0, dragon: 0 };
    let skillStartIndex = 7;

    if (validSlots[slotRaw]) {
      slot = validSlots[slotRaw];
      const clsRaw = cols[2].toLowerCase();
      hunterClass =
        clsRaw.startsWith('b') && clsRaw !== 'both'
          ? 'blademaster'
          : clsRaw.startsWith('g')
          ? 'gunner'
          : 'both';
      rarity = Math.min(10, Math.max(1, Number(cols[4]) || 9));
      slotsCount = Math.min(3, Math.max(0, Number(cols[5]) || 0));
      defense = Number(cols[6]) || 80;
      skillStartIndex = 7;
    } else {
      const typeCode = Number(cols[2]);
      hunterClass = typeCode === 1 ? 'blademaster' : typeCode === 2 ? 'gunner' : 'both';
      rarity = Math.min(10, Math.max(1, Number(cols[3]) || 9));
      slotsCount = Math.min(3, Math.max(0, Number(cols[4]) || 0));
      defense = Number(cols[8]) || Number(cols[7]) || Number(cols[6]) || 80;
      if (cols.length >= 14) {
        resistances = {
          fire: Number(cols[9]) || 0,
          water: Number(cols[10]) || 0,
          thunder: Number(cols[11]) || 0,
          ice: Number(cols[12]) || 0,
          dragon: Number(cols[13]) || 0,
        };
        skillStartIndex = 14;
      } else {
        skillStartIndex = 13;
      }
    }

    const rank: ArmorRank = rarity >= 8 ? 'g' : rarity >= 5 ? 'high' : 'low';
    const skills: Record<string, number> = {};
    let torsoInc = false;

    for (let i = skillStartIndex; i < cols.length; i += 2) {
      const skName = cols[i];
      if (!skName) continue;
      if (skName.toLowerCase().includes('torso')) {
        torsoInc = true;
        continue;
      }
      const pts = Number(cols[i + 1]);
      const normalized = normalizeSkillId(skName);
      if (normalized && !Number.isNaN(pts) && pts !== 0) {
        skills[normalized] = pts;
      }
    }

    pieces.push({
      id: `custom-${slot}-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${idx}`,
      name,
      slot,
      hunterClass,
      rank,
      rarity,
      slots: slotsCount as 0 | 1 | 2 | 3,
      defense,
      resistances,
      skills,
      torsoInc,
      source: 'Offline Import',
      isCustom: true,
    });
  });

  return { pieces, errors };
}
