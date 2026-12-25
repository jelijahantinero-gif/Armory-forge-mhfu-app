import { ExternalLink, Globe } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallButton';

export type AppTab =
  | 'piece-search'
  | 'solver'
  | 'presets'
  | 'negatives'
  | 'catalog'
  | 'workbench'
  | 'decorations'
  | 'logic'
  | 'database';

interface TopBarProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
}

const PRIMARY_NAV_ITEMS: { id: AppTab; label: string }[] = [
  { id: 'piece-search', label: 'Piece Search' },
  { id: 'solver', label: 'Autogen' },
  { id: 'workbench', label: 'Workbench' },
  { id: 'catalog', label: 'Discovered Sets' },
];

const SECONDARY_NAV_ITEMS: { id: AppTab; label: string }[] = [
  { id: 'presets', label: 'Compound Table' },
  { id: 'negatives', label: 'Negative Skills' },
  { id: 'decorations', label: 'Decorations' },
  { id: 'logic', label: 'Build Logic' },
  { id: 'database', label: 'Database' },
];

const GUILD_BOARD_URL = 'https://monsterguildboard.ai.studio';

export function TopBar({ activeTab, onSelectTab }: TopBarProps) {
  return (
    <header className="sticky top-0 z-30 bg-slate-950/95 backdrop-blur border-b border-slate-800">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 min-h-[56px] py-1.5 flex flex-wrap items-center justify-between gap-x-6 gap-y-1.5">
        {/* Zone 1: Wordmark + Guild Board link */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onSelectTab('piece-search')}
            className="font-display text-base sm:text-lg font-bold tracking-tight text-slate-50 whitespace-nowrap shrink-0 hover:text-amber-400 transition-colors cursor-pointer min-h-[40px] flex items-center"
          >
            MHFU Armory Forge
          </button>

          <a
            href={GUILD_BOARD_URL}
            target="_blank"
            rel="noopener noreferrer"
            title="Open monsterguildboard.ai.studio"
            aria-label="Open monsterguildboard.ai.studio"
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-amber-500/35 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 text-xs font-medium whitespace-nowrap shrink-0 transition-colors min-h-[30px]"
          >
            <Globe className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Guild Board</span>
            <ExternalLink className="w-3 h-3 opacity-80" />
          </a>
        </div>

        {/* Zone 2: Primary navigation */}
        <nav className="flex flex-wrap items-center gap-x-4 sm:gap-x-5 gap-y-1">
          {PRIMARY_NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className={`py-1.5 text-xs sm:text-[13px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer border-b-2 min-h-[38px] flex items-center ${
                  isActive
                    ? 'text-amber-400 border-amber-400'
                    : 'text-slate-400 border-transparent hover:text-slate-100'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
}

export function SecondaryFooterNav({ activeTab, onSelectTab }: TopBarProps) {
  return (
    <footer className="border-t border-slate-800 bg-slate-950/90 mt-10">
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <nav className="flex flex-wrap items-center gap-x-4 sm:gap-x-5 gap-y-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 mr-1">
            More Tools
          </span>
          {SECONDARY_NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectTab(item.id);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer py-1 border-b ${
                  isActive
                    ? 'text-amber-400 border-amber-400'
                    : 'text-slate-400 border-transparent hover:text-slate-100'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-3 flex-wrap">
          <PWAInstallButton />
          <a
            href={GUILD_BOARD_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-amber-300 transition-colors whitespace-nowrap shrink-0"
          >
            <Globe className="w-3.5 h-3.5" />
            <span>monsterguildboard.ai.studio</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>
    </footer>
  );
}
