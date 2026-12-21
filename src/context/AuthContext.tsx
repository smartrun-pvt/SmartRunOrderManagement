import React, { createContext, useContext, useEffect, useState, useRef, useCallback } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { supabase } from '../lib/supabaseClient';
import { AdminCheck, AdminRole } from '../types';
import { checkAdminMembership } from '../utils/adminAuth';
import { clearAdminLocalStorage, isPrivilegedRole } from '../utils/orderHelpers';
import { getRegisteredPushToken, setRegisteredPushToken } from '../utils/pushTokenStore';

const ALLOWED_GOOGLE_AUTH_ORIGIN = 'https://order.smartrun.in';
const NATIVE_OAUTH_REDIRECT_URL = 'com.smartrun.hub://login-callback';

interface AuthContextType {
  user: any | null;
  email: string | null;
  isAdmin: boolean;
  role: AdminRole | null;
  canManageAdminActions: boolean;
  adminCheck: AdminCheck | null;
  verificationError: string | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<{ success: boolean; error?: string }>;
  loginWithGoogle: () => Promise<{ success: boolean; error?: string }>;
  sendMagicLink: (email: string) => Promise<{ success: boolean; error?: string }>;
  logout: () => Promise<void>;
  retryAdminCheck: () => Promise<AdminCheck>;
  checkAdminStatus: () => Promise<AdminCheck>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<any | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [role, setRole] = useState<AdminRole | null>(null);
  const [adminCheck, setAdminCheck] = useState<AdminCheck | null>(null);
  const [verificationError, setVerificationError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(true);

  // Stale check & unmount protection
  const seqRef = useRef<number>(0);
  const isMountedRef = useRef<boolean>(true);
  const verifiedUserIdRef = useRef<string | null>(null);
  const handledOAuthUrlRef = useRef<string | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  /**
   * Performs an admin membership check via public.admin_users table.
   * Enforces race-condition protection so older async responses never overwrite newer state.
   */
  const performAdminCheck = useCallback(
    async (userId: string, options?: { silent?: boolean }): Promise<AdminCheck> => {
      const currentSeq = ++seqRef.current;
      const isSilent = Boolean(options?.silent && verifiedUserIdRef.current === userId);

      if (!isSilent) {
        setLoading(true);
      }

      const result = await checkAdminMembership(userId);

      // Stale check / unmount protection: ignore if a newer check was triggered or component unmounted
      if (!isMountedRef.current || seqRef.current !== currentSeq) {
        return result;
      }

      setAdminCheck(result);

      if (result.kind === 'admin') {
        verifiedUserIdRef.current = userId;
        setIsAdmin(true);
        setRole(result.role);
        setVerificationError(null);
        setLoading(false);
      } else if (result.kind === 'not_admin') {
        console.warn('[AuthContext] User is confirmed non-admin. Signing out.');
        verifiedUserIdRef.current = null;
        setIsAdmin(false);
        setRole(null);
        setUser(null);
        setEmail(null);
        setVerificationError('This account does not have admin access.');
        setLoading(false);
        await supabase.auth.signOut();
        clearAdminLocalStorage();
      } else if (result.kind === 'error') {
        if (isSilent) {
          console.warn('[AuthContext] Background admin check error (keeping active view):', result.message);
          return result;
        }
        console.warn('[AuthContext] Admin verification error (retaining session for retry):', result.message);
        setIsAdmin(false);
        setRole(null);
        setVerificationError(result.message);
        setLoading(false);
      }

      return result;
    },
    []
  );

  const handleSession = useCallback(
    async (session: any, options?: { silent?: boolean }) => {
      if (!session?.user) {
        seqRef.current++;
        verifiedUserIdRef.current = null;
        setUser(null);
        setEmail(null);
        setIsAdmin(false);
        setRole(null);
        setAdminCheck(null);
        setVerificationError(null);
        setLoading(false);
        return;
      }

      setUser(session.user);
      setEmail(session.user.email ?? null);

      await performAdminCheck(session.user.id, options);
    },
    [performAdminCheck]
  );

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (isMountedRef.current) {
        const isSameVerifiedUser =
          Boolean(session?.user?.id) && verifiedUserIdRef.current === session.user.id;
        handleSession(session, { silent: isSameVerifiedUser });
      }
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event, session) => {
      if (!isMountedRef.current) return;

      if (event === 'TOKEN_REFRESHED') {
        handleSession(session, { silent: true });
      } else if (event === 'SIGNED_IN') {
        const isSameVerifiedUser =
          Boolean(session?.user?.id) && verifiedUserIdRef.current === session.user.id;
        handleSession(session, { silent: isSameVerifiedUser });
      } else if (event === 'SIGNED_OUT') {
        handleSession(null);
      } else if (session?.user) {
        setUser(session.user);
        setEmail(session.user.email ?? null);
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [handleSession]);

  // Handle native Android OAuth deep link callback (com.smartrun.hub://login-callback)
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    let disposed = false;
    let removeListener: (() => Promise<void>) | null = null;

    const processOAuthDeepLink = async (rawUrl: string) => {
      if (!rawUrl || !rawUrl.startsWith(NATIVE_OAUTH_REDIRECT_URL)) return;
      if (handledOAuthUrlRef.current === rawUrl) return;
      handledOAuthUrlRef.current = rawUrl;

      try {
        await Browser.close();
      } catch {
        // Browser tab may already be closed
      }

      try {
        const parsed = new URL(rawUrl);
        const hashParams = new URLSearchParams(parsed.hash.startsWith('#') ? parsed.hash.slice(1) : parsed.hash);
        const queryParams = parsed.searchParams;

        const oauthError =
          queryParams.get('error_description') ||
          hashParams.get('error_description') ||
          queryParams.get('error') ||
          hashParams.get('error');

        if (oauthError) {
          if (isMountedRef.current && !disposed) {
            setVerificationError(decodeURIComponent(oauthError.replace(/\+/g, ' ')));
            setLoading(false);
          }
          return;
        }

        const code = queryParams.get('code');
        if (code) {
          const { error } = await supabase.auth.exchangeCodeForSession(code);
          if (error && isMountedRef.current && !disposed) {
            setVerificationError(error.message || 'Google sign-in could not be completed.');
            setLoading(false);
          }
          return;
        }

        const accessToken = hashParams.get('access_token');
        const refreshToken = hashParams.get('refresh_token');
        if (accessToken && refreshToken) {
          const { error } = await supabase.auth.setSession({
            access_token: accessToken,
            refresh_token: refreshToken,
          });
          if (error && isMountedRef.current && !disposed) {
            setVerificationError(error.message || 'Google sign-in could not be completed.');
            setLoading(false);
          }
        }
      } catch (err: any) {
        if (isMountedRef.current && !disposed) {
          setVerificationError(err?.message || 'Failed to complete Google sign-in.');
          setLoading(false);
        }
      }
    };

    CapacitorApp.addListener('appUrlOpen', ({ url }) => {
      void processOAuthDeepLink(url);
    })
      .then((handle) => {
        if (disposed) {
          void handle.remove();
        } else {
          removeListener = () => handle.remove();
        }
      })
      .catch(() => {});

    // Handle cold launch via OAuth deep link
    CapacitorApp.getLaunchUrl()
      .then((launch) => {
        if (launch?.url && !disposed) {
          void processOAuthDeepLink(launch.url);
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

  const retryAdminCheck = useCallback(async (): Promise<AdminCheck> => {
    let targetUserId = user?.id;
    if (!targetUserId) {
      const { data } = await supabase.auth.getUser();
      targetUserId = data.user?.id;
      if (data.user) {
        setUser(data.user);
        setEmail(data.user.email ?? null);
      }
    }

    if (!targetUserId) {
      setVerificationError('No active session found. Please sign in.');
      setLoading(false);
      return { kind: 'not_admin' };
    }

    return performAdminCheck(targetUserId);
  }, [user?.id, performAdminCheck]);

  const login = async (emailInput: string, passwordInput: string) => {
    try {
      setLoading(true);
      setVerificationError(null);

      const { data, error } = await supabase.auth.signInWithPassword({
        email: emailInput.trim(),
        password: passwordInput,
      });

      if (error) {
        setLoading(false);
        return { success: false, error: error.message || 'Invalid login credentials' };
      }

      if (!data.user) {
        setLoading(false);
        return { success: false, error: 'User could not be authenticated.' };
      }

      setUser(data.user);
      setEmail(data.user.email ?? null);

      const checkResult = await performAdminCheck(data.user.id);

      if (checkResult.kind === 'admin') {
        return { success: true };
      }

      if (checkResult.kind === 'not_admin') {
        return {
          success: false,
          error: 'This account does not have admin access.',
        };
      }

      return {
        success: false,
        error: `Verification error: ${checkResult.message}. Please retry.`,
      };
    } catch (err: any) {
      setLoading(false);
      return {
        success: false,
        error: err.message || 'An unexpected error occurred during sign in.',
      };
    }
  };

  const loginWithGoogle = async () => {
    try {
      setVerificationError(null);

      // Native Android APK: open Google OAuth in Chrome Custom Tab (required by Google
      // because embedded WebViews block OAuth) and return via deep link.
      if (Capacitor.isNativePlatform()) {
        const { data, error } = await supabase.auth.signInWithOAuth({
          provider: 'google',
          options: {
            redirectTo: NATIVE_OAUTH_REDIRECT_URL,
            skipBrowserRedirect: true,
          },
        });

        if (error) {
          return {
            success: false,
            error: error.message || 'Failed to sign in with Google.',
          };
        }

        if (!data?.url) {
          return {
            success: false,
            error: 'Could not start Google sign-in. Please try again.',
          };
        }

        await Browser.open({ url: data.url });
        return { success: true };
      }

      // Web browser: restrict Google OAuth strictly to the production web origin
      const currentOrigin = typeof window !== 'undefined' ? window.location.origin : '';
      if (currentOrigin !== ALLOWED_GOOGLE_AUTH_ORIGIN) {
        return {
          success: false,
          error: `Google sign-in is only allowed on ${ALLOWED_GOOGLE_AUTH_ORIGIN}.`,
        };
      }

      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${ALLOWED_GOOGLE_AUTH_ORIGIN}/`,
        },
      });

      if (error) {
        return {
          success: false,
          error: error.message || 'Failed to sign in with Google.',
        };
      }

      return { success: true };
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'An unexpected error occurred during Google sign in.',
      };
    }
  };

  const sendMagicLink = async (emailInput: string) => {
    try {
      const redirectUrl = typeof window !== 'undefined' ? `${window.location.origin}/` : undefined;
      const { error } = await supabase.auth.signInWithOtp({
        email: emailInput.trim(),
        options: {
          emailRedirectTo: redirectUrl,
        },
      });

      if (error) {
        return { success: false, error: error.message || 'Failed to send magic link.' };
      }

      return { success: true };
    } catch (err: any) {
      return {
        success: false,
        error: err.message || 'An unexpected error occurred while sending magic link.',
      };
    }
  };

  const logout = async () => {
    seqRef.current++;
    verifiedUserIdRef.current = null;
    const token = getRegisteredPushToken();
    try {
      if (token) {
        const { error: unregisterErr } = await supabase.rpc('unregister_push_token', {
          p_token: token,
        });
        if (unregisterErr) {
          console.warn('[AuthContext] unregister_push_token error:', unregisterErr.message);
        }
        setRegisteredPushToken(null);
      }
      await supabase.auth.signOut();
    } catch (err) {
      console.error('Logout error:', err);
    } finally {
      clearAdminLocalStorage();
      setUser(null);
      setEmail(null);
      setIsAdmin(false);
      setRole(null);
      setAdminCheck(null);
      setVerificationError(null);
      setLoading(false);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        email,
        isAdmin,
        role,
        canManageAdminActions: isPrivilegedRole(role),
        adminCheck,
        verificationError,
        loading,
        login,
        loginWithGoogle,
        sendMagicLink,
        logout,
        retryAdminCheck,
        checkAdminStatus: retryAdminCheck,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
