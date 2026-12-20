import { supabase } from '../lib/supabaseClient';
import { withSkewRetry } from '../utils/supabaseHelper';
import {
  classifyOrderSearch,
  formatErrorMessage,
  isActiveOrderStatus,
  isBrowserOffline,
  TERMINAL_ORDER_STATUSES,
} from '../utils/orderHelpers';
import { Order, OrderItem, OrderFilters, OrderStatus, OrderDashboardStats } from '../types';
import { fetchAllAssignedDeliveries, fetchDeliveryByOrderId } from './deliveryService';

const OFFLINE_ORDERS_SNAPSHOT_KEY = 'gr_admin_offline_orders_snapshot_v1';

const ORDER_LIST_COLUMNS = [
  'id',
  'short_id',
  'user_id',
  'status',
  'total_amount',
  'subtotal',
  'pincode',
  'delivery_notes',
  'landmark',
  'gate_instructions',
  'payment_status',
  'payment_method',
  'placed_at',
  'updated_at',
  'packed_at',
  'shipped_at',
  'delivered_at',
  'cancelled_at',
  'cancel_reason',
  'refund_status',
  'refunded_at',
  'stock_restocked',
  'recipient_name',
  'recipient_phone',
  'address_line1',
  'address_line2',
  'city',
  'state',
  'coupon_code',
  'admin_notes',
].join(', ');

const ORDER_ITEM_COLUMNS =
  'id, order_id, product_id, product_name, quantity, price_at_purchase, product_image, brand, unit, sku, created_at';

function readOfflineSnapshot(): Order[] {
  if (typeof window === 'undefined' || !window.localStorage) return [];
  try {
    const raw = window.localStorage.getItem(OFFLINE_ORDERS_SNAPSHOT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Order[]) : [];
  } catch {
    return [];
  }
}

function saveOfflineSnapshot(orders: Order[]): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const existing = readOfflineSnapshot();
    const map = new Map<string, Order>();
    existing.forEach((o) => map.set(o.id, o));
    orders.forEach((o) => map.set(o.id, o));
    const merged = Array.from(map.values())
      .sort((a, b) => new Date(b.placed_at).getTime() - new Date(a.placed_at).getTime())
      .slice(0, 200);
    window.localStorage.setItem(OFFLINE_ORDERS_SNAPSHOT_KEY, JSON.stringify(merged));
  } catch {
    // Non-fatal quota error for read-only offline snapshot
  }
}

function isNetworkFailure(err: unknown): boolean {
  if (isBrowserOffline()) return true;
  if (!err || typeof err !== 'object') return false;
  const msg = String((err as any).message || '').toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('networkerror') ||
    msg.includes('network request failed') ||
    msg.includes('load failed')
  );
}

/**
 * Fetches a paginated, filtered, sorted list of orders strictly from Supabase.
 * Reading the stale offline snapshot is allowed ONLY when offline, flagged via `fromCache: true`.
 */
