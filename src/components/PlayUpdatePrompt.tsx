import React, { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, X } from 'lucide-react';

type UpdateStage = 'hidden' | 'available' | 'downloading' | 'downloaded' | 'installing';

interface UpdateDetails {
  versionName?: string;
  sizeLabel?: string;
  whatsNew?: string;
  updatedDate?: string;
  progress?: number;
}

declare global {
  interface Window {
    SmartRunAppUpdate?: {
      startUpdate?: () => void;
      completeUpdate?: () => void;
      openPlayStore?: () => void;
    };
  }
}

/**
 * Google Play In-App Update UI matching the official Flexible update flow:
 * 1. "Update available" bottom sheet with More info / Update buttons
 * 2. "SmartRun: Order Management just downloaded an update" dark snackbar with Reload button
 * 3. "Installing…" full-screen transition before Play restarts the app
 *
 * Driven directly by native MainActivity.java Play Core events on Android.
 * Stays completely hidden unless Google Play reports a real update.
 */
export const PlayUpdatePrompt: React.FC = () => {
  const [stage, setStage] = useState<UpdateStage>('hidden');
  const [details, setDetails] = useState<UpdateDetails>({});
  const [whatsNewExpanded, setWhatsNewExpanded] = useState(false);

  useEffect(() => {
    const onAvailable = (event: Event) => {
      const detail = (event as CustomEvent<UpdateDetails>).detail || {};
      setDetails((prev) => ({ ...prev, ...detail }));
      setStage('available');
    };

    const onDownloading = (event: Event) => {
      const detail = (event as CustomEvent<UpdateDetails>).detail || {};
      setDetails((prev) => ({ ...prev, ...detail }));
      setStage('downloading');
    };

    const onDownloaded = () => {
      setStage('downloaded');
    };

    const onInstalling = () => {
      setStage('installing');
    };

    const onReset = () => {
      setStage('hidden');
      setWhatsNewExpanded(false);
    };

    window.addEventListener('smartrun-play-update-available', onAvailable);
    window.addEventListener('smartrun-play-update-downloading', onDownloading);
    window.addEventListener('smartrun-play-update-downloaded', onDownloaded);
    window.addEventListener('smartrun-play-update-installing', onInstalling);
    window.addEventListener('smartrun-play-update-dismiss', onReset);

    return () => {
      window.removeEventListener('smartrun-play-update-available', onAvailable);
      window.removeEventListener('smartrun-play-update-downloading', onDownloading);
      window.removeEventListener('smartrun-play-update-downloaded', onDownloaded);
      window.removeEventListener('smartrun-play-update-installing', onInstalling);
      window.removeEventListener('smartrun-play-update-dismiss', onReset);
    };
  }, []);

  if (stage === 'hidden') return null;

  const handleDismiss = () => {
    setStage('hidden');
    setWhatsNewExpanded(false);
  };

  const handleMoreInfo = () => {
    if (window.SmartRunAppUpdate?.openPlayStore) {
      window.SmartRunAppUpdate.openPlayStore();
    } else {
      window.location.assign(
        'https://play.google.com/store/apps/details?id=com.smartrun.hub'
      );
    }
  };

  const handleUpdate = () => {
    if (window.SmartRunAppUpdate?.startUpdate) {
      window.SmartRunAppUpdate.startUpdate();
      setStage('hidden');
    } else {
      handleMoreInfo();
    }
  };

  const handleReloadToInstall = () => {
    setStage('installing');
    if (window.SmartRunAppUpdate?.completeUpdate) {
      window.SmartRunAppUpdate.completeUpdate();
    } else {
      window.location.reload();
    }
  };

  // Stage 1: "Update available" bottom sheet (matches Google Play native design)
  if (stage === 'available') {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Update available"
        className="fixed inset-0 z-[120] flex items-end justify-center bg-black/45"
      >
        <div className="w-full max-w-md bg-white rounded-t-[20px] shadow-[0_-8px_36px_rgba(0,0,0,0.22)] px-5 pt-4 pb-6 pb-safe text-[#202124]">
          {/* Google Play header row */}
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center gap-2">
              <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path fill="#4285F4" d="M3.6 2.4c-.3.3-.5.8-.5 1.4v16.4c0 .6.2 1.1.5 1.4l.1.1 9.2-9.2v-.2L3.7 2.3l-.1.1z" />
                <path fill="#34A853" d="M16 15.6l-3.1-3.1v-.2L16 9.2l.1.1 3.6 2.1c1 .6 1 1.6 0 2.1L16.1 15.6 16 15.6z" />
                <path fill="#FBBC04" d="M16.1 15.6L12.9 12.4 3.6 21.6c.3.4.9.4 1.6 0l10.9-6z" />
                <path fill="#EA4335" d="M16.1 9.2L5.2 3.1c-.7-.4-1.3-.3-1.6 0l9.3 9.3 3.2-3.2z" />
              </svg>
              <span className="text-[14px] font-medium text-[#5f6368]">Google Play</span>
            </div>
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Close update prompt"
              className="p-1.5 -mr-1.5 rounded-full text-[#5f6368] hover:bg-slate-100 active:scale-95 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          <h2 className="text-[20px] font-semibold tracking-tight text-[#202124]">
            Update available
          </h2>
          <p className="mt-1.5 text-[13px] text-[#5f6368] leading-snug">
            To use the latest features and fixes, download the newest version.
          </p>

          {/* App identity row */}
          <div className="mt-4 flex items-center gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-[#DCE6EB] border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
              <img
                src="/assets/aistudio/truck-logo_7ce24bc3.png"
                alt="SmartRun: Order Management"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover scale-[1.18]"
              />
            </div>
            <div className="min-w-0">
              <p className="text-[15px] font-medium text-[#202124] truncate">
                SmartRun: Order Management{details.versionName ? ` v${details.versionName}` : ''}
              </p>
              <p className="text-[12px] text-[#5f6368]">
                Warehouse Operations{details.sizeLabel ? ` · ${details.sizeLabel}` : ''}
              </p>
            </div>
          </div>

          {/* Expandable What's new section */}
          <button
            type="button"
            onClick={() => setWhatsNewExpanded((v) => !v)}
            className="mt-4 w-full flex items-center justify-between py-2 text-left border-t border-slate-100 cursor-pointer"
          >
            <div>
              <p className="text-[14px] font-medium text-[#202124]">What&apos;s new</p>
              {details.updatedDate && (
                <p className="text-[11px] text-[#5f6368]">Updated on {details.updatedDate}</p>
              )}
            </div>
            {whatsNewExpanded ? (
              <ChevronUp className="w-4.5 h-4.5 text-[#5f6368]" />
            ) : (
              <ChevronDown className="w-4.5 h-4.5 text-[#5f6368]" />
            )}
          </button>

          {whatsNewExpanded && (
            <p className="pb-2 text-[12px] text-[#5f6368] leading-relaxed">
              {details.whatsNew ||
                'Performance improvements, faster order alerts, and bug fixes.'}
            </p>
          )}

          {/* Action buttons */}
          <div className="mt-4 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={handleMoreInfo}
              className="h-10 rounded-full border border-[#dadce0] bg-white hover:bg-slate-50 text-[#01875f] text-[14px] font-medium transition active:scale-[0.98] cursor-pointer"
            >
              More info
            </button>
            <button
              type="button"
              onClick={handleUpdate}
              className="h-10 rounded-full bg-[#01875f] hover:bg-[#017350] text-white text-[14px] font-medium transition active:scale-[0.98] cursor-pointer"
            >
              Update
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Stage 2a: Quiet downloading bar above bottom navbar
  if (stage === 'downloading') {
    const pct = Math.max(0, Math.min(100, Math.round(details.progress ?? 0)));
    return (
      <div
        role="status"
        aria-live="polite"
        className="fixed bottom-[64px] inset-x-3 z-[90] max-w-md mx-auto bg-[#202124] text-white rounded-md shadow-lg px-4 py-3 flex items-center justify-between gap-3"
      >
        <span className="text-[13px] truncate">Downloading update… {pct > 0 ? `${pct}%` : ''}</span>
        <div className="w-20 h-1 rounded-full bg-white/20 overflow-hidden shrink-0">
          <div
            className="h-full bg-[#34A853] transition-all duration-200"
            style={{ width: `${Math.max(12, pct)}%` }}
          />
        </div>
      </div>
    );
  }

  // Stage 2b: "SmartRun just downloaded an update — Reload" snackbar (middle phone in reference)
  if (stage === 'downloaded') {
    return (
      <div
        role="alert"
        aria-live="assertive"
        className="fixed bottom-[64px] inset-x-3 z-[90] max-w-md mx-auto bg-[#202124] text-white rounded-md shadow-lg px-4 py-3 flex items-center justify-between gap-3"
      >
        <span className="text-[13px] leading-snug">
          SmartRun: Order Management just downloaded an update
        </span>
        <button
          type="button"
          onClick={handleReloadToInstall}
          className="text-[13px] font-semibold text-[#5BB974] hover:text-[#81C995] shrink-0 px-2 py-1 active:scale-95 transition cursor-pointer"
        >
          Reload
        </button>
      </div>
    );
  }

  // Stage 3: Full-screen "Installing…" view (right phone in reference)
  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Installing update"
      className="fixed inset-0 z-[130] bg-white flex flex-col items-center justify-between px-8 py-12 pt-safe pb-safe"
    >
      {/* Top Play icon dots accent */}
      <div className="pt-14 flex items-center justify-center">
        <div className="grid grid-cols-2 gap-3.5" aria-hidden="true">
          <span className="w-3.5 h-3.5 rounded-full bg-[#4285F4] animate-pulse" />
          <span className="w-3.5 h-3.5 rounded-full bg-[#EA4335] animate-pulse [animation-delay:150ms]" />
          <span className="w-3.5 h-3.5 rounded-full bg-[#34A853] animate-pulse [animation-delay:300ms]" />
          <span className="w-3.5 h-3.5 rounded-full bg-[#FBBC04] animate-pulse [animation-delay:450ms]" />
        </div>
      </div>

      {/* Center SmartRun app row & Installing bar */}
      <div className="w-full max-w-xs space-y-5">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-[#DCE6EB] border border-slate-200 overflow-hidden shrink-0 flex items-center justify-center">
            <img
              src="/assets/aistudio/truck-logo_7ce24bc3.png"
              alt="SmartRun: Order Management"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover scale-[1.18]"
            />
          </div>
          <span className="text-[16px] font-medium text-[#202124]">SmartRun: Order Management</span>
        </div>

        <div className="space-y-2">
          <p className="text-[13px] text-[#5f6368]">Installing…</p>
          <div className="h-1 w-full rounded-full bg-[#E6F4EA] overflow-hidden">
            <div className="h-full w-1/2 rounded-full bg-[#01875f] sr-progress-shimmer" />
          </div>
        </div>
      </div>

      {/* Bottom Google Play attribution */}
      <div className="flex items-center gap-2 pb-2">
        <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
          <path fill="#4285F4" d="M3.6 2.4c-.3.3-.5.8-.5 1.4v16.4c0 .6.2 1.1.5 1.4l.1.1 9.2-9.2v-.2L3.7 2.3l-.1.1z" />
          <path fill="#34A853" d="M16 15.6l-3.1-3.1v-.2L16 9.2l.1.1 3.6 2.1c1 .6 1 1.6 0 2.1L16.1 15.6 16 15.6z" />
          <path fill="#FBBC04" d="M16.1 15.6L12.9 12.4 3.6 21.6c.3.4.9.4 1.6 0l10.9-6z" />
          <path fill="#EA4335" d="M16.1 9.2L5.2 3.1c-.7-.4-1.3-.3-1.6 0l9.3 9.3 3.2-3.2z" />
        </svg>
        <span className="text-[15px] font-medium text-[#5f6368]">Google Play</span>
      </div>
    </div>
  );
};
