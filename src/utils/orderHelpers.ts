import type { AdminRole, Order } from '../types';

export type OrderSearchQuery =
  | { kind: 'empty' }
  | { kind: 'short_id'; value: string }
  | { kind: 'uuid'; value: string }
  | { kind: 'text'; value: string };

const SHORT_ID_REGEX = /^#?[0-9a-f]{8}$/i;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_ADMIN_ROLES: readonly AdminRole[] = ['warehouse', 'admin', 'super_admin'];

/**
 * Strips PostgREST filter-breaking characters, quotes, backslashes, and control chars from user search input.
 */
export function sanitizeSearchTerm(raw: string | null | undefined): string {
  if (!raw || typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, '')
    .replace(/[,()%*\\"']/g, '')
    .trim()
    .slice(0, 120);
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
 * Removes all admin session/PII localStorage keys (`gr_admin_*`, `gr_order_*`, and
 * `smartrun_account_deletion_requests`) so shared warehouse devices never leak data across accounts.
 */
export function clearAdminLocalStorage(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const keysToRemove: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (
        key &&
        (key.startsWith('gr_admin_') ||
          key.startsWith('gr_order_') ||
          key === 'smartrun_account_deletion_requests')
      ) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((key) => window.localStorage.removeItem(key));
  } catch (err) {
    console.warn('[orderHelpers] Failed to clear admin localStorage keys:', err);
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

export type OrderQueueTab = 'to-pack' | 'on-the-way' | 'completed' | 'cancelled';

const CANCELLED_ORDER_STATUSES = new Set([
  'cancelled',
  'canceled',
  'rejected',
  'failed',
]);

const COMPLETED_ORDER_STATUSES = new Set(['delivered', 'completed']);

export const TERMINAL_ORDER_STATUSES: readonly string[] = [
  'delivered',
  'completed',
  'cancelled',
  'canceled',
  'rejected',
  'failed',
];

const TERMINAL_ORDER_STATUS_SET = new Set(TERMINAL_ORDER_STATUSES);

/**
 * Returns true for active (non-terminal) order statuses, including null/blank/new statuses
 * so newly inserted orders are never accidentally hidden from the To Pack queue.
 */
export function isActiveOrderStatus(status: string | null | undefined): boolean {
  const norm = (status || '').toLowerCase().trim();
  if (!norm) return true;
  return !TERMINAL_ORDER_STATUS_SET.has(norm);
}

/**
 * Merges paginated order pages by ID, updating existing entries in place and appending new ones.
 */
export function mergeUniqueOrdersById(existing: Order[], incoming: Order[]): Order[] {
  if (existing.length === 0) return incoming.slice();
  if (incoming.length === 0) return existing.slice();

  const incomingMap = new Map<string, Order>();
  for (const order of incoming) {
    incomingMap.set(order.id, order);
  }

  const seen = new Set<string>();
  const merged: Order[] = [];

  for (const order of existing) {
    const next = incomingMap.get(order.id);
    merged.push(next ?? order);
    seen.add(order.id);
  }

  for (const order of incoming) {
    if (!seen.has(order.id)) {
      merged.push(order);
    }
  }

  return merged;
}

const PRE_PICKUP_ORDER_STATUSES = new Set([
  'pending',
  'confirmed',
  'placed',
  'packing',
  'in_packing',
]);

const IN_TRANSIT_DELIVERY_STATUSES = new Set([
  'in_transit',
  'picked_up',
  'out_for_delivery',
  'near_destination',
]);

const SHIPPED_ORDER_STATUSES = new Set([
  'shipped',
  'dispatched',
  'out_for_delivery',
  'on-the-way',
]);

/**
 * Strictly determines whether an order belongs on the "On The Way" tab.
 *
 * Contract — DO NOT merge packing, packed, ready, unassigned, or pre-pickup orders here.
 * Returns true ONLY when ALL of the following hold:
 * 1. Neither the order nor the delivery is cancelled, failed, or delivered.
 * 2. The order is past pre-pickup stages (not pending/confirmed/placed/packing/in_packing).
 * 3. A rider is assigned (`delivery.delivery_partner_id` or `delivery.delivery_partner.id`).
 * 4. The rider has picked up the order and is actively shipping it to the customer:
 *    - `delivery.status` is `in_transit` (or raw `picked_up` / `out_for_delivery` / `near_destination`), OR
 *    - `delivery.picked_up_at` is set and `order.status` is `shipped` / `dispatched` / `out_for_delivery` / `on-the-way`.
 */
export function isOrderOnTheWay(
  order: Pick<Order, 'status' | 'delivery'> | { status?: string | null; delivery?: Order['delivery'] }
): boolean {
  const orderStatus = (order.status || '').toLowerCase().trim();
  if (
    CANCELLED_ORDER_STATUSES.has(orderStatus) ||
    COMPLETED_ORDER_STATUSES.has(orderStatus) ||
    PRE_PICKUP_ORDER_STATUSES.has(orderStatus)
  ) {
    return false;
  }

  const delivery = order.delivery;
  if (!delivery) return false;

  const deliveryStatus = (delivery.status || '').toLowerCase().trim();
  if (
    deliveryStatus === 'unassigned' ||
    deliveryStatus === 'delivered' ||
    deliveryStatus === 'failed'
  ) {
    return false;
  }

  const hasAssignedRider = Boolean(
    (typeof delivery.delivery_partner_id === 'string' &&
      delivery.delivery_partner_id.trim().length > 0) ||
      (typeof delivery.delivery_partner?.id === 'string' &&
        delivery.delivery_partner.id.trim().length > 0)
  );
  if (!hasAssignedRider) {
    return false;
  }

  if (IN_TRANSIT_DELIVERY_STATUSES.has(deliveryStatus)) {
    return true;
  }

  const hasPickedUpAt = Boolean(
    typeof delivery.picked_up_at === 'string' && delivery.picked_up_at.trim().length > 0
  );
  return hasPickedUpAt && SHIPPED_ORDER_STATUSES.has(orderStatus);
}

/**
 * Classifies an order into its strict queue/history tab so "On The Way" only shows
 * orders that have an assigned rider who has picked up and is delivering to the customer.
 */
export function classifyOrderTab(
  order: Pick<Order, 'status' | 'delivery'> | { status?: string | null; delivery?: Order['delivery'] }
): OrderQueueTab {
  const orderStatus = (order.status || '').toLowerCase().trim();
  const deliveryStatus = (order.delivery?.status || '').toLowerCase().trim();

  if (CANCELLED_ORDER_STATUSES.has(orderStatus) || deliveryStatus === 'failed') {
    return 'cancelled';
  }
  if (COMPLETED_ORDER_STATUSES.has(orderStatus) || deliveryStatus === 'delivered') {
    return 'completed';
  }
  if (isOrderOnTheWay(order)) {
    return 'on-the-way';
  }
  return 'to-pack';
}

/**
 * Matches an order against a free-text search query across order ID / short ID,
 * customer name/phone, address/city/state/pincode, item names/SKUs, and assigned rider.
 */
export function matchesOrderSearchQuery(
  order: Partial<Order> & { items?: any[]; customer_name?: string | null },
  rawQuery: string | null | undefined
): boolean {
  const q = typeof rawQuery === 'string' ? rawQuery.trim().slice(0, 120).toLowerCase() : '';
  if (!q) return true;

  const qNoHash = q.replace(/^#+/, '').trim();
  const id = (order.id || '').toLowerCase();
  const shortId = (order.short_id || order.id?.slice(0, 8) || '').toLowerCase();

  if (qNoHash && (id.includes(qNoHash) || shortId.includes(qNoHash))) {
    return true;
  }

  const fields = [
    order.recipient_name,
    order.customer_name,
    order.recipient_phone,
    order.city,
    order.state,
    order.pincode,
    order.address_line1,
    order.address_line2,
    order.delivery?.delivery_partner?.name,
    order.delivery?.delivery_partner?.phone,
    order.delivery?.delivery_partner?.current_hub,
  ];

  for (const value of fields) {
    if (typeof value === 'string' && value.toLowerCase().includes(q)) {
      return true;
    }
  }

  const rawItems =
    Array.isArray(order.order_items) && order.order_items.length > 0
      ? order.order_items
      : Array.isArray(order.items)
      ? order.items
      : [];

  for (const item of rawItems) {
    const name = item?.product_name || item?.name || '';
    const sku = item?.sku || '';
    const brand = item?.brand || '';
    if (
      String(name).toLowerCase().includes(q) ||
      String(sku).toLowerCase().includes(q) ||
      String(brand).toLowerCase().includes(q)
    ) {
      return true;
    }
  }

  return false;
}

export type OrderFilterOption =
  | 'all'
  | 'paid'
  | 'cod'
  | 'pending_review'
  | 'packing'
  | 'packed'
  | 'today'
  | 'last7'
  | 'refund_pending'
  | 'refunded';

/**
 * Checks whether an order was paid online based on payment_status and payment_method.
 */
export function isPaidOnlineOrder(
  order: Pick<Order, 'payment_status' | 'payment_method'> | { payment_status?: string | null; payment_method?: string | null }
): boolean {
  const pStatus = (order.payment_status || '').toLowerCase().trim();
  const pMethod = (order.payment_method || '').toLowerCase().trim();
  if (
    pStatus === 'paid' ||
    pStatus === 'paid online' ||
    pStatus === 'completed' ||
    pStatus === 'success'
  ) {
    return true;
  }
  return Boolean(
    pMethod &&
      !pMethod.includes('cod') &&
      !pMethod.includes('cash') &&
      pStatus !== 'pending' &&
      pStatus !== 'unpaid' &&
      pStatus !== 'failed'
  );
}

/**
 * Filters an order against the active navbar dropdown filter option.
 */
export function matchesOrderFilter(
  order: Partial<Order>,
  filter: OrderFilterOption,
  referenceTimestamp?: string | null,
  nowMs: number = Date.now()
): boolean {
  if (filter === 'all') return true;

  const status = (order.status || '').toLowerCase().trim();
  const refundStatus = (order.refund_status || '').toLowerCase().trim();

  if (filter === 'paid') {
    return isPaidOnlineOrder(order);
  }
  if (filter === 'cod') {
    return !isPaidOnlineOrder(order);
  }
  if (filter === 'pending_review') {
    return !status || status === 'pending' || status === 'confirmed' || status === 'placed';
  }
  if (filter === 'packing') {
    return status === 'packing' || status === 'in_packing';
  }
  if (filter === 'packed') {
    return status === 'packed' || status === 'ready';
  }
  if (filter === 'refund_pending') {
    return refundStatus === 'pending';
  }
  if (filter === 'refunded') {
    return refundStatus === 'completed';
  }

  const ts = referenceTimestamp ?? order.placed_at ?? order.updated_at;
  if (!ts) return false;
  const orderTime = new Date(ts).getTime();
  if (Number.isNaN(orderTime)) return false;

  if (filter === 'today') {
    const now = new Date(nowMs);
    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    ).getTime();
    return orderTime >= startOfToday;
  }

  if (filter === 'last7') {
    return orderTime >= nowMs - 7 * 24 * 60 * 60 * 1000;
  }

  return true;
}
