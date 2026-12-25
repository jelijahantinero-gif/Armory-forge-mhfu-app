import { useState } from 'react';
import { Download, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

const GITHUB_BASE_REPO_URL = 'https://github.com/jelijahantinero-gif/Armory-forge-mhfu-app';

export function PWAInstallButton() {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) return null;

  const handleClick = () => {
    if (isInstallable) {
      void install();
    } else {
      setShowGuide(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-amber-500/45 bg-amber-500/15 hover:bg-amber-500/25 text-xs font-semibold text-amber-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="w-3.5 h-3.5" />
        <span>Install App</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-xl bg-slate-900 border border-slate-700 p-5 shadow-xl space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-2">
              <h3 className="font-display text-base font-semibold text-slate-50">
                Install MHFU Armory Forge
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install instructions"
                className="text-slate-400 hover:text-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {isIOS ? (
              <p className="text-xs text-slate-300 leading-relaxed">
                1. Tap the <strong className="text-slate-100">Share</strong> button in Safari.
                <br />
                2. Scroll down and tap{' '}
                <strong className="text-slate-100">Add to Home Screen</strong>.
              </p>
            ) : (
              <p className="text-xs text-slate-300 leading-relaxed">
                Open this app directly in its live URL (outside an embedded preview), then click
                your browser&apos;s <strong className="text-slate-100">Install App</strong> icon
                in the address bar or menu (<strong className="text-slate-100">Add to Home
                Screen</strong> on mobile) to run it offline.
              </p>
            )}
            <div className="pt-1 flex items-center justify-between gap-2">
              <a
                href={GITHUB_BASE_REPO_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-amber-300 hover:underline"
              >
                View GitHub Repo
              </a>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="px-3 py-1.5 text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded-lg cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
