/**
 * Shared pure security & input-validation helpers.
 * Zero runtime dependencies so they work identically in browser, WebView, and Node unit tests.
 */

const ORDER_ID_REGEX = /^[A-Za-z0-9_-]{1,64}$/;
const CONTROL_CHAR_REGEX = /[\u0000-\u001F\u007F]/;
const CONTROL_CHARS_GLOBAL_REGEX = /[\u0000-\u001F\u007F]+/g;
const DANGEROUS_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Strips ASCII control characters from display/notification strings.
 */
export function stripControlChars(value: string | null | undefined, maxLength = 200): string {
  if (!value || typeof value !== 'string') return '';
  return value.replace(CONTROL_CHARS_GLOBAL_REGEX, ' ').trim().slice(0, maxLength);
}

/**
 * Validates that an order ID contains only safe URL/filter characters (no traversal, spaces, or injection).
 */
export function isValidOrderId(id: string | null | undefined): id is string {
  if (!id || typeof id !== 'string') return false;
  if (CONTROL_CHAR_REGEX.test(id)) return false;
  const trimmed = id.trim();
  return ORDER_ID_REGEX.test(trimmed);
}

/**
 * Builds a safe internal `/orders/<id>` route path, falling back to `/orders` for invalid IDs.
 */
export function buildSafeOrderPath(id: string | null | undefined): string {
  if (!isValidOrderId(id)) return '/orders';
  return `/orders/${id.trim()}`;
}

/**
 * Validates that a client-side redirect target is strictly a single-slash same-origin relative path.
 * Blocks protocol-relative URLs (`//evil.com`), backslashes (`/\evil.com`), schemes, and control chars.
 */
export function isSafeRedirectPath(path: string | null | undefined): path is string {
  if (!path || typeof path !== 'string') return false;
  if (!path.startsWith('/') || path.startsWith('//')) return false;
  if (path.includes('\\') || CONTROL_CHAR_REGEX.test(path)) return false;
  return true;
}

/**
 * Validates image/avatar URLs. Allows only `https://` URLs or single-slash relative paths `/...`.
 * Rejects `http://` (plaintext downgrade), `//evil.com` (protocol-relative), `javascript:`, `data:`, `vbscript:`,
 * backslashes, and control characters.
 */
export function isSafeImageUrl(url?: string | null): url is string {
  if (!url || typeof url !== 'string') return false;
  if (CONTROL_CHAR_REGEX.test(url) || url.includes('\\')) return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 2048) return false;

  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//');
  }

  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && Boolean(parsed.hostname) && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

/**
 * Sanitizes a phone number for `tel:` and `sms:` links, allowing only digits and an optional leading `+`.
 */
export function sanitizePhone(phone?: string | null): string {
  if (!phone || typeof phone !== 'string') return '';
  const hasLeadingPlus = phone.trim().startsWith('+');
  const digits = phone.replace(/\D/g, '').slice(0, 18);
  if (!digits) return '';
  return hasLeadingPlus ? `+${digits}` : digits;
}

/**
 * Strictly validates a custom-scheme native OAuth callback URL to prevent prefix/subdomain spoofing
 * such as `com.smartrun.hub://login-callback.evil.com` or `com.smartrun.hub://login-callback@evil.com`.
 */
export function isValidOAuthCallbackUrl(
  rawUrl: string | null | undefined,
  expectedScheme = 'com.smartrun.hub',
  expectedHost = 'login-callback'
): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  if (CONTROL_CHAR_REGEX.test(rawUrl)) return false;
  try {
    const parsed = new URL(rawUrl);
    const normalizedScheme = `${expectedScheme.replace(/:$/, '').toLowerCase()}:`;
    if (parsed.protocol.toLowerCase() !== normalizedScheme) return false;
    if (parsed.hostname.toLowerCase() !== expectedHost.toLowerCase()) return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.port) return false;
    return parsed.pathname === '' || parsed.pathname === '/';
  } catch {
    return false;
  }
}

/**
 * Validates that a web redirect URL stays on the exact allowed origin (or localhost over http/https during local dev).
 */
export function resolveSafeAuthRedirectUrl(
  currentOrigin: string | null | undefined,
  allowedProductionOrigin: string,
  path = '/'
): string | undefined {
  const safePath = isSafeRedirectPath(path) ? path : '/';
  if (!currentOrigin || typeof currentOrigin !== 'string') return undefined;
  try {
    const parsed = new URL(currentOrigin);
    if (parsed.origin === allowedProductionOrigin) {
      return `${allowedProductionOrigin}${safePath}`;
    }
    if (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return `${parsed.origin}${safePath}`;
    }
  } catch {
    return undefined;
  }
  return `${allowedProductionOrigin}${safePath}`;
}

/**
 * Parses a JSON string safely into a plain object, stripping prototype-pollution keys.
 */
export function safeJsonParseObject(raw: string | null | undefined): Record<string, unknown> {
  if (!raw || typeof raw !== 'string') return {};
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {};
    }
    const clean: Record<string, unknown> = {};
    for (const key of Object.keys(parsed)) {
      if (DANGEROUS_KEYS.has(key)) continue;
      clean[key] = (parsed as Record<string, unknown>)[key];
    }
    return clean;
  } catch {
    return {};
  }
}

/**
 * Parses a JSON string safely into a boolean map (used for item packing checklists).
 */
export function safeJsonParseBooleanMap(raw: string | null | undefined): Record<string, boolean> {
  const obj = safeJsonParseObject(raw);
  const result: Record<string, boolean> = {};
  for (const key of Object.keys(obj)) {
    if (typeof obj[key] === 'boolean' && key.length <= 128) {
      result[key] = obj[key] as boolean;
    }
  }
  return result;
}

/**
 * Clamps a numeric pagination parameter to a safe finite integer range.
 */
export function clampInteger(value: unknown, min: number, max: number, fallback: number): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(num)));
}

/**
 * Validates that a date string parses cleanly into a real calendar Date before calling `.toISOString()`.
 */
export function parseSafeDate(value: string | null | undefined): Date | null {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 64) return null;
  const d = new Date(trimmed);
  if (Number.isNaN(d.getTime())) return null;
  // Reject wildly out-of-range years
  const year = d.getUTCFullYear();
  if (year < 2000 || year > 2100) return null;
  return d;
}

/**
 * Parses a JSON string into a capped array (max length enforced to protect localStorage).
 */
export function safeJsonParseArray(raw: string | null | undefined, maxItems = 10): unknown[] {
  if (!raw || typeof raw !== 'string') return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(-Math.max(1, maxItems));
  } catch {
    return [];
  }
}