export async function fetchOrdersList(
  filters: Partial<OrderFilters> = {}
): Promise<{ orders: Order[]; totalCount: number; fromCache: boolean }> {
  const {
    status = 'all',
    statusIn,
    activeOnly = false,
    paymentStatus = 'all',
    paymentMethod = 'all',
    dateRange = 'all',
    customStartDate,
    customEndDate,
    searchQuery = '',
    sortBy = 'placed_at_desc',
    page = 1,
    pageSize = 25,
  } = filters;

  const getStatusVariants = (s: string) => {
    if (s === 'shipped') return ['shipped', 'dispatched', 'out_for_delivery'];
    if (s === 'packed') return ['packed', 'ready'];
    return [s];
  };

  if (isBrowserOffline()) {
    const cached = readOfflineSnapshot();
    const filtered = filterCachedOrdersOffline(cached, {
      status,
      statusIn,
      activeOnly,
      searchQuery,
    });
    return {
      orders: filtered,
      totalCount: filtered.length,
      fromCache: true,
    };
  }

  try {
    let query = supabase
      .from('orders')
      .select(ORDER_LIST_COLUMNS, { count: 'exact' });

    if (statusIn && statusIn.length > 0) {
      const variants = Array.from(new Set(statusIn.flatMap((s) => getStatusVariants(s))));
      query = query.in('status', variants);
    } else if (status !== 'all') {
      const variants = getStatusVariants(status);
      query = variants.length > 1 ? query.in('status', variants) : query.eq('status', variants[0]);
    } else if (activeOnly) {
      query = query.or(
        `status.is.null,status.not.in.(${TERMINAL_ORDER_STATUSES.join(',')})`
      );
    }

    if (paymentStatus !== 'all') {
      if (paymentStatus === 'paid') {
        query = query.in('payment_status', ['paid', 'completed', 'success']);
      } else if (paymentStatus === 'cod') {
        query = query.eq('payment_status', 'cod');
      } else if (paymentStatus === 'pending') {
        query = query.in('payment_status', ['pending', 'unpaid']);
      } else if (paymentStatus === 'failed') {
        query = query.eq('payment_status', 'failed');
      }
    }

    if (paymentMethod !== 'all') {
      query = query.ilike('payment_method', `%${paymentMethod}%`);
    }

    const now = new Date();
    if (dateRange === 'today') {
      const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate()).toISOString();
      query = query.gte('placed_at', startOfDay);
    } else if (dateRange === 'last7') {
      const d = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000).toISOString();
      query = query.gte('placed_at', d);
    } else if (dateRange === 'last30') {
      const d = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
      query = query.gte('placed_at', d);
    } else if (dateRange === 'custom') {
      if (customStartDate) query = query.gte('placed_at', new Date(customStartDate).toISOString());
      if (customEndDate) {
        const endD = new Date(customEndDate);
        endD.setHours(23, 59, 59, 999);
        query = query.lte('placed_at', endD.toISOString());
      }
    }

    // Safe search handling: never use id.ilike on UUID column
    const parsedSearch = classifyOrderSearch(searchQuery);
    if (parsedSearch.kind === 'uuid') {
      query = query.eq('id', parsedSearch.value);
    } else if (parsedSearch.kind === 'short_id') {
      query = query.eq('short_id', parsedSearch.value);
    } else if (parsedSearch.kind === 'text') {
      const term = parsedSearch.value;
      query = query.or(
        `recipient_name.ilike.%${term}%,recipient_phone.ilike.%${term}%,city.ilike.%${term}%,pincode.ilike.%${term}%`
      );
    }

    switch (sortBy) {
      case 'placed_at_asc':
        query = query.order('placed_at', { ascending: true });
        break;
      case 'total_desc':
        query = query.order('total_amount', { ascending: false });
        break;
      case 'total_asc':
        query = query.order('total_amount', { ascending: true });
        break;
      case 'status':
        query = query.order('status', { ascending: true }).order('placed_at', { ascending: false });
        break;
      case 'placed_at_desc':
      default:
        query = query.order('placed_at', { ascending: false });
        break;
    }

    const from = (page - 1) * pageSize;
    const to = from + pageSize - 1;
    query = query.range(from, to);

    const { data: ordersData, count, error } = await withSkewRetry(() => query, 3, 600);

    if (error) {
      throw new Error(formatErrorMessage(error, 'Failed to load orders'));
    }

    const orders = (ordersData || []) as unknown as Order[];
    const orderIds = orders.map((o) => o.id);

    const [itemsMap, assignedDeliveries] = await Promise.all([
      (async () => {
        const map: Record<string, OrderItem[]> = {};
        if (orderIds.length === 0) return map;
        const { data: itemsData, error: itemsErr } = await supabase
          .from('order_items')
          .select(ORDER_ITEM_COLUMNS)
          .in('order_id', orderIds);
        if (itemsErr) {
          console.warn('[orderService] Error fetching order_items:', itemsErr.message);
          return map;
        }
        for (const item of (itemsData || []) as OrderItem[]) {
          if (!map[item.order_id]) map[item.order_id] = [];
          map[item.order_id].push(item);
        }
        return map;
      })(),
      fetchAllAssignedDeliveries().catch((err) => {
        console.warn('[orderService] Could not fetch deliveries:', err);
        return {} as Record<string, any>;
      }),
    ]);

    const enriched: Order[] = orders.map((order) => {
      const items = itemsMap[order.id] || [];
      let packingMinutes: number | undefined;
      if (order.packed_at && order.placed_at) {
        const diff = new Date(order.packed_at).getTime() - new Date(order.placed_at).getTime();
        if (diff > 0) packingMinutes = Math.round(diff / 60000);
      }

      return {
        ...order,
        order_items: items,
        item_count: items.reduce((sum, i) => sum + (i.quantity || 1), 0),
        packing_duration_minutes: packingMinutes,
        delivery: assignedDeliveries[order.id] || null,
      };
    });

    saveOfflineSnapshot(enriched);

    return {
      orders: enriched,
      totalCount: count ?? enriched.length,
      fromCache: false,
    };
  } catch (err) {
    if (isNetworkFailure(err) && isBrowserOffline()) {
      const cached = readOfflineSnapshot();
      const filtered = filterCachedOrdersOffline(cached, {
        status,
        statusIn,
        activeOnly,
        searchQuery,
      });
      return {
        orders: filtered,
        totalCount: filtered.length,
        fromCache: true,
      };
    }
    throw new Error(formatErrorMessage(err, 'Failed to fetch orders'));
  }
}

