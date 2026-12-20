import type { AdminRole } from '../types';

export type OrderSearchQuery =
  | { kind: 'empty' }
  | { kind: 'short_id'; value: string }
  | { kind: 'uuid'; value: string }
  | { kind: 'text'; value: string };

const SHORT_ID_REGEX = /^#?[0-9a-f]{8}$/i;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_ADMIN_ROLES: readonly AdminRole[] = ['warehouse', 'admin', 'super_admin'];

/**
 * Strips PostgREST filter-breaking characters (commas, parens, %, *) from user search input.
 */
export function sanitizeSearchTerm(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw.replace(/[,()%*]/g, '').trim();
}

/**
 * Classifies an order search string so UUID columns are never queried with ilike.
 */
export function classifyOrderSearch(raw: string | null | undefined): OrderSearchQuery {
  const cleaned = sanitizeSearchTerm(raw);
  if (!cleaned) {
    return { kind: 'empty' };
  }

  if (UUID_REGEX.test(cleaned)) {
    return { kind: 'uuid', value: cleaned.toLowerCase() };
  }

  if (SHORT_ID_REGEX.test(cleaned)) {
    const normalized = cleaned.replace(/^#/, '').toUpperCase();
    return { kind: 'short_id', value: normalized };
  }

  return { kind: 'text', value: cleaned };
}

/**
 * Normalizes a database role string into one of the supported AdminRole values.
 * Defaults to the least-privileged 'warehouse' role if unknown or missing.
 */
export function normalizeAdminRole(role: string | null | undefined): AdminRole {
  const norm = (role || '').trim().toLowerCase();
  if (VALID_ADMIN_ROLES.includes(norm as AdminRole)) {
    return norm as AdminRole;
  }
  return 'warehouse';
}

/**
 * Returns true only for roles allowed to cancel orders, refund, manage riders, or edit products.
 */
export function isPrivilegedRole(role: AdminRole | null | undefined): boolean {
  return role === 'admin' || role === 'super_admin';
}

/**
 * Checks whether an error looks like a role/permission/RLS rejection from Supabase/Postgres.
 */
export function isPermissionError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const e = err as { code?: string; message?: string; details?: string; status?: number };
  const code = String(e.code || '').toUpperCase();
  const msg = `${e.message || ''} ${e.details || ''}`.toLowerCase();
  return (
    code === '42501' ||
    e.status === 403 ||
    msg.includes('permission denied') ||
    msg.includes('not allowed') ||
    msg.includes('not authorized') ||
    msg.includes('unauthorized') ||
    msg.includes('forbidden') ||
    msg.includes('insufficient privilege') ||
    msg.includes('row-level security') ||
    msg.includes('only admin') ||
    msg.includes('admin role required')
  );
}

/**
 * Formats an unknown error into a clear user-facing message, normalizing permission rejections.
 */
export function formatErrorMessage(err: unknown, fallback = 'Operation failed'): string {
  if (isPermissionError(err)) {
    const rawMsg =
      err && typeof err === 'object' && 'message' in err && typeof (err as any).message === 'string'
        ? (err as any).message.trim()
        : '';
    return rawMsg ? `Not allowed: ${rawMsg}` : 'Not allowed';
  }
  if (err instanceof Error && err.message.trim()) {
    return err.message.trim();
  }
  if (err && typeof err === 'object' && 'message' in err && typeof (err as any).message === 'string') {
    const msg = (err as any).message.trim();
    if (msg) return msg;
  }
  if (typeof err === 'string' && err.trim()) {
    return err.trim();
  }
  return fallback;
}

/**
 * Detects whether the browser is currently offline.
 */
export function isBrowserOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

/**
 * Removes all localStorage keys starting with `gr_admin_`.
 */
export function clearAdminLocalStorage(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith('gr_admin_')) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((key) => window.localStorage.removeItem(key));
  } catch (err) {
    console.warn('[orderHelpers] Failed to clear gr_admin_ localStorage keys:', err);
  }
}

/**
 * Formats an optional metric number in minutes, displaying '-' when no data exists.
 */
export function formatMinutesOrDash(minutes: number | null | undefined): string {
  if (minutes === null || minutes === undefined || Number.isNaN(minutes)) {
    return '-';
  }
  return `${minutes}m`;
}
