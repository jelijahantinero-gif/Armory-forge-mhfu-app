import { useMemo } from 'react';
import { Trash2, Wrench } from 'lucide-react';
import { DECORATION_MAP } from '../data/decorations';
import { ArmorPiece, ArmorSlot, SavedBuild } from '../types/mhfu';

interface SavedBuildsPanelProps {
  builds: SavedBuild[];
  armorCatalog: ArmorPiece[];
  onLoadBuild: (build: SavedBuild) => void;
  onDeleteBuild: (id: string) => void;
  compact?: boolean;
}

export function SavedBuildsPanel({
  builds,
  armorCatalog,
  onLoadBuild,
  onDeleteBuild,
  compact = false,
}: SavedBuildsPanelProps) {
  const armorById = useMemo(() => {
    const map = new Map<string, ArmorPiece>();
    for (const p of armorCatalog) map.set(p.id, p);
    return map;
  }, [armorCatalog]);

  if (builds.length === 0) {
    return (
      <div className="bg-slate-900 border border-slate-800 rounded-xl p-8 text-center space-y-2">
        <div className="text-sm font-medium text-slate-300">No saved builds yet</div>
        <p className="text-xs text-slate-500 max-w-md mx-auto">
          Click &ldquo;Save&rdquo; on any generated set in Piece Search, Autogen, Discovered Sets, or the Workbench to store it offline here.
        </p>
      </div>
    );
  }

  return (
    <div
      className={
        compact
          ? 'space-y-3'
          : 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4'
      }
    >
      {builds.map((b) => (
        <div
          key={b.id}
          className="bg-slate-950 border border-slate-800 rounded-lg p-3.5 space-y-2.5 flex flex-col justify-between"
        >
          <div className="space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-100 truncate">{b.name}</div>
                <div className="text-[11px] text-slate-400 capitalize tabular-nums">
                  {b.hunterClass} · {b.weaponSlots}-Slot Weapon · {b.placements.length} decos
                </div>
              </div>
              <button
                type="button"
                onClick={() => onDeleteBuild(b.id)}
                aria-label={`Delete ${b.name}`}
                className="p-1 text-slate-500 hover:text-rose-400 cursor-pointer shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="text-[11px] text-slate-400 space-y-0.5">
              {(['head', 'chest', 'arms', 'waist', 'legs'] as ArmorSlot[]).map((slot) => (
                <div key={slot} className="truncate">
                  <span className="text-slate-500 capitalize w-12 inline-block">{slot}:</span>{' '}
                  <span className="text-slate-200">
                    {armorById.get(b.pieceIds[slot])?.name || b.pieceIds[slot]}
                  </span>
                </div>
              ))}
            </div>

            {b.placements.length > 0 && (
              <div className="text-[11px] font-mono text-amber-300/90 truncate">
                Decos:{' '}
                {b.placements
                  .map((p) => DECORATION_MAP[p.decorationId]?.name || p.decorationId)
                  .join(', ')}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => onLoadBuild(b)}
            className="w-full py-1.5 px-3 text-xs font-medium bg-slate-800 hover:bg-slate-700 text-amber-300 rounded-md flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Wrench className="w-3.5 h-3.5" />
            Open in Piece Workbench
          </button>
        </div>
      ))}
    </div>
  );
}
