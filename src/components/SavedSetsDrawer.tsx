import { X } from 'lucide-react';
import { ArmorPiece, SavedBuild } from '../types/mhfu';
import { SavedBuildsPanel } from './SavedBuildsPanel';

interface SavedSetsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  builds: SavedBuild[];
  armorCatalog: ArmorPiece[];
  onLoadBuild: (build: SavedBuild) => void;
  onDeleteBuild: (id: string) => void;
}

export function SavedSetsDrawer({
  isOpen,
  onClose,
  builds,
  armorCatalog,
  onLoadBuild,
  onDeleteBuild,
}: SavedSetsDrawerProps) {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs">
      <div className="w-full max-w-md bg-slate-900 border-l border-slate-800 h-full flex flex-col">
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-50">
              Saved Armor Builds ({builds.length})
            </h2>
            <p className="text-xs text-slate-400">
              Stored locally in your browser; also accessible below Build Logic and Database.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close saved builds"
            className="p-1.5 text-slate-400 hover:text-slate-100 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          <SavedBuildsPanel
            builds={builds}
            armorCatalog={armorCatalog}
            onLoadBuild={(b) => {
              onLoadBuild(b);
              onClose();
            }}
            onDeleteBuild={onDeleteBuild}
            compact
          />
        </div>
      </div>
    </div>
  );
}
