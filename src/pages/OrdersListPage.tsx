import React, { useEffect, useState, useCallback, useRef } from 'react';
import { Link, useNavigate, useLocation, useSearchParams } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import { Order } from '../types';
import {
  fetchOrdersList,
  updateOrderStatus,
  cancelOrderRPC,
} from '../services/orderService';
import {
  formatCurrency,
  formatTimeElapsed,
  formatShortId,
} from '../utils/formatters';
import {
  AlertCircle,
  Bell,
  Check,
  Map as MapIcon,
  Phone,
  RefreshCw,
  X,
} from 'lucide-react';
import { useNotifications } from '../context/NotificationContext';
import { useSwipeGesture } from '../hooks/useSwipeGesture';

type OrderTab = 'to-pack' | 'on-the-way' | 'completed';

const TAB_ORDER: OrderTab[] = ['to-pack', 'on-the-way', 'completed'];

export interface OrdersListPageProps {
  defaultTab?: 'order' | 'packing' | 'packed' | 'dispatch' | OrderTab;
}

interface DisplayItem {
  id: string;
  name: string;
  quantity: number;
  detail: string;
  isService: boolean;
}

const getRawStatus = (order: Order): string =>
  (order.status || '').toLowerCase().trim();

const mapToTab = (order: Order): OrderTab | 'cancelled' => {
  const s = getRawStatus(order);
  if (s === 'cancelled' || s === 'canceled' || s === 'rejected' || s === 'failed') {
    return 'cancelled';
  }
  if (s === 'delivered' || s === 'completed') {
    return 'completed';
  }
  if (
    s === 'packing' ||
    s === 'in_packing' ||
    s === 'packed' ||
    s === 'ready' ||
    s === 'shipped' ||
    s === 'dispatched' ||
    s === 'out_for_delivery' ||
    s === 'on-the-way'
  ) {
    return 'on-the-way';
  }
  return 'to-pack';
};

const getStageBadgeLabel = (status: string): string => {
  const s = status.toLowerCase().trim();
  if (s === 'packing' || s === 'in_packing') return 'Packing';
  if (s === 'packed' || s === 'ready') return 'Packed • Ready';
  if (s === 'shipped' || s === 'dispatched' || s === 'out_for_delivery' || s === 'on-the-way') {
    return 'On The Way';
  }
  return 'Active';
};

const getDisplayItems = (order: Order): DisplayItem[] => {
  const rawItems =
    Array.isArray(order.order_items) && order.order_items.length > 0
      ? order.order_items
      : Array.isArray((order as any).items)
      ? (order as any).items
      : [];

  return rawItems.map((it: any, idx: number) => {
    const name = it.product_name || it.name || 'Item';
    const isService = Boolean(
      it.isService ||
        it.is_service ||
        /install|service|repair|technician|electrician|labour|labor/i.test(name)
    );
    const detail =
      it.locationBay ||
      it.location_bay ||
      it.bay_location ||
      [it.brand, it.unit].filter(Boolean).join(' • ') ||
      (isService ? 'Technician' : '');

    return {
      id: it.id || `${order.id}-item-${idx}`,
      name,
      quantity: Number(it.quantity) || 1,
      detail,
      isService,
    };
  });
};

const getOrderTags = (order: Order, items: DisplayItem[]): Array<'Products' | 'Service Booking'> => {
  const rawTags = (order as any).tags;
  if (Array.isArray(rawTags) && rawTags.length > 0) {
    return rawTags;
  }
  const hasService = items.some((it) => it.isService);
  const hasProduct = items.some((it) => !it.isService) || items.length === 0;
  const tags: Array<'Products' | 'Service Booking'> = [];
  if (hasProduct) tags.push('Products');
  if (hasService) tags.push('Service Booking');
  return tags;
};

const isPaidOnline = (order: Order): boolean => {
  const pStatus = (order.payment_status || '').toLowerCase().trim();
  const pMethod = (order.payment_method || '').toLowerCase().trim();
  if (pStatus === 'paid' || pStatus === 'paid online' || pStatus === 'completed' || pStatus === 'success') {
    return true;
  }
  return Boolean(pMethod && !pMethod.includes('cod') && !pMethod.includes('cash') && pStatus !== 'pending' && pStatus !== 'unpaid' && pStatus !== 'failed');
};

const getRecipientName = (order: Order): string =>
  order.recipient_name || (order as any).customer_name || '';

