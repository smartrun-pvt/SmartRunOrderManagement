import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';
import { useAuth } from '../context/AuthContext';
import { supabase } from '../lib/supabaseClient';
import { isSafeRedirectPath, resolveSafeAuthRedirectUrl } from '../utils/securityHelpers';
import {
  AlertCircle,
  CheckCircle2,
  Copyright,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
} from 'lucide-react';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const LoginPage: React.FC = () => {
  const [step, setStep] = useState<'email' | 'password'>('email');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [resetLoading, setResetLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [isInputFocused, setIsInputFocused] = useState(false);
  const [isKeyboardOpen, setIsKeyboardOpen] = useState(false);
  const [viewportMetrics, setViewportMetrics] = useState<{
    height: number | null;
    offsetTop: number;
    isLandscape: boolean;
  }>({ height: null, offsetTop: 0, isLandscape: false });

  const mainSheetRef = useRef<HTMLElement | null>(null);
  const emailInputRef = useRef<HTMLInputElement | null>(null);
  const passwordInputRef = useRef<HTMLInputElement | null>(null);
  const blurTimerRef = useRef<number | null>(null);
  const baseViewportRef = useRef<{ width: number; height: number } | null>(null);

  const { login, loginWithGoogle, retryAdminCheck, verificationError, isAdmin } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const rawFromState = (location.state as { from?: { pathname?: string; search?: string } } | null)
    ?.from;
  const candidateFrom = `${rawFromState?.pathname || ''}${rawFromState?.search || ''}`;
  const from = isSafeRedirectPath(candidateFrom) ? candidateFrom : '/';

  // Navigate if already verified admin
  useEffect(() => {
    if (isAdmin) {
      navigate(from, { replace: true });
    }
  }, [isAdmin, navigate, from]);

  // Sync context verification error
  useEffect(() => {
    if (verificationError) {
      setErrorMessage(verificationError);
    }
  }, [verificationError]);

  // Blend Android / mobile browser status bar with top yellow hero header
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const meta = document.querySelector('meta[name="theme-color"]');
    const previousColor = meta?.getAttribute('content') || '#0f172a';
    if (meta) {
      meta.setAttribute('content', '#FFD100');
    }
    return () => {
      if (meta) {
        meta.setAttribute('content', previousColor);
      }
    };
  }, []);

  // Track exact visual viewport height & offset for iOS Safari, Android Chrome, and Android WebView
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const vv = window.visualViewport;
    if (!vv) return;

    const updateMetrics = () => {
      // Ignore pinch-zoom resizes so zooming does not falsely lift the sheet
      if (typeof vv.scale === 'number' && vv.scale > 1.05) {
        return;
      }

      const current = baseViewportRef.current;
      const isLandscape = window.innerWidth > window.innerHeight;

      // Reset baseline on orientation change or meaningful width change
      if (!current || Math.abs(vv.width - current.width) > 80 || vv.height > current.height) {
        baseViewportRef.current = { width: vv.width, height: vv.height };
        setIsKeyboardOpen(false);
        setViewportMetrics({ height: null, offsetTop: 0, isLandscape });
        return;
      }

      const heightDrop = current.height - vv.height;
      const keyboardVisible = heightDrop > 110;
      setIsKeyboardOpen(keyboardVisible);
      setViewportMetrics({
        height: keyboardVisible ? Math.round(vv.height) : null,
        offsetTop: keyboardVisible ? Math.max(0, Math.round(vv.offsetTop)) : 0,
        isLandscape,
      });
    };

    baseViewportRef.current = { width: vv.width, height: vv.height };
    setViewportMetrics({
      height: null,
      offsetTop: 0,
      isLandscape: window.innerWidth > window.innerHeight,
    });

    vv.addEventListener('resize', updateMetrics);
    vv.addEventListener('scroll', updateMetrics);
    window.addEventListener('orientationchange', updateMetrics);
    return () => {
      vv.removeEventListener('resize', updateMetrics);
      vv.removeEventListener('scroll', updateMetrics);
      window.removeEventListener('orientationchange', updateMetrics);
    };
  }, []);

  // Reset OAuth loading state if browser restores the login page from bfcache (e.g. Back button)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        setGoogleLoading(false);
        setSubmitting(false);
        setResetLoading(false);
      }
    };
    window.addEventListener('pageshow', handlePageShow);
    return () => {
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, []);

  // Reset Google loading spinner if user closes the Chrome Custom Tab without signing in
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    let disposed = false;
    let removeListener: (() => Promise<void>) | null = null;

    Browser.addListener('browserFinished', () => {
      if (!disposed) {
        setGoogleLoading(false);
      }
    })
      .then((handle) => {
        if (disposed) {
          void handle.remove();
        } else {
          removeListener = () => handle.remove();
        }
      })
      .catch(() => {});

    return () => {
      disposed = true;
      if (removeListener) {
        void removeListener();
      }
    };
  }, []);

  // Cleanup pending blur timer on unmount
  useEffect(() => {
    return () => {
      if (blurTimerRef.current !== null && typeof window !== 'undefined') {
        window.clearTimeout(blurTimerRef.current);
      }
    };
  }, []);

  const shouldLiftSheet = isInputFocused || isKeyboardOpen;
  const isCompactLandscape = viewportMetrics.isLandscape && (viewportMetrics.height ?? (typeof window !== 'undefined' ? window.innerHeight : 900)) <= 540;

  // Keep the focused input smoothly visible inside the sheet when typing
  useEffect(() => {
    if (shouldLiftSheet && mainSheetRef.current) {
      const target = step === 'password' ? passwordInputRef.current : emailInputRef.current;
      if (target) {
        target.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      }
    }
  }, [shouldLiftSheet, step]);

  // Ensure inline error/info alerts scroll into view when triggered from lower controls (e.g. Google button)
  useEffect(() => {
    if ((errorMessage || infoMessage) && mainSheetRef.current) {
      mainSheetRef.current.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [errorMessage, infoMessage]);

  const handleInputFocus = useCallback(() => {
    if (blurTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(blurTimerRef.current);
      blurTimerRef.current = null;
    }
    setIsInputFocused(true);
  }, []);

  const handleInputBlur = useCallback(() => {
    if (typeof window === 'undefined') {
      setIsInputFocused(false);
      return;
    }
    blurTimerRef.current = window.setTimeout(() => {
      setIsInputFocused(false);
      blurTimerRef.current = null;
    }, 160);
  }, []);

  const normalizedEmail = email.trim().toLowerCase();
  const isEmailValid = EMAIL_REGEX.test(normalizedEmail);
  const hasPassword = password.length > 0;
  const isBusy = submitting || googleLoading || resetLoading;

  const submitCurrentStep = useCallback(async () => {
    if (isBusy) return;
    setErrorMessage(null);
    setInfoMessage(null);

    if (step === 'email') {
      if (!normalizedEmail || !isEmailValid) {
        setErrorMessage('Please enter a valid email address.');
        return;
      }
      setStep('password');
      if (typeof window !== 'undefined') {
        window.requestAnimationFrame(() => {
          passwordInputRef.current?.focus();
        });
      }
      return;
    }

    if (!password) {
      setErrorMessage('Please enter your password.');
      return;
    }

    setSubmitting(true);
    try {
      const result = await login(normalizedEmail, password);
      if (result.success) {
        navigate(from, { replace: true });
      } else {
        setErrorMessage(result.error || 'Invalid email or password. Please check your credentials.');
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'An error occurred during sign in.');
    } finally {
      setSubmitting(false);
    }
  }, [isBusy, step, normalizedEmail, isEmailValid, password, login, navigate, from]);

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void submitCurrentStep();
  };

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void submitCurrentStep();
    }
  };

  const handleBackToEmail = () => {
    if (isBusy) return;
    setStep('email');
    setPassword('');
    setShowPassword(false);
    setInfoMessage(null);
    if (!verificationError) {
      setErrorMessage(null);
    }
    if (typeof window !== 'undefined') {
      window.requestAnimationFrame(() => {
        emailInputRef.current?.focus();
      });
    }
  };

  const handleForgotPassword = async () => {
    if (isBusy) return;
    setErrorMessage(null);
    setInfoMessage(null);

    if (!normalizedEmail || !isEmailValid) {
      setStep('email');
      setErrorMessage('Please enter a valid email address first.');
      return;
    }

    setResetLoading(true);
    try {
      const redirectTo =
        typeof window !== 'undefined'
          ? resolveSafeAuthRedirectUrl(window.location.origin, 'https://order.smartrun.in', '/login')
          : undefined;
      const { error } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
        redirectTo,
      });
      if (error) {
        setErrorMessage(error.message || 'Unable to send reset link. Please try again.');
      } else {
        setInfoMessage('If an account exists for this email, a password reset link has been sent.');
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Unable to send reset link. Please try again.');
    } finally {
      setResetLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    if (isBusy) return;
    setErrorMessage(null);
    setInfoMessage(null);
    setGoogleLoading(true);
    try {
      const result = await loginWithGoogle();
      if (!result.success) {
        if (!result.cancelled) {
          setErrorMessage(result.error || 'Failed to sign in with Google.');
        }
        setGoogleLoading(false);
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to sign in with Google.');
      setGoogleLoading(false);
    }
  };

  const handleRetryVerification = async () => {
    if (isBusy) return;
    setSubmitting(true);
    setErrorMessage(null);
    try {
      const result = await retryAdminCheck();
      if (result.kind === 'admin') {
        navigate(from, { replace: true });
      } else if (result.kind === 'not_admin') {
        setErrorMessage('This account does not have admin permissions.');
      } else {
        setErrorMessage(`Verification error: ${result.message}`);
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Failed to re-verify permissions.');
    } finally {
      setSubmitting(false);
    }
  };

  const isMobileViewport = typeof window !== 'undefined' ? window.innerWidth < 1024 : true;
  const rootStyle: React.CSSProperties | undefined =
    isMobileViewport && isKeyboardOpen && viewportMetrics.height
      ? {
          height: `${viewportMetrics.height}px`,
          transform: viewportMetrics.offsetTop > 0 ? `translateY(${viewportMetrics.offsetTop}px)` : undefined,
        }
      : undefined;

  return (
    <div
      style={rootStyle}
      className="relative h-[100dvh] w-full overflow-hidden flex flex-col lg:flex-row bg-[#FFD100] lg:bg-white font-sans antialiased text-slate-900"
    >
      {/* Desktop Diagonal Yellow Backdrop */}
      <svg
        aria-hidden="true"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="hidden lg:block absolute inset-0 h-full w-full pointer-events-none select-none z-0"
      >
        <polygon points="0,0 56,0 38,100 0,100" fill="#FFD100" />
      </svg>

      {/* Fixed Top Brand Hero (Phone: 50% at rest; when keyboard opens, fills remaining top space so form rests comfortably above keyboard) / Left Brand Panel (Desktop) */}
      <header
        className={`relative z-10 lg:shrink-0 lg:w-[46%] lg:h-full bg-[#FFD100] lg:bg-transparent pt-safe flex items-center justify-center px-5 lg:py-8 lg:pl-10 lg:pr-6 transition-[height,padding,flex] duration-250 ease-out ${
          isCompactLandscape
            ? 'shrink-0 h-[104px] py-2 lg:h-full lg:py-4'
            : shouldLiftSheet
            ? 'flex-1 min-h-[108px] py-4 lg:flex-none lg:min-h-0'
            : 'shrink-0 h-1/2 py-6'
        }`}
      >
        <div
          className={`flex items-center justify-center gap-3.5 sm:gap-4 max-w-full origin-center transition-transform duration-250 ease-out ${
            isCompactLandscape
              ? 'scale-[0.86] lg:scale-100'
              : shouldLiftSheet
              ? 'scale-[0.94] lg:scale-100'
              : 'scale-100'
          }`}
        >
          {/* Rounded Logo Badge with SmartRun Truck Logo */}
          <div
            id="brand-logo-badge"
            className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-[#DCE6EB] border-[2.5px] border-white shadow-[0_8px_22px_rgba(11,52,35,0.22)] overflow-hidden flex items-center justify-center shrink-0"
          >
            <img
              src="/assets/aistudio/truck-logo_7ce24bc3.png"
              alt="SmartRun logo"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover scale-[1.18]"
            />
          </div>

          {/* Brand Heading with Baloo Font (no background glow) */}
          <div className="min-w-0">
            <h1 className="font-baloo font-extrabold text-[#0B1120] text-[24px] sm:text-[32px] lg:text-[30px] xl:text-[36px] leading-[1.06] tracking-tight">
              <span className="block">SmartRun:</span>
              <span className="block">Order Management</span>
            </h1>
          </div>
        </div>
      </header>

      {/* Scrollable White Sheet (Phone: hugs keyboard cleanly when typing so inputs sit just above keyboard, hidden scrollbar) / Right White Panel (Desktop) */}
      <main
        ref={mainSheetRef}
        className={`relative z-20 lg:flex-1 lg:h-full lg:w-[54%] lg:max-h-none bg-white rounded-t-[28px] lg:rounded-none overflow-y-auto overscroll-contain no-scrollbar flex flex-col shadow-[0_-6px_28px_rgba(11,17,32,0.08)] lg:shadow-none ${
          shouldLiftSheet && !isCompactLandscape
            ? 'shrink-0 max-h-[calc(100%-108px)]'
            : 'flex-1 min-h-0'
        }`}
      >
        <div
          className={`w-full max-w-[420px] mx-auto px-6 sm:px-8 lg:my-auto ${
            shouldLiftSheet && !isCompactLandscape
              ? 'pt-5 pb-5'
              : 'pt-6 sm:pt-8 pb-5'
          }`}
        >
          {/* Inline Error Alert */}
          {errorMessage && (
            <div
              id="login-error-alert"
              role="alert"
              className="mb-6 p-3.5 bg-rose-50 border border-rose-200 text-rose-900 text-xs sm:text-sm rounded-xl flex flex-col gap-2"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                <div className="leading-snug flex-1 break-words">{errorMessage}</div>
              </div>
              {verificationError && (
                <button
                  type="button"
                  onClick={handleRetryVerification}
                  disabled={isBusy}
                  className="self-start inline-flex items-center gap-1.5 px-2.5 py-1 bg-rose-100 hover:bg-rose-200 text-rose-900 border border-rose-300 font-mono-code text-[11px] uppercase tracking-wider rounded-md transition cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw className={`w-3 h-3 ${submitting ? 'animate-spin' : ''}`} />
                  <span>Retry</span>
                </button>
              )}
            </div>
          )}

          {/* Inline Success / Info Alert */}
          {infoMessage && (
            <div
              id="login-info-alert"
              role="status"
              className="mb-6 p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs sm:text-sm rounded-xl flex items-start gap-2"
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div className="leading-snug flex-1 break-words">{infoMessage}</div>
            </div>
          )}

          {/* Progressive Two-Step Email -> Password Login Form */}
          <form onSubmit={handleFormSubmit} className="space-y-5" noValidate>
            {step === 'email' ? (
              <div className="text-left">
                <label
                  htmlFor="email-input"
                  className="block text-[13px] font-semibold text-slate-800 mb-2.5"
                >
                  Email
                </label>
                <div className="flex items-center gap-3 pb-2.5 border-b border-slate-300 focus-within:border-slate-900 transition-colors">
                  <Mail className="w-[18px] h-[18px] text-slate-700 shrink-0" />
                  <input
                    ref={emailInputRef}
                    id="email-input"
                    type="email"
                    autoComplete="email"
                    inputMode="email"
                    enterKeyHint="next"
                    value={email}
                    onFocus={handleInputFocus}
                    onBlur={handleInputBlur}
                    onKeyDown={handleInputKeyDown}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (errorMessage && !verificationError) setErrorMessage(null);
                    }}
                    placeholder="Enter your email address"
                    className="w-full bg-transparent text-slate-900 placeholder:text-slate-400 text-[15px] font-medium outline-none"
                  />
                </div>
              </div>
            ) : (
              <div className="text-left">
                <label
                  htmlFor="password-input"
                  className="block text-[13px] font-semibold text-slate-800 mb-2.5"
                >
                  Password
                </label>
                <div className="flex items-center gap-3 pb-2.5 border-b border-slate-300 focus-within:border-slate-900 transition-colors">
                  <Lock className="w-[18px] h-[18px] text-slate-700 shrink-0" />
                  <input
                    ref={passwordInputRef}
                    id="password-input"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    enterKeyHint="go"
                    autoFocus
                    value={password}
                    onFocus={handleInputFocus}
                    onBlur={handleInputBlur}
                    onKeyDown={handleInputKeyDown}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      if (errorMessage && !verificationError) setErrorMessage(null);
                    }}
                    placeholder="Enter your password"
                    className="w-full bg-transparent text-slate-900 placeholder:text-slate-400 text-[15px] font-medium outline-none"
                  />
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="text-slate-400 hover:text-slate-700 p-0.5 transition cursor-pointer shrink-0"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <div className="mt-2.5 flex items-center justify-between gap-2">
                  <button
                    id="login-change-email-btn"
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={handleBackToEmail}
                    disabled={isBusy}
                    className="text-[12px] font-medium text-slate-500 hover:text-slate-900 no-underline transition cursor-pointer disabled:opacity-50"
                  >
                    Change Email
                  </button>
                  <button
                    id="login-forgot-password-btn"
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={handleForgotPassword}
                    disabled={isBusy}
                    className="text-[12px] font-medium text-slate-500 hover:text-slate-900 no-underline transition cursor-pointer disabled:opacity-50"
                  >
                    {resetLoading ? 'Sending...' : 'Forgot'}
                  </button>
                </div>
              </div>
            )}

            {/* Show Continue only once valid email is entered */}
            {step === 'email' && isEmailValid && (
              <button
                id="login-continue-btn"
                type="submit"
                disabled={isBusy}
                className="w-full h-12 rounded-xl bg-[#FFD100] hover:bg-[#f2c600] text-[#0B1120] font-semibold text-[15px] shadow-[0_4px_14px_rgba(255,209,0,0.35)] flex items-center justify-center gap-2 transition-all active:scale-[0.99] cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                <span>Continue</span>
              </button>
            )}

            {/* Show Sign In only once password is typed */}
            {step === 'password' && hasPassword && (
              <button
                id="login-email-btn"
                type="submit"
                disabled={isBusy}
                className="w-full h-12 rounded-xl bg-[#FFD100] hover:bg-[#f2c600] text-[#0B1120] font-semibold text-[15px] shadow-[0_4px_14px_rgba(255,209,0,0.35)] flex items-center justify-center gap-2 transition-all active:scale-[0.99] cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Signing In...</span>
                  </>
                ) : (
                  <span>Sign In</span>
                )}
              </button>
            )}
          </form>

          {/* Subtle Divider */}
          <div className="relative my-5">
            <div className="absolute inset-0 flex items-center" aria-hidden="true">
              <div className="w-full border-t border-slate-200" />
            </div>
            <div className="relative flex justify-center text-[11px] font-medium uppercase tracking-wider text-slate-400">
              <span className="bg-white px-3">or</span>
            </div>
          </div>

          {/* Google Sign-In Button */}
          <button
            id="google-login-btn"
            type="button"
            disabled={isBusy}
            onClick={handleGoogleLogin}
            className="w-full h-12 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-[14px] font-semibold shadow-2xs flex items-center justify-center gap-2.5 transition-all active:scale-[0.99] cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
          >
            {googleLoading ? (
              <Loader2 className="w-4 h-4 animate-spin text-slate-600" />
            ) : (
              <svg className="w-[18px] h-[18px] shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
            )}
            <span>{googleLoading ? 'Connecting to Google...' : 'Google'}</span>
          </button>

          {/* Simple Agreement Line (No Checkboxes / No Box) */}
          <p className="mt-5 text-center text-[12px] text-slate-500 leading-relaxed">
            By signing in, you agree to our{' '}
            <Link
              to="/privacy-policy"
              className="text-slate-900 font-semibold no-underline hover:text-slate-700"
            >
              Privacy Policy
            </Link>{' '}
            and{' '}
            <Link
              to="/terms-of-service"
              className="text-slate-900 font-semibold no-underline hover:text-slate-700"
            >
              Terms of Service
            </Link>
            .
          </p>
        </div>

        {/* Footer (hidden on mobile while keyboard is open so the input rests comfortably just above the keyboard) */}
        <footer
          className={`mt-auto pt-4 pb-safe px-6 text-center shrink-0 ${
            shouldLiftSheet && !isCompactLandscape ? 'hidden lg:block' : 'block'
          }`}
        >
          <div className="inline-flex items-center justify-center gap-1.5 text-[12px] text-slate-500 pb-2">
            <Copyright className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span>2026 SmartRun Material Pvt. Ltd.</span>
          </div>
        </footer>
      </main>
    </div>
  );
};
