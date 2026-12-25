import { useMemo, useState } from 'react';
import { Download, FileUp, Search, Trash2 } from 'lucide-react';
import { SKILL_MAP, SKILLS } from '../data/skills';
import { BasisGenConfig } from '../engine/genConfig';
import {
  detectSlotFromFilename,
  parseOfflineArmorInput,
} from '../engine/offlineImport';
import {
  compareArmorPiecesByTierAlpha,
  getArmorPieceClassRole,
  getSeparatedArmorCounts,
} from '../engine/slotOptimizer';
import { ArmorPiece, ArmorRank, ArmorSlot, SavedBuild } from '../types/mhfu';
import { SavedBuildsPanel } from './SavedBuildsPanel';
import { SlotPips } from './SlotPips';

interface DatabaseOfflineViewProps {
  armorCatalog: ArmorPiece[];
  customArmorCount: number;
  basisGenConfig: BasisGenConfig;
  onUpdateBasisGenConfig: (
    updater: BasisGenConfig | ((prev: BasisGenConfig) => BasisGenConfig)
  ) => void;
  onResetBasisGenConfig: () => void;
  onImportCustomArmor: (pieces: ArmorPiece[]) => void;
  onClearCustomArmor: () => void;
  savedBuilds: SavedBuild[];
  onLoadSavedBuild: (build: SavedBuild) => void;
  onDeleteSavedBuild: (id: string) => void;
}

const SAMPLE_ATHENA_CSV = `Ceanataur Helm X,head,both,g,9,2,92,Handicraft,3,Sharpness,2,Defense,-3
Gunnery Boots Example,legs,blademaster,low,3,2,28,Gunnery,4,Reload,2
Melahoa Coat Z Example,chest,gunner,g,9,2,48,Special Attack,3,Evade,2`;