function filterCachedOrdersOffline(
  orders: Order[],
  criteria: { status: string; statusIn?: OrderStatus[]; activeOnly?: boolean; searchQuery?: string }
): Order[] {
  const q = classifyOrderSearch(criteria.searchQuery);
  return orders.filter((o) => {
    if (criteria.statusIn && criteria.statusIn.length > 0) {
      if (!criteria.statusIn.includes(o.status)) return false;
    } else if (criteria.status !== 'all' && o.status !== criteria.status) {
      return false;
    } else if (criteria.activeOnly && !isActiveOrderStatus(o.status)) {
      return false;
    }

    if (q.kind === 'uuid') return o.id.toLowerCase() === q.value;
    if (q.kind === 'short_id') {
      const short = (o.short_id || o.id.slice(0, 8)).toUpperCase();
      return short === q.value;
    }
    if (q.kind === 'text') {
      const needle = q.value.toLowerCase();
      return (
        (o.recipient_name || '').toLowerCase().includes(needle) ||
        (o.recipient_phone || '').toLowerCase().includes(needle) ||
        (o.city || '').toLowerCase().includes(needle) ||
        (o.pincode || '').toLowerCase().includes(needle)
      );
    }
    return true;
  });
}

/**
 * Fetches full details for a single order with an offline-only cache flag.
 * Throws "Order not found" if the order does not exist in Supabase.
 */
