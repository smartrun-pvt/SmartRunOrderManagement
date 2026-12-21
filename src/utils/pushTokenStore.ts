const PUSH_TOKEN_STORAGE_KEY = 'smartrun_fcm_token_v1';

let currentPushToken: string | null = null;

function readStoredToken(): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(PUSH_TOKEN_STORAGE_KEY);
    return raw ? raw.trim() || null : null;
  } catch {
    return null;
  }
}

export function setRegisteredPushToken(token: string | null): void {
  const normalized = token ? token.trim() || null : null;
  currentPushToken = normalized;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (normalized) {
        window.localStorage.setItem(PUSH_TOKEN_STORAGE_KEY, normalized);
      } else {
        window.localStorage.removeItem(PUSH_TOKEN_STORAGE_KEY);
      }
    }
  } catch {
    // Ignore storage errors in restricted WebViews
  }
}

export function getRegisteredPushToken(): string | null {
  if (currentPushToken) return currentPushToken;
  currentPushToken = readStoredToken();
  return currentPushToken;
}