export function DatabaseOfflineView({
  armorCatalog,
  customArmorCount,
  basisGenConfig,
  onUpdateBasisGenConfig,
  onResetBasisGenConfig,
  onImportCustomArmor,
  onClearCustomArmor,
  savedBuilds,
  onLoadSavedBuild,
  onDeleteSavedBuild,
}: DatabaseOfflineViewProps) {
  const [slotFilter, setSlotFilter] = useState<'all' | ArmorSlot>('all');
  const [rankFilter, setRankFilter] = useState<'all' | ArmorRank>('all');
  const [classFilter, setClassFilter] = useState<'all' | 'blademaster' | 'gunner' | 'both'>('all');
  const [query, setQuery] = useState('');

  const [importText, setImportText] = useState('');
  const [defaultSlot, setDefaultSlot] = useState<ArmorSlot>('head');
  const [importMessage, setImportMessage] = useState<string | null>(null);
  const [importErrors, setImportErrors] = useState<string[]>([]);
  const [visibleLimit, setVisibleLimit] = useState(80);

  const separatedCounts = useMemo(
    () => getSeparatedArmorCounts(armorCatalog),
    [armorCatalog]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return armorCatalog
      .filter((p) => {
        if (slotFilter !== 'all' && p.slot !== slotFilter) return false;
        if (rankFilter !== 'all' && p.rank !== rankFilter) return false;
        const role = getArmorPieceClassRole(p, armorCatalog);
        if (classFilter === 'both' && role !== 'both') return false;
        if (classFilter === 'blademaster' && role !== 'blademaster') return false;
        if (classFilter === 'gunner' && role !== 'gunner') return false;
        if (!q) return true;
        const skillNames = Object.keys(p.skills)
          .map((s) => SKILL_MAP[s]?.name.toLowerCase() || s)
          .join(' ');
        return (
          p.name.toLowerCase().includes(q) ||
          (p.source || '').toLowerCase().includes(q) ||
          skillNames.includes(q) ||
          (p.torsoInc && 'torso inc'.includes(q))
        );
      })
      .sort(compareArmorPiecesByTierAlpha);
  }, [armorCatalog, slotFilter, rankFilter, classFilter, query]);

  const handleImport = () => {
    const result = parseOfflineArmorInput(importText, defaultSlot);
    setImportErrors(result.errors);
    if (result.pieces.length > 0) {
      onImportCustomArmor(result.pieces);
      setImportMessage(
        `Imported ${result.pieces.length} armor ${
          result.pieces.length === 1 ? 'piece' : 'pieces'
        } into your local offline solver catalog.`
      );
      setImportText('');
    } else {
      setImportMessage(null);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    if (files.length === 1) {
      const file = files[0];
      const text = await file.text();
      setDefaultSlot(detectSlotFromFilename(file.name, defaultSlot));
      setImportText(text);
      return;
    }

    // Multi-file Athena ASS batch import (head.txt, body.txt, arms.txt, waist.txt, legs.txt)
    const batchPieces: ArmorPiece[] = [];
    const batchErrors: string[] = [];

    for (const file of Array.from(files)) {
      const text = await file.text();
      const guessedSlot = detectSlotFromFilename(file.name, defaultSlot);
      const parsed = parseOfflineArmorInput(text, guessedSlot);
      batchPieces.push(...parsed.pieces);
      if (parsed.errors.length > 0) {
        batchErrors.push(`${file.name}: ${parsed.errors[0]}`);
      }
    }

    setImportErrors(batchErrors);
    if (batchPieces.length > 0) {
      onImportCustomArmor(batchPieces);
      setImportMessage(
        `Imported ${batchPieces.length} armor pieces across ${files.length} files.`
      );
    }
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(armorCatalog, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'mhfu-armor-database.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-6 sm:space-y-8">
      {/* Offline Database Acquisition Guide & Live Importer */}
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
        <section className="bg-slate-900 border border-slate-800 rounded-xl p-4 sm:p-5 space-y-4">
          <div>
            <h1 className="font-display text-lg sm:text-xl font-semibold text-slate-50">
              Complete MHFU Equipment &amp; Offline Database
            </h1>
            <p className="text-xs text-slate-400 mt-1">
              Full built-in database includes <span className="font-mono text-slate-200">{SKILLS.length}</span> MHFU skill trees and <span className="font-mono text-slate-200">{separatedCounts.total}</span> equipment pieces across Low Rank, High Rank, and G-Rank. You can also import extra custom sets or Athena&apos;s ASS <span className="font-mono text-slate-200">.txt</span> files below.
            </p>
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] tabular-nums">
              <div className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2">
                <div className="text-amber-300 font-semibold">
                  Blademaster: {separatedCounts.blademasterTotal}
                </div>
                <div className="text-slate-400">
                  {separatedCounts.blademasterBody} body + {separatedCounts.blademasterHeads} BM heads (BG)
                </div>
              </div>
              <div className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2">
                <div className="text-sky-300 font-semibold">
                  Gunner: {separatedCounts.gunnerTotal}
                </div>
                <div className="text-slate-400">
                  {separatedCounts.gunnerBody} body + {separatedCounts.gunnerHeads} Gunner heads (BG)
                </div>
              </div>
              <div className="bg-slate-950 border border-slate-800 rounded-lg px-3 py-2">
                <div className="text-emerald-300 font-semibold">
                  Shared BG (Lvl-2 / All): {separatedCounts.sharedBgTotal}
                </div>
                <div className="text-slate-400">
                  {separatedCounts.sharedBgBody} shared body + {separatedCounts.sharedBgHeads} shared heads
                </div>
              </div>
            </div>
          </div>

          <div className="p-3.5 bg-slate-950 border border-slate-800 rounded-lg space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="text-xs font-semibold text-amber-400">
                Active Website Basis Gen Config (Autogen + Search + Future Adds)
              </div>
              <button
                type="button"
                onClick={onResetBasisGenConfig}
                className="text-[11px] text-slate-400 hover:text-amber-300 cursor-pointer"
              >
                Reset Basis Defaults
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-slate-300">
              <div>
                Hunter Type:{' '}
                <span className="font-semibold text-slate-100">
                  {basisGenConfig.hunterClass === 'blademaster'
                    ? 'Blademaster'
                    : 'Gunner'}
                </span>
              </div>
              <div>
                Deco Fill Logic:{' '}
                <span className="font-semibold text-emerald-300">
                  +2 (1s) / +3 (2s) / +4+5 (3s)
                </span>
              </div>
              <div>
                Weapon Mode:{' '}
                <span className="font-semibold text-slate-100">
                  {basisGenConfig.weaponDependence === 'non-weapon'
                    ? 'Non-Weapon Tight (0s)'
                    : `Weapon Dep (${basisGenConfig.dependentWeaponSlots}s)`}
                </span>
              </div>
              <div>
                Rank Pool:{' '}
                <span className="font-semibold text-slate-100 uppercase">
                  {basisGenConfig.rankPool}
                </span>
              </div>
            </div>
            <div className="flex flex-wrap gap-3 pt-1 text-[11px] text-slate-300">
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={basisGenConfig.prioritizeSameSkillPoints}
                  onChange={(e) =>
                    onUpdateBasisGenConfig((prev) => ({
                      ...prev,
                      prioritizeSameSkillPoints: e.target.checked,
                    }))
                  }
                  className="rounded border-slate-700 bg-slate-900 text-amber-500"
                />
                <span>Prioritise same skill points across all equipment</span>
              </label>
            </div>
          </div>

          <div className="space-y-3 text-xs text-slate-300 leading-relaxed">
            <div className="p-3.5 bg-slate-950 border border-slate-800 rounded-lg space-y-1">
              <div className="font-semibold text-amber-400">
                1. armors.json Type Rules (B · G · BG) &amp; Athena ASS Files
              </div>
              <p className="text-slate-400">
                Supports <span className="font-mono text-slate-200">armors.json</span> (<span className="font-mono text-slate-200">hunter-type</span>: <span className="font-mono text-slate-200">B</span> Blademaster, <span className="font-mono text-slate-200">G</span> Gunner, <span className="font-mono text-slate-200">BG</span> Both) and Athena&apos;s ASS <span className="font-mono text-slate-200">.txt</span> files. Strict generation enforces that <span className="font-mono text-slate-200">B</span> and <span className="font-mono text-slate-200">G</span> never mix while <span className="font-mono text-slate-200">BG</span> fits either class.
              </p>
            </div>

            <div className="p-3.5 bg-slate-950 border border-slate-800 rounded-lg space-y-1">
              <div className="font-semibold text-amber-400">
                2. Direct PSP UMD / ISO Binary Extraction (mhfudata)
              </div>
              <p className="text-slate-400">
                If you own the MHFU PSP UMD/ISO (or FUComplete patch), the <span className="font-mono text-slate-200">DATA.BIN</span> archive inside the ISO contains the exact equipment structs (Rarity 1–10, slots, defense, resistances, and skill IDs).
              </p>
            </div>
          </div>
        </section>

        {/* Live Offline Importer */}
        <section className="bg-slate-900 border border-slate-800 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-50">
                Offline Data Importer (Athena ASS / CSV / JSON)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Custom imported pieces: <span className="font-mono text-slate-200 tabular-nums">{customArmorCount}</span> saved locally
              </p>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleExportJson}
                className="px-3 py-1.5 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Export JSON
              </button>
              {customArmorCount > 0 && (
                <button
                  type="button"
                  onClick={onClearCustomArmor}
                  className="px-3 py-1.5 text-xs font-medium bg-slate-800 hover:bg-rose-950 text-rose-300 rounded-lg flex items-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Clear Imports
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-3 flex-wrap text-xs">
            <label className="inline-flex items-center gap-2 px-3 py-1.5 bg-slate-950 border border-slate-800 hover:border-slate-700 rounded-lg text-slate-200 cursor-pointer">
              <FileUp className="w-3.5 h-3.5 text-amber-400" />
              <span>Upload .txt / .csv / .json (1 or multiple)</span>
              <input
                type="file"
                multiple
                accept=".txt,.csv,.json"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">Default Slot (for Athena .txt):</span>
              <select
                value={defaultSlot}
                onChange={(e) => setDefaultSlot(e.target.value as ArmorSlot)}
                className="bg-slate-950 border border-slate-800 rounded-lg px-2 py-1 text-xs text-slate-200"
              >
                <option value="head">Head</option>
                <option value="chest">Chest</option>
                <option value="arms">Arms</option>
                <option value="waist">Waist</option>
                <option value="legs">Legs</option>
              </select>
            </div>
            <button
              type="button"
              onClick={() => setImportText(SAMPLE_ATHENA_CSV)}
              className="text-xs text-amber-400 hover:underline cursor-pointer"
            >
              Load Sample Format
            </button>
          </div>

          <textarea
            value={importText}
            onChange={(e) => setImportText(e.target.value)}
            rows={6}
            placeholder="Paste JSON array, CSV rows (Name,Slot,Class,Rank,Rarity,Slots,Defense,Skill1,Pts1,...), or Athena ASS .txt lines..."
            className="w-full bg-slate-950 border border-slate-800 rounded-lg p-3 text-xs font-mono text-slate-200 placeholder:text-slate-600"
          />

          <div className="flex items-center justify-between gap-3">
            <div className="text-xs">
              {importMessage && (
                <span className="text-emerald-400 font-medium">{importMessage}</span>
              )}
              {importErrors.length > 0 && (
                <span className="text-rose-400">{importErrors[0]}</span>
              )}
            </div>
            <button
              type="button"
              onClick={handleImport}
              disabled={!importText.trim()}
              className="px-4 py-2 text-xs font-semibold bg-amber-500 disabled:bg-slate-800 disabled:text-slate-500 hover:bg-amber-400 text-slate-950 rounded-lg cursor-pointer whitespace-nowrap"
            >
              Merge into Solver Catalog
            </button>
          </div>
        </section>
      </div>

      {/* Armor Database Browser */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex gap-1 p-1 bg-slate-900 border border-slate-800 rounded-lg">
              {(['all', 'head', 'chest', 'arms', 'waist', 'legs'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSlotFilter(s)}
                  className={`px-2.5 py-1 text-xs font-medium rounded capitalize cursor-pointer ${
                    slotFilter === s
                      ? 'bg-amber-500 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>

            <div className="flex gap-1 p-1 bg-slate-900 border border-slate-800 rounded-lg">
              {[
                { id: 'all', label: 'All Ranks' },
                { id: 'g', label: 'G-Rank' },
                { id: 'high', label: 'HR' },
                { id: 'low', label: 'LR' },
              ].map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setRankFilter(r.id as 'all' | ArmorRank)}
                  className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer ${
                    rankFilter === r.id
                      ? 'bg-slate-800 text-amber-400'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>

            <div className="flex gap-1 p-1 bg-slate-900 border border-slate-800 rounded-lg">
              {(
                [
                  { id: 'all', label: `All (${separatedCounts.total})` },
                  { id: 'blademaster', label: `BM Sets + Heads (${separatedCounts.blademasterTotal})` },
                  { id: 'gunner', label: `Gunner Sets + Heads (${separatedCounts.gunnerTotal})` },
                  { id: 'both', label: `Shared BG / Lvl-2 (${separatedCounts.sharedBgTotal})` },
                ] as const
              ).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setClassFilter(c.id)}
                  className={`px-2.5 py-1 text-xs font-medium rounded cursor-pointer whitespace-nowrap ${
                    classFilter === c.id
                      ? 'bg-slate-800 text-amber-400'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search armor name, monster, skill..."
              className="w-full bg-slate-900 border border-slate-800 rounded-lg pl-9 pr-3 py-2 text-xs text-slate-100 placeholder:text-slate-500"
            />
          </div>
        </div>

        <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-slate-950/60 border-b border-slate-800 text-[11px] text-slate-400">
                  <th className="py-3 px-4 font-medium">Armor Piece</th>
                  <th className="py-3 px-4 font-medium">Slot</th>
                  <th className="py-3 px-4 font-medium">Class</th>
                  <th className="py-3 px-4 font-medium">Rank / Rarity</th>
                  <th className="py-3 px-4 font-medium">Slots</th>
                  <th className="py-3 px-4 font-medium text-right">Def</th>
                  <th className="py-3 px-4 font-medium">Skill Points</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70 tabular-nums">
                {filtered.slice(0, visibleLimit).map((p) => (
                  <tr key={p.id} className="hover:bg-slate-800/30">
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-slate-100">{p.name}</div>
                      {p.source && (
                        <div className="text-[11px] text-slate-500">{p.source}</div>
                      )}
                    </td>
                    <td className="py-2.5 px-4 capitalize text-slate-300">{p.slot}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-300">
                      {(() => {
                        const role = getArmorPieceClassRole(p, armorCatalog);
                        if (role === 'blademaster') {
                          return p.hunterClass === 'both'
                            ? 'B Head (BG Equippable)'
                            : 'B (Blademaster)';
                        }
                        if (role === 'gunner') {
                          return p.hunterClass === 'both'
                            ? 'G Head (BG Equippable)'
                            : 'G (Gunner)';
                        }
                        return 'BG (Shared Lvl-2 / All)';
                      })()}
                    </td>
                    <td className="py-2.5 px-4 text-slate-300 font-mono">
                      {p.rank.toUpperCase()} · R{p.rarity}
                    </td>
                    <td className="py-2.5 px-4">
                      <SlotPips total={p.slots} />
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono text-slate-200">
                      {p.defense}
                    </td>
                    <td className="py-2.5 px-4">
                      {p.torsoInc ? (
                        <span className="font-mono text-sky-400 font-medium">
                          Torso Inc (Chest 2x)
                        </span>
                      ) : (
                        <div className="flex flex-wrap gap-x-3 gap-y-0.5 font-mono">
                          {Object.entries(p.skills).map(([sk, pts]) => (
                            <span
                              key={sk}
                              className={pts > 0 ? 'text-emerald-400' : 'text-rose-400'}
                            >
                              {SKILL_MAP[sk]?.name || sk} {pts > 0 ? `+${pts}` : pts}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {filtered.length > visibleLimit && (
            <div className="px-4 py-3 bg-slate-950/60 border-t border-slate-800 flex items-center justify-between text-xs text-slate-400 tabular-nums">
              <span>
                Showing {Math.min(visibleLimit, filtered.length)} of {filtered.length} matching pieces
              </span>
              <button
                type="button"
                onClick={() => setVisibleLimit((v) => v + 120)}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-100 font-medium rounded-lg cursor-pointer"
              >
                Show 120 More
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Saved Armor Builds (after Database) */}
      <section className="space-y-3 pt-4 border-t border-slate-800">
        <div className="flex items-baseline justify-between gap-4 flex-wrap">
          <div>
            <h2 className="font-display text-base sm:text-lg font-semibold text-slate-50">
              Saved Armor Builds
            </h2>
            <p className="text-xs text-slate-400">
              Stored offline in your browser. Click any saved loadout to load it in the Piece Workbench.
            </p>
          </div>
          <span className="text-xs font-mono text-amber-300 tabular-nums">
            {savedBuilds.length} saved
          </span>
        </div>
        <SavedBuildsPanel
          builds={savedBuilds}
          armorCatalog={armorCatalog}
          onLoadBuild={onLoadSavedBuild}
          onDeleteBuild={onDeleteSavedBuild}
        />
      </section>
    </div>
  );
}