export async function fetchOrderByIdWithMeta(
  orderId: string
): Promise<{ order: Order; fromCache: boolean }> {
  if (!orderId) {
    throw new Error('Order not found');
  }

  if (isBrowserOffline()) {
    const cached = readOfflineSnapshot().find((o) => o.id === orderId);
    if (!cached) {
      throw new Error('Offline and order is not available in saved data.');
    }
    return { order: cached, fromCache: true };
  }

  const { data: orderData, error: orderErr } = await withSkewRetry(
    () =>
      supabase
        .from('orders')
        .select(ORDER_LIST_COLUMNS)
        .eq('id', orderId)
        .maybeSingle(),
    3,
    600
  );

  if (orderErr) {
    if (isNetworkFailure(orderErr) && isBrowserOffline()) {
      const cached = readOfflineSnapshot().find((o) => o.id === orderId);
      if (cached) return { order: cached, fromCache: true };
    }
    throw new Error(formatErrorMessage(orderErr, 'Failed to load order'));
  }

  if (!orderData) {
    throw new Error('Order not found');
  }

  const order = orderData as unknown as Order;

  const [itemsRes, delivery] = await Promise.all([
    supabase
      .from('order_items')
      .select(ORDER_ITEM_COLUMNS)
      .eq('order_id', orderId)
      .order('created_at', { ascending: true }),
    fetchDeliveryByOrderId(orderId).catch(() => null),
  ]);

  if (itemsRes.error) {
    console.warn('[orderService] Error fetching order items:', itemsRes.error.message);
  }

  const items = (itemsRes.data || []) as OrderItem[];
  const enriched: Order = {
    ...order,
    order_items: items,
    item_count: items.reduce((sum, i) => sum + (i.quantity || 1), 0),
    delivery,
  };

  saveOfflineSnapshot([enriched]);
  return { order: enriched, fromCache: false };
}

/**
 * Fetches full details for a single order. Throws "Order not found" if missing.
 */
export async function fetchOrderById(orderId: string): Promise<Order> {
  const { order } = await fetchOrderByIdWithMeta(orderId);
  return order;
}

/**
 * Transitions order status exclusively via database RPCs:
 * - pending -> packing: `accept_order(p_order_id)`
 * - packing / packed / shipped / delivered: `update_order_status(p_order_id, p_new_status)`
 * Never writes directly to `orders` and never pretends success on failure.
 */
export async function updateOrderStatus(
  orderId: string,
  newStatus: OrderStatus,
  options?: { currentStatus?: OrderStatus }
): Promise<Order> {
  if (!orderId) {
    throw new Error('Order ID is required.');
  }

  const allowedRpcStatuses: readonly OrderStatus[] = ['packing', 'packed', 'shipped', 'delivered'];
  if (!allowedRpcStatuses.includes(newStatus)) {
    throw new Error(`Unsupported status transition to "${newStatus}".`);
  }

  let useAcceptOrderRpc = false;
  if (newStatus === 'packing') {
    if (options?.currentStatus) {
      useAcceptOrderRpc = options.currentStatus === 'pending';
    } else {
      const { data: currentRow, error: fetchErr } = await supabase
        .from('orders')
        .select('status')
        .eq('id', orderId)
        .maybeSingle();
      if (fetchErr) {
        throw new Error(formatErrorMessage(fetchErr, 'Failed to verify current order status'));
      }
      if (!currentRow) {
        throw new Error('Order not found');
      }
      useAcceptOrderRpc = currentRow.status === 'pending';
    }
  }

  if (useAcceptOrderRpc) {
    const { error } = await supabase.rpc('accept_order', {
      p_order_id: orderId,
    });
    if (error) {
      throw new Error(formatErrorMessage(error, 'Failed to accept order'));
    }
  } else {
    const { error } = await supabase.rpc('update_order_status', {
      p_order_id: orderId,
      p_new_status: newStatus,
    });
    if (error) {
      throw new Error(formatErrorMessage(error, 'Failed to update order status'));
    }
  }

  const updated = await fetchOrderById(orderId);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('order_status_updated', {
        detail: { orderId, status: updated.status, order: updated },
      })
    );
  }
  return updated;
}

/**
 * Cancels an order exclusively via the `cancel_order(p_order_id, p_reason)` RPC.
 * The RPC handles restocking and refund status atomically.
 */
export async function cancelOrderRPC(orderId: string, reason: string): Promise<Order> {
  if (!orderId) {
    throw new Error('Order ID is required.');
  }

  const cleanReason = (reason || '').trim() || 'Cancelled by admin';
  const { error } = await supabase.rpc('cancel_order', {
    p_order_id: orderId,
    p_reason: cleanReason,
  });

  if (error) {
    throw new Error(formatErrorMessage(error, 'Failed to cancel order'));
  }

  const updated = await fetchOrderById(orderId);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('order_status_updated', {
        detail: { orderId, status: updated.status, order: updated },
      })
    );
  }
  return updated;
}