const getRecipientPhone = (order: Order): string =>
  order.recipient_phone || (order as any).customer_phone || '';

const getDestinationAddress = (order: Order): string => {
  const customAddr = (order as any).destination_address;
  if (customAddr) return String(customAddr);
  return [
    order.address_line1,
    order.address_line2,
    order.city,
    order.state,
    order.pincode,
  ]
    .filter(Boolean)
    .join(', ');
};

const getDeliveryTypeLabel = (order: Order): string =>
  (order as any).delivery_type || 'Express Delivery';

const getOrderAmountLabel = (order: Order): string => {
  const label = (order as any).amount_label;
  if (label) return String(label);
  const numericAmount =
    order.total_amount ?? (order as any).amount ?? order.subtotal ?? 0;
  return formatCurrency(numericAmount);
};

const sanitizePhoneForTel = (phone: string): string =>
  phone.replace(/[^\d+]/g, '');

const getElapsedLabel = (order: Order): { label: string; isUrgent: boolean } => {
  const rawRelative = (order as any).relative_time;
  const timestamp = order.placed_at || (order as any).created_at;
  if (rawRelative) {
    return { label: String(rawRelative), isUrgent: String(rawRelative).includes('⚡') };
  }
  if (!timestamp) {
    return { label: 'Just now', isUrgent: true };
  }
  const ageMs = Date.now() - new Date(timestamp).getTime();
  const isUrgent = ageMs >= 0 && ageMs <= 15 * 60 * 1000;
  return {
    label: formatTimeElapsed(timestamp),
    isUrgent,
  };
};

