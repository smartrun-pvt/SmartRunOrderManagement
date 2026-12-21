import React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';

interface ConfigErrorScreenProps {
  missingVars: string[];
}

export const ConfigErrorScreen: React.FC<ConfigErrorScreenProps> = ({ missingVars }) => {
  return (
    <main className="min-h-screen bg-[#fdfdfc] flex flex-col items-center justify-center p-6 pt-safe pb-safe text-[#1a1a18]">
      <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-5 shadow-xs">
        <div className="w-12 h-12 rounded-full bg-amber-50 border border-amber-200 flex items-center justify-center mx-auto">
          <AlertCircle className="w-6 h-6 text-amber-600" />
        </div>

        <div className="space-y-2">
          <h1 className="font-serif-display text-2xl font-semibold text-slate-900 tracking-tight">
            Configuration Required
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            SmartRun: Order Management could not connect to the backend because required environment variables are missing.
          </p>
        </div>

        {missingVars.length > 0 && (
          <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3.5 text-left space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Missing variables
            </p>
            <ul className="space-y-1">
              {missingVars.map((name) => (
                <li
                  key={name}
                  className="font-mono-code text-xs font-medium text-slate-800 break-all"
                >
                  {name}
                </li>
              ))}
            </ul>
          </div>
        )}

        <p className="text-xs text-slate-500 leading-relaxed">
          For web, add these variables in your hosting settings and redeploy. For Android builds, add them to <span className="font-mono-code">.env.local</span>, run <span className="font-mono-code">npm run cap:sync</span>, and rebuild the app.
        </p>

        <button
          type="button"
          onClick={() => window.location.reload()}
          className="w-full min-h-[44px] bg-slate-900 hover:bg-slate-800 text-white py-2.5 px-4 rounded-xl text-sm font-semibold transition cursor-pointer flex items-center justify-center gap-2 active:scale-[0.98]"
        >
          <RefreshCw className="w-4 h-4" />
          <span>Retry</span>
        </button>
      </div>
    </main>
  );
};