/**
 * Marks a refund completed exclusively via `mark_refund_completed(p_order_id)` RPC.
 */
export async function markRefundCompletedRPC(orderId: string): Promise<Order> {
  if (!orderId) {
    throw new Error('Order ID is required.');
  }

  const { error } = await supabase.rpc('mark_refund_completed', {
    p_order_id: orderId,
  });

  if (error) {
    throw new Error(formatErrorMessage(error, 'Failed to mark refund completed'));
  }

  const updated = await fetchOrderById(orderId);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('order_status_updated', {
        detail: { orderId, status: updated.status, order: updated },
      })
    );
  }
  return updated;
}

/**
 * Fetches aggregate KPI stats strictly from real database rows.
 * Returns null for timing averages when there is no real sample data (UI displays '-').
 */
export async function fetchDashboardStats(): Promise<OrderDashboardStats> {
  const { data: ordersData, error } = await withSkewRetry(
    () =>
      supabase
        .from('orders')
        .select('id, status, total_amount, placed_at, packed_at, delivered_at'),
    3,
    600
  );

  if (error) {
    throw new Error(formatErrorMessage(error, 'Failed to fetch dashboard statistics'));
  }

  const orders = (ordersData || []) as any[];
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();

  let todayOrders = 0;
  let pendingOrders = 0;
  let packingOrders = 0;
  let shippedOrders = 0;
  let deliveredOrders = 0;
  let cancelledOrders = 0;
  let failedDeliveries = 0;
  let totalRevenue = 0;
  let todayRevenue = 0;

  let packingTimeSum = 0;
  let packingTimeCount = 0;
  let deliveryTimeSum = 0;
  let deliveryTimeCount = 0;
  let runningLateOrders = 0;

  const statusMap: Record<string, number> = {
    pending: 0,
    packing: 0,
    packed: 0,
    shipped: 0,
    delivered: 0,
    failed: 0,
    cancelled: 0,
  };

  for (const o of orders) {
    const placedTime = new Date(o.placed_at).getTime();
    const amount = Number(o.total_amount || 0);
    const s = (o.status || 'pending').toLowerCase();

    if (s !== 'cancelled') {
      totalRevenue += amount;
      if (placedTime >= startOfToday) {
        todayRevenue += amount;
      }
    }

    if (placedTime >= startOfToday) {
      todayOrders++;
    }

    if (s === 'pending') {
      pendingOrders++;
      if ((now.getTime() - placedTime) / 60000 > 30) runningLateOrders++;
    } else if (s === 'packing' || s === 'packed') {
      packingOrders++;
      if ((now.getTime() - placedTime) / 60000 > 45) runningLateOrders++;
    } else if (s === 'shipped') {
      shippedOrders++;
    } else if (s === 'delivered') {
      deliveredOrders++;
    } else if (s === 'failed') {
      failedDeliveries++;
    } else if (s === 'cancelled') {
      cancelledOrders++;
    }

    if (statusMap[s] !== undefined) {
      statusMap[s]++;
    }

    if (o.packed_at && o.placed_at) {
      const pDiff = (new Date(o.packed_at).getTime() - placedTime) / 60000;
      if (pDiff > 0 && pDiff < 1440) {
        packingTimeSum += pDiff;
        packingTimeCount++;
      }
    }

    if (o.delivered_at && o.placed_at) {
      const dDiff = (new Date(o.delivered_at).getTime() - placedTime) / 60000;
      if (dDiff > 0 && dDiff < 2880) {
        deliveryTimeSum += dDiff;
        deliveryTimeCount++;
      }
    }
  }

  const totalCount = orders.length;
  const statusBreakdown = (Object.keys(statusMap) as OrderStatus[]).map((status) => ({
    status,
    count: statusMap[status],
    percentage: totalCount > 0 ? Math.round((statusMap[status] / totalCount) * 100) : 0,
  }));

  const { data: itemsData } = await supabase
    .from('order_items')
    .select('product_name, quantity, price_at_purchase')
    .limit(500);

  const productTotals: Record<string, { quantity: number; revenue: number }> = {};
  for (const item of itemsData || []) {
    const name = item.product_name || 'Unknown Product';
    if (!productTotals[name]) productTotals[name] = { quantity: 0, revenue: 0 };
    const qty = Number(item.quantity || 1);
    const rev = qty * Number(item.price_at_purchase || 0);
    productTotals[name].quantity += qty;
    productTotals[name].revenue += rev;
  }

  const topProducts = Object.entries(productTotals)
    .map(([name, val]) => ({ name, quantity: val.quantity, revenue: val.revenue }))
    .sort((a, b) => b.quantity - a.quantity)
    .slice(0, 5);

  return {
    totalOrders: totalCount,
    todayOrders,
    pendingOrders,
    packingOrders,
    shippedOrders,
    deliveredOrders,
    cancelledOrders,
    failedDeliveries,
    totalRevenue,
    todayRevenue,
    avgPackingDelayMinutes:
      packingTimeCount > 0 ? Math.round(packingTimeSum / packingTimeCount) : null,
    avgDeliveryMinutes:
      deliveryTimeCount > 0 ? Math.round(deliveryTimeSum / deliveryTimeCount) : null,
    runningLateOrders,
    statusBreakdown,
    topProducts,
  };
}

