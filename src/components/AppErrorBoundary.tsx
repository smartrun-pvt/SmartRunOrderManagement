import React from 'react';
import { AlertCircle, Home, RefreshCw } from 'lucide-react';

interface AppErrorBoundaryProps {
  children: React.ReactNode;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class AppErrorBoundary extends React.Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  declare readonly props: Readonly<AppErrorBoundaryProps>;

  state: AppErrorBoundaryState = { hasError: false, errorMessage: '' };

  static getDerivedStateFromError(error: unknown): AppErrorBoundaryState {
    const raw =
      error instanceof Error && error.message.trim()
        ? error.message.trim()
        : 'An unexpected error occurred while loading the app.';
    return {
      hasError: true,
      errorMessage: raw.slice(0, 240),
    };
  }

  componentDidCatch(error: unknown): void {
    console.error('[AppErrorBoundary] Uncaught render error:', error);
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleGoHome = () => {
    window.location.assign('/');
  };

  render() {
    if (this.state.hasError) {
      return (
        <main className="min-h-screen bg-[#fdfdfc] flex flex-col items-center justify-center p-6 text-[#1a1a18]">
          <div className="max-w-md w-full bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-5 shadow-xs">
            <div className="w-12 h-12 rounded-full bg-rose-50 border border-rose-200 flex items-center justify-center mx-auto">
              <AlertCircle className="w-6 h-6 text-rose-600" />
            </div>

            <div className="space-y-2">
              <h1 className="font-serif-display text-2xl font-semibold text-slate-900 tracking-tight">
                Something went wrong
              </h1>
              <p className="text-sm text-slate-600 leading-relaxed">
                {this.state.errorMessage}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5 pt-1">
              <button
                type="button"
                onClick={this.handleGoHome}
                className="min-h-[44px] px-3 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-semibold transition cursor-pointer flex items-center justify-center gap-1.5"
              >
                <Home className="w-4 h-4" />
                <span>Home</span>
              </button>
              <button
                type="button"
                onClick={this.handleReload}
                className="min-h-[44px] px-3 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold transition cursor-pointer flex items-center justify-center gap-1.5"
              >
                <RefreshCw className="w-4 h-4" />
                <span>Reload</span>
              </button>
            </div>
          </div>
        </main>
      );
    }

    return this.props.children;
  }
}
