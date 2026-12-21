import React, { useEffect } from 'react';

interface AppSplashScreenProps {
  message?: string;
  fadingOut?: boolean;
  onSkip?: () => void;
}

/**
 * Single unified SmartRun animated launch & loading-bar screen in dark green
 * (#0B3423) and cool grey (#E5E7EB / #D1D5DB / #9CA3AF). Uses compositor-only
 * transforms/opacity so it stays smooth at 60fps on Android WebView.
 */
export const AppSplashScreen: React.FC<AppSplashScreenProps> = ({
  message = 'Orders & Dispatch Hub',
  fadingOut = false,
  onSkip,
}) => {
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const meta = document.querySelector('meta[name="theme-color"]');
    const previousColor = meta?.getAttribute('content') || '#0B3423';
    if (meta) {
      meta.setAttribute('content', '#0B3423');
    }
    return () => {
      if (meta) {
        meta.setAttribute('content', previousColor);
      }
    };
  }, []);

  useEffect(() => {
    if (!onSkip || typeof window === 'undefined') return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' || event.key === 'Enter' || event.key === ' ') {
        onSkip();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onSkip]);

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="SmartRun: Order Management is loading"
      onClick={onSkip}
      className={`fixed inset-0 z-[100] h-[100dvh] w-full overflow-hidden bg-[#0B3423] select-none flex flex-col items-center justify-center px-6 pt-safe pb-safe transition-[opacity,transform] duration-300 ease-out ${
        fadingOut ? 'opacity-0 sr-splash-exit pointer-events-none' : 'opacity-100'
      } ${onSkip ? 'cursor-pointer' : ''}`}
    >
      {/* Dynamic diagonal dark green & cool grey geometric backdrop */}
      <svg
        aria-hidden="true"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="absolute inset-0 h-full w-full pointer-events-none"
      >
        <defs>
          <pattern id="sr-splash-grid-gg" width="8" height="8" patternUnits="userSpaceOnUse">
            <path
              d="M 8 0 L 0 0 0 8"
              fill="none"
              stroke="rgba(229,231,235,0.06)"
              strokeWidth="0.25"
            />
          </pattern>
        </defs>
        <rect x="0" y="0" width="100" height="100" fill="url(#sr-splash-grid-gg)" />

        {/* Upper-left layered cool grey diagonal bands */}
        <polygon points="0,0 56,0 0,44" fill="#E5E7EB" fillOpacity="0.14" />
        <polygon points="0,20 34,0 44,0 0,34" fill="#D1D5DB" fillOpacity="0.24" />
        <polygon points="0,44 28,22 18,38 0,52" fill="#9CA3AF" fillOpacity="0.18" />

        {/* Lower-right layered grey corner ribbons */}
        <polygon points="100,56 100,100 62,100" fill="#9CA3AF" fillOpacity="0.24" />
        <polygon points="100,74 100,100 76,100" fill="#E5E7EB" fillOpacity="0.18" />
      </svg>

      {/* Center hero lockup */}
      <div className="relative z-10 flex flex-col items-center text-center max-w-sm w-full">
        {/* Emblem with pulse rings, speed streaks, and moving road lane */}
        <div className="relative flex flex-col items-center mb-6">
          <div className="relative flex items-center justify-center">
            <span
              aria-hidden="true"
              className="sr-pulse-ring absolute w-24 h-24 sm:w-28 sm:h-28 rounded-[30px] border border-[#E5E7EB]/45 pointer-events-none"
            />
            <span
              aria-hidden="true"
              className="sr-pulse-ring sr-pulse-ring-delay absolute w-24 h-24 sm:w-28 sm:h-28 rounded-[30px] border border-[#9CA3AF]/45 pointer-events-none"
            />

            <span
              aria-hidden="true"
              className="sr-speed-bar absolute -left-10 top-6 h-1.5 w-9 rounded-full bg-[#9CA3AF]"
            />
            <span
              aria-hidden="true"
              className="sr-speed-bar sr-speed-bar-delay absolute -left-6 top-12 h-1.5 w-7 rounded-full bg-[#E5E7EB]"
            />

            <div className="sr-truck-enter relative w-24 h-24 sm:w-28 sm:h-28 rounded-[28px] bg-[#DCE6EB] border-[3px] border-[#D1D5DB] shadow-[0_18px_48px_rgba(0,0,0,0.42)] overflow-hidden flex items-center justify-center">
              <img
                src="/assets/aistudio/truck-logo_7ce24bc3.png"
                alt="SmartRun: Order Management logo"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover scale-[1.18]"
              />
            </div>
          </div>

          {/* Animated dashed road strip under the truck */}
          <div
            aria-hidden="true"
            className="mt-3.5 h-[3px] w-28 overflow-hidden rounded-full bg-[#E5E7EB]/12"
          >
            <div className="sr-road-lane flex items-center gap-3 w-48">
              <span className="h-[3px] w-5 shrink-0 rounded-full bg-[#9CA3AF]/75" />
              <span className="h-[3px] w-5 shrink-0 rounded-full bg-[#E5E7EB]/75" />
              <span className="h-[3px] w-5 shrink-0 rounded-full bg-[#9CA3AF]/75" />
              <span className="h-[3px] w-5 shrink-0 rounded-full bg-[#E5E7EB]/75" />
              <span className="h-[3px] w-5 shrink-0 rounded-full bg-[#9CA3AF]/75" />
              <span className="h-[3px] w-5 shrink-0 rounded-full bg-[#E5E7EB]/75" />
            </div>
          </div>
        </div>

        {/* Brand wordmark */}
        <h1 className="sr-fade-up font-baloo font-extrabold text-[40px] sm:text-[48px] leading-none tracking-tight text-[#E5E7EB]">
          Smart<span className="text-[#9CA3AF]">Run</span>
        </h1>

        <p className="sr-fade-up sr-fade-up-delay mt-2.5 text-sm sm:text-[15px] font-medium tracking-wide text-[#D1D5DB]">
          {message}
        </p>

        {/* Two-layer loading bar with shimmer sweep */}
        <div
          aria-hidden="true"
          className="relative mt-8 h-1.5 w-44 rounded-full bg-[#E5E7EB]/20 overflow-hidden"
        >
          <div
            className={`relative h-full w-full origin-left rounded-full overflow-hidden bg-gradient-to-r from-[#9CA3AF] to-[#E5E7EB] transition-transform duration-200 ${
              fadingOut ? 'scale-x-100' : 'sr-progress-fill'
            }`}
          >
            <span className="sr-progress-shimmer absolute inset-y-0 left-0 w-1/2 bg-gradient-to-r from-transparent via-white/75 to-transparent" />
          </div>
        </div>
      </div>

      {/* Quiet bottom brand attribution */}
      <footer className="absolute bottom-0 inset-x-0 z-10 pb-safe px-6 text-center pointer-events-none">
        <p className="pb-4 text-[12px] font-medium text-[#D1D5DB]/85">
          Warehouse &amp; Express Fulfillment
        </p>
      </footer>
    </div>
  );
};