/**
 * Exports orders to CSV without using window.alert.
 */
export function exportOrdersToCSV(orders: Order[]): void {
  if (!orders || orders.length === 0) {
    throw new Error('No orders available to export.');
  }

  const headers = [
    'Order ID',
    'Short ID',
    'Placed At',
    'Status',
    'Customer Name',
    'Customer Phone',
    'City',
    'Pincode',
    'Address',
    'Subtotal',
    'Total Amount',
    'Payment Method',
    'Payment Status',
    'Items Summary',
    'Packed At',
    'Shipped At',
    'Delivered At',
  ];

  const escapeCsv = (val: any) => {
    const str = String(val ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const rows = orders.map((o) => {
    const itemsText = (o.order_items || []).map((i) => `${i.product_name} (x${i.quantity})`).join('; ');
    return [
      o.id,
      o.short_id || o.id.slice(0, 8).toUpperCase(),
      o.placed_at,
      o.status,
      o.recipient_name,
      o.recipient_phone,
      o.city,
      o.pincode,
      `${o.address_line1 || ''} ${o.address_line2 || ''}`.trim(),
      o.subtotal,
      o.total_amount,
      o.payment_method || '',
      o.payment_status || '',
      itemsText,
      o.packed_at || '',
      o.shipped_at || '',
      o.delivered_at || '',
    ].map(escapeCsv);
  });

  const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `smartrun-orders-${new Date().toISOString().split('T')[0]}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * Fetches live order status counts via `get_order_status_counts()` RPC.
 */
export async function fetchOrderStatusCounts(): Promise<{
  all: number;
  pending: number;
  packing: number;
  packed: number;
  shipped: number;
  delivered: number;
  cancelled: number;
}> {
  const { data, error } = await withSkewRetry(
    () => supabase.rpc('get_order_status_counts'),
    3,
    500
  );

  if (error) {
    throw new Error(formatErrorMessage(error, 'Failed to fetch order counts'));
  }

  const raw = (data || {}) as Record<string, unknown>;
  return {
    all: Number(raw.all ?? 0),
    pending: Number(raw.pending ?? 0),
    packing: Number(raw.packing ?? 0),
    packed: Number(raw.packed ?? 0),
    shipped: Number(raw.shipped ?? 0),
    delivered: Number(raw.delivered ?? 0),
    cancelled: Number(raw.cancelled ?? 0),
  };
}
