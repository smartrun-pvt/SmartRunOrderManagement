import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ChevronLeft,
  Check,
  Printer,
  Smartphone,
} from 'lucide-react';

export const SettingsPage: React.FC = () => {
  const navigate = useNavigate();

  const [printFormat, setPrintFormat] = useState(() => {
    try {
      return localStorage.getItem('smartrun_print_format') || 'thermal';
    } catch {
      return 'thermal';
    }
  });

  const [autoPrintSlip, setAutoPrintSlip] = useState(() => {
    try {
      return localStorage.getItem('smartrun_auto_print') === 'true';
    } catch {
      return false;
    }
  });

  const [compactDensity, setCompactDensity] = useState(() => {
    try {
      return localStorage.getItem('smartrun_compact_density') === 'true';
    } catch {
      return false;
    }
  });

  const [screenWakeLock, setScreenWakeLock] = useState(() => {
    try {
      return localStorage.getItem('smartrun_wake_lock') === 'true';
    } catch {
      return false;
    }
  });

  const [saveToast, setSaveToast] = useState(false);

  const showSaveNotice = () => {
    setSaveToast(true);
    setTimeout(() => setSaveToast(false), 2000);
  };

  const handleSetPrintFormat = (val: string) => {
    setPrintFormat(val);
    try {
      localStorage.setItem('smartrun_print_format', val);
    } catch {
      // ignore
    }
    showSaveNotice();
  };

  const handleToggleAutoPrint = (val: boolean) => {
    setAutoPrintSlip(val);
    try {
      localStorage.setItem('smartrun_auto_print', String(val));
    } catch {
      // ignore
    }
    showSaveNotice();
  };

  const handleToggleCompact = (val: boolean) => {
    setCompactDensity(val);
    try {
      localStorage.setItem('smartrun_compact_density', String(val));
    } catch {
      // ignore
    }
    showSaveNotice();
  };

  const handleToggleWakeLock = async (val: boolean) => {
    setScreenWakeLock(val);
    try {
      localStorage.setItem('smartrun_wake_lock', String(val));
      if (val && 'wakeLock' in navigator) {
        try {
          await (navigator as any).wakeLock.request('screen');
        } catch {
          // ignore
        }
      }
    } catch {
      // ignore
    }
    showSaveNotice();
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 pb-20 sm:pb-24">
      {/* Top Navbar with tailless back arrow and Setting heading */}
      <div className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 shadow-2xs px-4 sm:px-6 lg:px-8 pt-safe-header pb-3">
        <div className="max-w-5xl mx-auto flex items-center gap-2.5">
          <button
            id="settings-back-btn"
            type="button"
            onClick={() => navigate('/profile')}
            className="p-1.5 -ml-1.5 rounded-full hover:bg-slate-100 active:scale-90 transition cursor-pointer text-slate-700 shrink-0"
            aria-label="Back to Profile"
          >
            <ChevronLeft className="w-6 h-6 stroke-[2.2]" />
          </button>
          <h1 className="text-base sm:text-lg lg:text-xl font-bold text-slate-900 leading-tight">
            Setting
          </h1>
        </div>
      </div>

      {/* Responsive Settings Grid for mobile, tablet, and desktop */}
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-5 items-start">
          {/* Card 1: Screen & View */}
          <div
            id="setting-section-screen"
            className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden"
          >
            <div className="p-3.5 sm:p-4 bg-slate-50/80 border-b border-slate-100 flex items-center gap-2.5">
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-teal-100 text-teal-700 flex items-center justify-center shrink-0">
                <Smartphone className="w-4 h-4" />
              </div>
              <h2 className="font-bold text-slate-900 text-sm sm:text-base">Screen & View</h2>
            </div>

            <div className="p-4 sm:p-5 space-y-3.5">
              {/* Keep Screen Awake */}
              <div className="flex items-center justify-between gap-4">
                <span className="font-medium text-slate-800 text-sm">
                  Keep Screen Awake
                </span>
                <button
                  type="button"
                  onClick={() => handleToggleWakeLock(!screenWakeLock)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                    screenWakeLock ? 'bg-teal-600' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition duration-200 ease-in-out ${
                      screenWakeLock ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>

              {/* Compact List Density */}
              <div className="flex items-center justify-between gap-4 pt-3 border-t border-slate-100">
                <span className="font-medium text-slate-800 text-sm">
                  Compact Orders View
                </span>
                <button
                  type="button"
                  onClick={() => handleToggleCompact(!compactDensity)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                    compactDensity ? 'bg-teal-600' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition duration-200 ease-in-out ${
                      compactDensity ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>
          </div>

          {/* Card 2: Printing */}
          <div
            id="setting-section-print"
            className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden"
          >
            <div className="p-3.5 sm:p-4 bg-slate-50/80 border-b border-slate-100 flex items-center gap-2.5">
              <div className="w-7 h-7 sm:w-8 sm:h-8 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
                <Printer className="w-4 h-4" />
              </div>
              <h2 className="font-bold text-slate-900 text-sm sm:text-base">Printing</h2>
            </div>

            <div className="p-4 sm:p-5 space-y-3.5">
              {/* Paper Format */}
              <div className="flex items-center justify-between gap-4">
                <span className="font-medium text-slate-800 text-sm">
                  Packing Slip Format
                </span>
                <select
                  value={printFormat}
                  onChange={(e) => handleSetPrintFormat(e.target.value)}
                  className="px-3 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 cursor-pointer shrink-0"
                >
                  <option value="thermal">Thermal 80mm</option>
                  <option value="a4">Standard A4</option>
                </select>
              </div>

              {/* Auto Print */}
              <div className="flex items-center justify-between gap-4 pt-3 border-t border-slate-100">
                <span className="font-medium text-slate-800 text-sm">
                  Auto-Print on Acceptance
                </span>
                <button
                  type="button"
                  onClick={() => handleToggleAutoPrint(!autoPrintSlip)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                    autoPrintSlip ? 'bg-amber-500' : 'bg-slate-300'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition duration-200 ease-in-out ${
                      autoPrintSlip ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Floating Save Notice */}
      {saveToast && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white text-xs px-4 py-2 rounded-full shadow-lg flex items-center gap-1.5 animate-in fade-in zoom-in-95">
          <Check className="w-3.5 h-3.5 text-emerald-400" />
          <span>Saved</span>
        </div>
      )}
    </div>
  );
};