export const OrdersListPage: React.FC<OrdersListPageProps> = ({ defaultTab }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();

  const resolveCurrentTab = useCallback((): OrderTab => {
    if (defaultTab === 'to-pack' || defaultTab === 'order') return 'to-pack';
    if (
      defaultTab === 'on-the-way' ||
      defaultTab === 'packing' ||
      defaultTab === 'packed' ||
      defaultTab === 'dispatch'
    ) {
      return 'on-the-way';
    }
    if (defaultTab === 'completed') return 'completed';

    if (
      location.pathname === '/packing' ||
      location.pathname === '/ready' ||
      location.pathname === '/packed' ||
      location.pathname === '/dispatch' ||
      location.pathname === '/dispatched'
    ) {
      return 'on-the-way';
    }

    const tabParam = searchParams.get('tab');
    if (
      tabParam === 'packing' ||
      tabParam === 'packed' ||
      tabParam === 'ready' ||
      tabParam === 'dispatch' ||
      tabParam === 'on-the-way'
    ) {
      return 'on-the-way';
    }
    if (tabParam === 'completed' || tabParam === 'done' || tabParam === 'delivered') {
      return 'completed';
    }
    return 'to-pack';
  }, [defaultTab, location.pathname, searchParams]);

  const [activeTab, setActiveTab] = useState<OrderTab>(resolveCurrentTab);
  const [slideDirection, setSlideDirection] = useState<'left' | 'right' | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [confirmRejectOrder, setConfirmRejectOrder] = useState<{
    id: string;
    shortId: string;
  } | null>(null);
  const isFetchingRef = useRef(false);

  const {
    desktopPermissionState,
    requestDesktopPermission,
  } = useNotifications();

  const [hideNotifBanner, setHideNotifBanner] = useState(() => {
    try {
      return localStorage.getItem('smartrun_hide_browser_notif_banner') === 'true';
    } catch {
      return false;
    }
  });

  useEffect(() => {
    setActiveTab(resolveCurrentTab());
  }, [resolveCurrentTab]);

  // Match mobile browser / status bar tint to grey navbar while Orders page is active
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const meta = document.querySelector('meta[name="theme-color"]');
    const previousColor = meta?.getAttribute('content') || '#0f172a';
    if (meta) {
      meta.setAttribute('content', '#e2e8f0');
    }
    return () => {
      if (meta) {
        meta.setAttribute('content', previousColor);
      }
    };
  }, []);

  const handleTabChange = useCallback(
    (tab: OrderTab, direction?: 'left' | 'right') => {
      const currentIdx = TAB_ORDER.indexOf(activeTab);
      const nextIdx = TAB_ORDER.indexOf(tab);
      if (direction) {
        setSlideDirection(direction);
      } else if (nextIdx !== currentIdx) {
        setSlideDirection(nextIdx > currentIdx ? 'right' : 'left');
      }
      setActiveTab(tab);
      if (tab === 'to-pack') {
        navigate('/orders', { replace: true });
      } else if (tab === 'on-the-way') {
        navigate('/packing', { replace: true });
      } else {
        navigate('/orders?tab=completed', { replace: true });
      }
      if (typeof window !== 'undefined') {
        window.scrollTo({ top: 0, behavior: 'instant' });
      }
    },
    [activeTab, navigate]
  );

  const handleSwipeLeft = useCallback(() => {
    const idx = TAB_ORDER.indexOf(activeTab);
    const nextIdx = (idx + 1) % TAB_ORDER.length;
    handleTabChange(TAB_ORDER[nextIdx], 'right');
  }, [activeTab, handleTabChange]);

  const handleSwipeRight = useCallback(() => {
    const idx = TAB_ORDER.indexOf(activeTab);
    const prevIdx = (idx - 1 + TAB_ORDER.length) % TAB_ORDER.length;
    handleTabChange(TAB_ORDER[prevIdx], 'left');
  }, [activeTab, handleTabChange]);

  const swipeHandlers = useSwipeGesture({
    onSwipeLeft: handleSwipeLeft,
    onSwipeRight: handleSwipeRight,
    minDistance: 40,
    maxPerpendicular: 90,
  });

  const loadOrders = useCallback(async (isSilent = false) => {
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;

    if (isSilent) setRefreshing(true);
    else setLoading(true);
    setError(null);

    try {
      const result = await fetchOrdersList({
        sortBy: 'placed_at_desc',
        pageSize: 500,
      });
      setOrders(result.orders || []);
    } catch (err: any) {
      console.error('[OrdersListPage] Failed to load orders:', err);
      setError(err?.message || 'Failed to load orders from database.');
    } finally {
      setLoading(false);
      setRefreshing(false);
      isFetchingRef.current = false;
    }
  }, []);

  useEffect(() => {
    loadOrders(false);
  }, [loadOrders]);

  // Realtime sync + notification event sync + 15s polling fallback
  useEffect(() => {
    const channel = supabase
      .channel('merged_orders_view_realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders' },
        () => loadOrders(true)
      )
      .subscribe();

    const handleNewOrderEvent = () => loadOrders(true);
    window.addEventListener('new-order-received', handleNewOrderEvent);
    window.addEventListener('order-status-changed', handleNewOrderEvent);

    const pollInterval = setInterval(() => {
      loadOrders(true);
    }, 15000);

    return () => {
      supabase.removeChannel(channel);
      window.removeEventListener('new-order-received', handleNewOrderEvent);
      window.removeEventListener('order-status-changed', handleNewOrderEvent);
      clearInterval(pollInterval);
    };
  }, [loadOrders]);

  const handleStartPacking = async (orderId: string) => {
    if (processingId) return;
    setProcessingId(orderId);
    setError(null);
    try {
      await updateOrderStatus(orderId, 'packing');
      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, status: 'packing' } : o))
      );
    } catch (err: any) {
      setError(err?.message || 'Failed to start packing order.');
    } finally {
      setProcessingId(null);
    }
  };

  const handleRejectOrder = async (orderId: string) => {
    if (processingId) return;

    setProcessingId(orderId);
    setConfirmRejectOrder(null);
    setError(null);
    try {
      await cancelOrderRPC(orderId, 'Rejected by store operator');
      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, status: 'cancelled' } : o))
      );
    } catch (err: any) {
      setError(err?.message || 'Failed to reject order.');
    } finally {
      setProcessingId(null);
    }
  };

  const handleMarkDelivered = async (orderId: string) => {
    if (processingId) return;
    setProcessingId(orderId);
    setError(null);
    try {
      await updateOrderStatus(orderId, 'delivered');
      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, status: 'delivered' } : o))
      );
    } catch (err: any) {
      setError(err?.message || 'Failed to mark order as delivered.');
    } finally {
      setProcessingId(null);
    }
  };

  const toPackOrders = orders.filter((o) => mapToTab(o) === 'to-pack');
  const onTheWayOrders = orders.filter((o) => mapToTab(o) === 'on-the-way');
  const completedOrders = orders.filter((o) => mapToTab(o) === 'completed');

  const counts = {
    toPack: toPackOrders.length,
    onTheWay: onTheWayOrders.length,
    completed: completedOrders.length,
  };

  const activeTabIndex = TAB_ORDER.indexOf(activeTab);
  const sliderTranslateClass =
    activeTabIndex === 0
      ? 'translate-x-0'
      : activeTabIndex === 1
      ? 'translate-x-full'
      : 'translate-x-[200%]';

  return (
    <div
      {...swipeHandlers}
      id="view-orders"
      className="space-y-3.5 touch-pan-y min-h-[75vh] pt-[66px] sm:pt-[64px] pb-4 overflow-x-clip no-scrollbar"
    >
      {/* Full-Bleed Grey Rectangle Navbar (matches History page navbar) */}
      <header className="fixed top-0 inset-x-0 z-30 bg-slate-200 pt-safe border-b border-slate-300 shadow-2xs rounded-none">
        <div className="relative grid grid-cols-3 w-full max-w-7xl mx-auto h-[68px] sm:h-[76px] bg-slate-200 rounded-none no-scrollbar">
          {/* Seamless Sliding Burnt Orange Active Line (#d9541e) */}
          <div
            aria-hidden="true"
            className={`absolute bottom-0 left-0 w-1/3 h-[3px] bg-[#d9541e] transition-transform duration-300 ease-out pointer-events-none ${sliderTranslateClass}`}
          />

          <button
            type="button"
            id="filter-btn-to-pack"
            onClick={() => handleTabChange('to-pack')}
            className={`relative z-10 w-full h-full min-h-[68px] sm:min-h-[76px] px-2 rounded-none bg-transparent text-xs sm:text-sm tracking-wide flex items-center justify-center gap-1.5 cursor-pointer select-none focus:outline-none ${
              activeTab === 'to-pack'
                ? 'font-bold text-[#111111]'
                : 'font-medium text-[#111111]/65'
            }`}
          >
            <span className="truncate">To Pack</span>
            <span
              id="count-to-pack"
              className={`text-xs sm:text-sm leading-none ${
                activeTab === 'to-pack'
                  ? 'font-bold text-[#111111]'
                  : 'font-medium text-[#111111]/60'
              }`}
            >
              {counts.toPack}
            </span>
          </button>

          <button
            type="button"
            id="filter-btn-on-the-way"
            onClick={() => handleTabChange('on-the-way')}
            className={`relative z-10 w-full h-full min-h-[68px] sm:min-h-[76px] px-2 rounded-none bg-transparent text-xs sm:text-sm tracking-wide flex items-center justify-center gap-1.5 cursor-pointer select-none focus:outline-none ${
              activeTab === 'on-the-way'
                ? 'font-bold text-[#111111]'
                : 'font-medium text-[#111111]/65'
            }`}
          >
            <span className="truncate">On The Way</span>
            <span
              id="count-on-the-way"
              className={`text-xs sm:text-sm leading-none ${
                activeTab === 'on-the-way'
                  ? 'font-bold text-[#111111]'
                  : 'font-medium text-[#111111]/60'
              }`}
            >
              {counts.onTheWay}
            </span>
          </button>

          <button
            type="button"
            id="filter-btn-completed"
            onClick={() => handleTabChange('completed')}
            className={`relative z-10 w-full h-full min-h-[68px] sm:min-h-[76px] px-2 rounded-none bg-transparent text-xs sm:text-sm tracking-wide flex items-center justify-center gap-1.5 cursor-pointer select-none focus:outline-none ${
              activeTab === 'completed'
                ? 'font-bold text-[#111111]'
                : 'font-medium text-[#111111]/65'
            }`}
          >
            <span className="truncate">Done</span>
            <span
              id="count-completed"
              className={`text-xs sm:text-sm leading-none ${
                activeTab === 'completed'
                  ? 'font-bold text-[#111111]'
                  : 'font-medium text-[#111111]/60'
              }`}
            >
              {counts.completed}
            </span>
          </button>
        </div>
      </header>

      {/* Browser Notification Permission Prompt */}
      {desktopPermissionState === 'default' && !hideNotifBanner && (
        <div className="flex items-center justify-between gap-3 p-3 bg-amber-50/90 border border-amber-200 rounded-2xl shadow-2xs text-xs">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl bg-amber-500 text-slate-950 font-bold shrink-0">
              <Bell className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="font-bold text-slate-900">Enable Browser Notifications</p>
              <p className="text-slate-600 text-[11px]">
                Get instant audible alerts whenever a new order arrives.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={requestDesktopPermission}
              className="px-3 py-1.5 bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold rounded-xl text-xs transition active:scale-95 cursor-pointer"
            >
              Allow
            </button>
            <button
              type="button"
              onClick={() => {
                setHideNotifBanner(true);
                try {
                  localStorage.setItem('smartrun_hide_browser_notif_banner', 'true');
                } catch {
                  // ignore storage errors
                }
              }}
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg hover:bg-amber-100 transition cursor-pointer"
              aria-label="Dismiss notification prompt"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Error Banner */}
      {error && (
        <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-800 text-xs sm:text-sm rounded-2xl flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <div className="flex-1 min-w-0 break-words">
            <span className="font-bold">Error: </span>
            {error}
          </div>
          <button
            type="button"
            onClick={() => loadOrders(false)}
            className="text-xs font-bold underline text-rose-900 hover:text-rose-700 cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Loading State */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-10 text-center">
          <RefreshCw className="w-7 h-7 text-blue-600 animate-spin mx-auto mb-3" />
          <p className="text-sm font-bold text-slate-700">Loading live orders...</p>
        </div>
      ) : (
        <div
          key={activeTab}
          className={`space-y-4 ${
            slideDirection === 'right'
              ? 'orders-slide-from-right'
              : slideDirection === 'left'
              ? 'orders-slide-from-left'
              : ''
          }`}
        >
          {/* ================= SUB-LIST: TO PACK ================= */}
          {activeTab === 'to-pack' && (
            <div id="sublist-to-pack" className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {toPackOrders.length === 0 ? (
                <div className="md:col-span-2 bg-white rounded-2xl p-8 text-center border border-slate-100 shadow-sm">
                  <p className="text-sm font-bold text-slate-700">All orders packed!</p>
                  <p className="text-xs text-slate-400 mt-1">Waiting for incoming dispatches...</p>
                  <button
                    type="button"
                    onClick={() => loadOrders(true)}
                    disabled={refreshing}
                    className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 bg-blue-50 text-blue-600 text-xs font-bold rounded-xl border border-blue-200 active:scale-95 transition cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
                    <span>Refresh Orders</span>
                  </button>
                </div>
              ) : (
                toPackOrders.map((order) => {
                  const items = getDisplayItems(order);
                  const tags = getOrderTags(order, items);
                  const paid = isPaidOnline(order);
                  const amountLabel = getOrderAmountLabel(order);
                  const shortId = formatShortId(order.id);
                  const elapsed = getElapsedLabel(order);
                  const isBusy = processingId === order.id;

                  return (
                    <article
                      key={order.id}
                      id={`order-card-${order.id}`}
                      className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100/90 flex flex-col gap-3 relative transition-all"
                    >
                      {/* Top Row: Order ID, Elapsed Time Badge & Delivery Type */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Link
                            to={`/orders/${order.id}`}
                            className="text-xl font-black text-slate-900 tracking-tight hover:text-blue-600 transition truncate"
                          >
                            #{shortId}
                          </Link>
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-bold shrink-0 ${
                              elapsed.isUrgent
                                ? 'bg-amber-100 text-amber-900 border border-amber-200/70 animate-pulse'
                                : 'bg-slate-100 text-slate-700 border border-slate-200'
                            }`}
                          >
                            {elapsed.label}
                          </span>
                        </div>
                        <span className="text-xs font-semibold text-slate-500 shrink-0">
                          {getDeliveryTypeLabel(order)}
                        </span>
                      </div>

                      {/* Tag Row */}
                      <div className="flex flex-wrap gap-1.5">
                        {tags.map((tag) => (
                          <span
                            key={tag}
                            className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-lg border ${
                              tag === 'Products'
                                ? 'bg-sky-50 text-sky-700 border-sky-200/60'
                                : 'bg-purple-50 text-purple-700 border-purple-200/60'
                            }`}
                          >
                            {tag === 'Products' ? 'Products' : 'Service Booking'}
                          </span>
                        ))}
                      </div>

                      {/* Itemized List */}
                      <Link
                        to={`/orders/${order.id}`}
                        className="block bg-slate-50 hover:bg-slate-100/80 transition rounded-xl p-3 border border-slate-100 space-y-2"
                      >
                        {items.length > 0 ? (
                          items.map((item, idx) => (
                            <div
                              key={item.id}
                              className={`flex items-start justify-between text-sm ${
                                idx > 0 ? 'border-t border-slate-200/60 pt-1.5' : ''
                              }`}
                            >
                              <span className="text-slate-800 font-medium leading-snug min-w-0">
                                <strong
                                  className={`font-extrabold mr-1.5 text-base ${
                                    item.isService ? 'text-purple-600' : 'text-blue-600'
                                  }`}
                                >
                                  {item.quantity}x
                                </strong>
                                {item.name}
                              </span>
                              {item.detail && (
                                <span
                                  className={`text-xs font-bold whitespace-nowrap ml-2 shrink-0 ${
                                    item.isService
                                      ? 'text-purple-700 bg-purple-100 px-1.5 py-0.5 rounded'
                                      : 'text-slate-500'
                                  }`}
                                >
                                  {item.detail}
                                </span>
                              )}
                            </div>
                          ))
                        ) : (
                          <p className="text-xs text-slate-400 italic">
                            Tap to view order details &amp; items
                          </p>
                        )}
                      </Link>

                      {/* Payment Badge */}
                      <div
                        className={`flex items-center justify-between p-2.5 rounded-xl border ${
                          paid
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                            : 'bg-amber-50 border-amber-200 text-amber-900'
                        }`}
                      >
                        <span className="text-xs font-bold uppercase tracking-wider">
                          {paid ? 'Paid Online' : 'Pay on Completion'}
                        </span>
                        <span
                          className={`text-sm font-black ${
                            paid ? 'text-emerald-950' : 'text-amber-950'
                          }`}
                        >
                          {amountLabel}
                        </span>
                      </div>

                      {/* Split Action Buttons */}
                      <div className="grid grid-cols-5 gap-2 pt-1 mt-auto">
                        <button
                          type="button"
                          id={`btn-cancel-order-${order.id}`}
                          disabled={isBusy}
                          onClick={() => setConfirmRejectOrder({ id: order.id, shortId })}
                          className="col-span-2 min-h-[48px] px-3 py-3 rounded-xl border-2 border-rose-500 text-rose-600 font-bold text-sm flex items-center justify-center gap-1.5 active:bg-rose-50 active:scale-[0.98] transition cursor-pointer disabled:opacity-50"
                        >
                          <X className="w-4 h-4 shrink-0 stroke-[2.5]" />
                          <span>Reject</span>
                        </button>

                        <button
                          type="button"
                          id={`btn-accept-order-${order.id}`}
                          disabled={isBusy}
                          onClick={() => handleStartPacking(order.id)}
                          className="col-span-3 min-h-[48px] px-3 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-sm shadow-md shadow-emerald-500/25 flex items-center justify-center gap-2 active:scale-[0.98] transition cursor-pointer disabled:opacity-50"
                        >
                          <Check className="w-5 h-5 shrink-0 stroke-[2.5]" />
                          <span>{isBusy ? 'Updating...' : 'Start Packing'}</span>
                        </button>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          )}

          {/* ================= SUB-LIST: ON THE WAY ================= */}
          {activeTab === 'on-the-way' && (
            <div id="sublist-on-the-way" className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {onTheWayOrders.length === 0 ? (
                <div className="md:col-span-2 bg-white rounded-2xl p-8 text-center border border-slate-100 shadow-sm">
                  <p className="text-sm font-bold text-slate-700">No orders currently on the way.</p>
                  <p className="text-xs text-slate-400 mt-1">
                    Start packing from the &quot;To Pack&quot; tab.
                  </p>
                </div>
              ) : (
                onTheWayOrders.map((order) => {
                  const items = getDisplayItems(order);
                  const tags = getOrderTags(order, items);
                  const paid = isPaidOnline(order);
                  const amountLabel = getOrderAmountLabel(order);
                  const shortId = formatShortId(order.id);
                  const customerName = getRecipientName(order);
                  const customerPhone = getRecipientPhone(order);
                  const safeTel = sanitizePhoneForTel(customerPhone);
                  const destinationAddress = getDestinationAddress(order);
                  const isBusy = processingId === order.id;

                  return (
                    <article
                      key={order.id}
                      id={`order-card-${order.id}`}
                      className="bg-white rounded-2xl p-4 shadow-sm border border-slate-100/90 flex flex-col gap-3 relative transition-all"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Link
                            to={`/orders/${order.id}`}
                            className="text-xl font-black text-slate-900 tracking-tight hover:text-blue-600 transition truncate"
                          >
                            #{shortId}
                          </Link>
                          <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-blue-100 text-blue-900 border border-blue-200 shrink-0">
                            {getStageBadgeLabel(order.status)}
                          </span>
                        </div>
                        {(order as any).distance_km ? (
                          <span className="text-xs font-bold text-emerald-600 shrink-0">
                            {(order as any).distance_km} km away
                          </span>
                        ) : (
                          <span className="text-xs font-semibold text-slate-500 shrink-0">
                            {getElapsedLabel(order).label}
                          </span>
                        )}
                      </div>

                      {/* Customer & Destination Detail */}
                      {(customerName || destinationAddress) && (
                        <div className="bg-blue-50/70 border border-blue-100 rounded-xl p-3 text-xs text-slate-700">
                          <div className="font-bold text-slate-900 text-sm flex items-center justify-between gap-2">
                            <span className="truncate">{customerName || 'Customer'}</span>
                            {customerPhone && (
                              <span className="text-[11px] text-blue-700 font-mono shrink-0">
                                {customerPhone}
                              </span>
                            )}
                          </div>
                          {destinationAddress && (
                            <div className="mt-1 text-slate-600 leading-snug">
                              {destinationAddress}
                            </div>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap gap-1.5">
                        {tags.map((tag) => (
                          <span
                            key={tag}
                            className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-lg border ${
                              tag === 'Products'
                                ? 'bg-sky-50 text-sky-700 border-sky-200/60'
                                : 'bg-purple-50 text-purple-700 border-purple-200/60'
                            }`}
                          >
                            {tag === 'Products' ? 'Products' : 'Service Booking'}
                          </span>
                        ))}
                      </div>

                      <Link
                        to={`/orders/${order.id}`}
                        className="block bg-slate-50 hover:bg-slate-100/80 transition rounded-xl p-3 border border-slate-100 space-y-1.5"
                      >
                        {items.length > 0 ? (
                          items.map((item, idx) => (
                            <div
                              key={item.id}
                              className={`flex items-start justify-between text-sm ${
                                idx > 0 ? 'border-t border-slate-200/60 pt-1.5' : ''
                              }`}
                            >
                              <span className="text-slate-800 font-medium min-w-0">
                                <strong
                                  className={`font-extrabold mr-1.5 text-base ${
                                    item.isService ? 'text-purple-600' : 'text-blue-600'
                                  }`}
                                >
                                  {item.quantity}x
                                </strong>
                                {item.name}
                              </span>
                              {item.detail && (
                                <span
                                  className={`text-xs font-semibold ml-2 shrink-0 ${
                                    item.isService ? 'text-purple-700 font-bold' : 'text-slate-500'
                                  }`}
                                >
                                  {item.detail}
                                </span>
                              )}
                            </div>
                          ))
                        ) : (
                          <p className="text-xs text-slate-400 italic">
                            Tap to view packing checklist &amp; rider details
                          </p>
                        )}
                      </Link>

                      {/* Payment Badge */}
                      <div
                        className={`flex items-center justify-between p-2.5 rounded-xl border ${
                          paid
                            ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                            : 'bg-amber-50 border-amber-200 text-amber-900'
                        }`}
                      >
                        <span className="text-xs font-bold uppercase tracking-wider">
                          {paid ? 'Paid Online' : 'Pay on Completion'}
                        </span>
                        <span
                          className={`text-sm font-black ${
                            paid ? 'text-emerald-950' : 'text-amber-950'
                          }`}
                        >
                          {amountLabel}
                        </span>
                      </div>

                      {/* Action Buttons: Call / Map / Mark Done */}
                      <div className="flex items-center gap-2 pt-1 mt-auto">
                        {safeTel ? (
                          <a
                            href={`tel:${safeTel}`}
                            className="min-w-[48px] min-h-[48px] w-12 h-12 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center active:bg-slate-200 transition"
                            aria-label="Call Customer"
                          >
                            <Phone className="w-5 h-5" />
                          </a>
                        ) : (
                          <span className="min-w-[48px] min-h-[48px] w-12 h-12 rounded-xl bg-slate-100 border border-slate-200 text-slate-300 flex items-center justify-center">
                            <Phone className="w-5 h-5" />
                          </span>
                        )}

                        {destinationAddress ? (
                          <a
                            href={`https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(destinationAddress)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-w-[48px] min-h-[48px] w-12 h-12 rounded-xl bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center active:bg-blue-100 transition"
                            aria-label="Open Map Navigation"
                          >
                            <MapIcon className="w-5 h-5" />
                          </a>
                        ) : (
                          <span className="min-w-[48px] min-h-[48px] w-12 h-12 rounded-xl bg-blue-50/50 border border-blue-100 text-blue-200 flex items-center justify-center">
                            <MapIcon className="w-5 h-5" />
                          </span>
                        )}

                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleMarkDelivered(order.id)}
                          className="flex-1 min-h-[48px] px-3 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-sm shadow-md shadow-emerald-500/25 flex items-center justify-center gap-1.5 active:scale-[0.98] transition cursor-pointer disabled:opacity-50"
                        >
                          <Check className="w-5 h-5 shrink-0 stroke-[2.5]" />
                          <span className="truncate">
                            {isBusy ? 'Updating...' : 'Mark Done / Delivered'}
                          </span>
                        </button>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          )}

          {/* ================= SUB-LIST: COMPLETED ================= */}
          {activeTab === 'completed' && (
            <div id="sublist-completed" className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {completedOrders.length === 0 ? (
                <div className="md:col-span-2 bg-white rounded-2xl p-8 text-center border border-slate-100 shadow-sm">
                  <p className="text-sm font-bold text-slate-700">No completed orders yet.</p>
                </div>
              ) : (
                completedOrders.map((order) => {
                  const items = getDisplayItems(order);
                  const tags = getOrderTags(order, items);
                  const paid = isPaidOnline(order);
                  const amountLabel = getOrderAmountLabel(order);
                  const shortId = formatShortId(order.id);
                  const summary =
                    items.length > 0
                      ? items.map((i) => `${i.quantity}x ${i.name}`).join(', ')
                      : 'View details';

                  return (
                    <Link
                      key={order.id}
                      to={`/orders/${order.id}`}
                      className="bg-white/95 hover:bg-white rounded-2xl p-4 shadow-sm border border-slate-100 flex flex-col gap-2.5 transition"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="text-lg font-black text-slate-800 truncate">
                            #{shortId}
                          </span>
                          <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-100 text-emerald-800 shrink-0">
                            {tags.includes('Service Booking')
                              ? 'Service Finished'
                              : 'Delivered & Completed'}
                          </span>
                        </div>
                        <span className="text-xs font-semibold text-slate-400 shrink-0">
                          {getElapsedLabel(order).label}
                        </span>
                      </div>

                      <p className="text-xs text-slate-600 line-clamp-2">{summary}</p>

                      <div className="flex items-center justify-between text-xs font-semibold text-slate-500 pt-1.5 border-t border-slate-100">
                        <span>
                          {paid ? 'Paid Online' : `Collected Cash: ${amountLabel}`}
                        </span>
                        <span className="text-sm font-bold text-slate-800">
                          {amountLabel}
                        </span>
                      </div>
                    </Link>
                  );
                })
              )}
            </div>
          )}
        </div>
      )}

      {/* In-app Reject Confirmation Modal */}
      {confirmRejectOrder && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reject-modal-title"
          onClick={() => setConfirmRejectOrder(null)}
        >
          <div
            className="bg-white rounded-2xl shadow-xl border border-slate-100 max-w-sm w-full p-5 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div>
              <h3 id="reject-modal-title" className="text-base font-black text-slate-900">
                Reject Order #{confirmRejectOrder.shortId}?
              </h3>
              <p className="text-xs text-slate-600 mt-1">
                This will cancel the order and restock its items back to inventory.
              </p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmRejectOrder(null)}
                className="min-h-[44px] px-3 py-2 rounded-xl border border-slate-200 text-slate-700 font-bold text-sm hover:bg-slate-50 cursor-pointer"
              >
                Keep Order
              </button>
              <button
                type="button"
                disabled={processingId === confirmRejectOrder.id}
                onClick={() => handleRejectOrder(confirmRejectOrder.id)}
                className="min-h-[44px] px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-sm cursor-pointer disabled:opacity-50"
              >
                {processingId === confirmRejectOrder.id ? 'Rejecting...' : 'Confirm Reject'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
