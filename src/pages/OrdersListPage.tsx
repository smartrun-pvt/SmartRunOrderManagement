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
  classifyOrderTab,
  formatErrorMessage,
  matchesOrderFilter,
  matchesOrderSearchQuery,
  mergeUniqueOrdersById,
  type OrderFilterOption,
} from '../utils/orderHelpers';
import {
  AlertCircle,
  Bell,
  Check,
  RefreshCw,
  Search,
  Truck,
  X,
} from 'lucide-react';
import { NavbarSearchFilter, type FilterOptionItem } from '../components/NavbarSearchFilter';
import { useNotifications } from '../context/NotificationContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { useSwipeGesture } from '../hooks/useSwipeGesture';
import { OfflineBanner } from '../components/OfflineBanner';
import { HistoryOrderList, HistoryOrderListSkeleton } from '../components/HistoryOrderList';

type OrderTab = 'to-pack' | 'on-the-way';

const TAB_ORDER: OrderTab[] = ['to-pack', 'on-the-way'];
const ACTIVE_ORDERS_PAGE_SIZE = 100;

const TO_PACK_FILTER_OPTIONS: FilterOptionItem[] = [
  { value: 'all', label: 'All Orders' },
  { value: 'pending_review', label: 'New / Pending' },
  { value: 'packing', label: 'Packing' },
  { value: 'packed', label: 'Packed / Ready' },
  { value: 'paid', label: 'Paid Online' },
  { value: 'cod', label: 'Cash / COD' },
];

const ON_THE_WAY_FILTER_OPTIONS: FilterOptionItem[] = [
  { value: 'all', label: 'All Orders' },
  { value: 'today', label: 'Today' },
  { value: 'paid', label: 'Paid Online' },
  { value: 'cod', label: 'Cash / COD' },
];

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

const getDeliveryTypeLabel = (order: Order): string =>
  (order as any).delivery_type || 'Express Delivery';

const getOrderAmountLabel = (order: Order): string => {
  const label = (order as any).amount_label;
  if (label) return String(label);
  const numericAmount =
    order.total_amount ?? (order as any).amount ?? order.subtotal ?? 0;
  return formatCurrency(numericAmount);
};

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
    return 'to-pack';
  }, [defaultTab, location.pathname, searchParams]);

  const [activeTab, setActiveTab] = useState<OrderTab>(resolveCurrentTab);
  const [slideDirection, setSlideDirection] = useState<'left' | 'right' | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterOption, setFilterOption] = useState<OrderFilterOption>('all');
  const [loading, setLoading] = useState<boolean>(true);
  const [loadingMore, setLoadingMore] = useState<boolean>(false);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [totalActiveCount, setTotalActiveCount] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState<boolean>(false);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [confirmRejectOrder, setConfirmRejectOrder] = useState<{
    id: string;
    shortId: string;
  } | null>(null);
  const pageRef = useRef(1);
  const isFetchingRef = useRef(false);
  const pendingRefetchRef = useRef(false);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const { canManageAdminActions } = useAuth();
  const { showToast } = useToast();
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
    const tabParam = searchParams.get('tab');
    if (tabParam === 'completed' || tabParam === 'done' || tabParam === 'delivered') {
      navigate('/delivered', { replace: true });
      return;
    }
    setActiveTab(resolveCurrentTab());
  }, [resolveCurrentTab, searchParams, navigate]);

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
      setFilterOption('all');
      if (tab === 'to-pack') {
        navigate('/orders', { replace: true });
      } else {
        navigate('/packing', { replace: true });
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
    if (isFetchingRef.current) {
      pendingRefetchRef.current = true;
      return;
    }
    isFetchingRef.current = true;
    pendingRefetchRef.current = false;

    if (isSilent) setRefreshing(true);
    else setLoading(true);
    setError(null);

    let shouldRefetch = false;
    try {
      const targetSize = Math.min(
        Math.max(1, pageRef.current) * ACTIVE_ORDERS_PAGE_SIZE,
        1000
      );
      const result = await fetchOrdersList({
        activeOnly: true,
        sortBy: 'placed_at_desc',
        page: 1,
        pageSize: targetSize,
      });
      if (!isMountedRef.current) return;
      setOrders(result.orders || []);
      setTotalActiveCount(result.totalCount ?? (result.orders || []).length);
      setFromCache(result.fromCache);
    } catch (err) {
      if (!isMountedRef.current) return;
      const msg = formatErrorMessage(err, 'Failed to load orders from database.');
      setError(msg);
      if (!isSilent) showToast(msg, 'error');
    } finally {
      if (isMountedRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
      isFetchingRef.current = false;
      if (pendingRefetchRef.current && isMountedRef.current) {
        pendingRefetchRef.current = false;
        shouldRefetch = true;
      }
    }

    if (shouldRefetch) {
      void loadOrders(true);
    }
  }, [showToast]);

  const handleLoadMore = useCallback(async () => {
    if (loadingMore || isFetchingRef.current || fromCache) return;
    const nextPage = pageRef.current + 1;
    setLoadingMore(true);
    setError(null);
    try {
      const result = await fetchOrdersList({
        activeOnly: true,
        sortBy: 'placed_at_desc',
        page: nextPage,
        pageSize: ACTIVE_ORDERS_PAGE_SIZE,
      });
      if (!isMountedRef.current) return;
      pageRef.current = nextPage;
      setOrders((prev) => mergeUniqueOrdersById(prev, result.orders || []));
      setTotalActiveCount(result.totalCount ?? totalActiveCount);
      setFromCache(result.fromCache);
    } catch (err) {
      if (!isMountedRef.current) return;
      const msg = formatErrorMessage(err, 'Failed to load more orders.');
      setError(msg);
      showToast(msg, 'error');
    } finally {
      if (isMountedRef.current) {
        setLoadingMore(false);
      }
    }
  }, [fromCache, loadingMore, showToast, totalActiveCount]);

  useEffect(() => {
    loadOrders(false);
  }, [loadOrders]);

  // Realtime sync + notification/focus/online event sync + 15s polling fallback
  useEffect(() => {
    const channel = supabase
      .channel('merged_orders_view_realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders' },
        () => loadOrders(true)
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'deliveries' },
        () => loadOrders(true)
      )
      .subscribe();

    const handleNewOrderEvent = () => loadOrders(true);
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        loadOrders(true);
      }
    };

    window.addEventListener('new-order-received', handleNewOrderEvent);
    window.addEventListener('order-status-changed', handleNewOrderEvent);
    window.addEventListener('order_status_updated', handleNewOrderEvent);
    window.addEventListener('rider_assigned', handleNewOrderEvent);
    window.addEventListener('online', handleNewOrderEvent);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    const pollInterval = setInterval(() => {
      loadOrders(true);
    }, 15000);

    return () => {
      supabase.removeChannel(channel);
      window.removeEventListener('new-order-received', handleNewOrderEvent);
      window.removeEventListener('order-status-changed', handleNewOrderEvent);
      window.removeEventListener('order_status_updated', handleNewOrderEvent);
      window.removeEventListener('rider_assigned', handleNewOrderEvent);
      window.removeEventListener('online', handleNewOrderEvent);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      clearInterval(pollInterval);
    };
  }, [loadOrders]);

  const handleStartPacking = async (order: Order) => {
    if (processingId) return;
    setProcessingId(order.id);
    setError(null);
    try {
      const updated = await updateOrderStatus(order.id, 'packing', {
        currentStatus: order.status,
      });
      setOrders((prev) => prev.map((o) => (o.id === order.id ? updated : o)));
      showToast(`Order #${formatShortId(order.id)} moved to packing.`, 'success');
    } catch (err) {
      const msg = formatErrorMessage(err, 'Failed to start packing order.');
      setError(msg);
      showToast(msg, 'error');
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
      const updated = await cancelOrderRPC(orderId, 'Rejected by store operator');
      setOrders((prev) => prev.map((o) => (o.id === orderId ? updated : o)));
      showToast(`Order #${formatShortId(orderId)} cancelled.`, 'success');
    } catch (err) {
      const msg = formatErrorMessage(err, 'Failed to reject order.');
      setError(msg);
      showToast(msg, 'error');
    } finally {
      setProcessingId(null);
    }
  };

  const toPackOrders = orders.filter((o) => classifyOrderTab(o) === 'to-pack');
  const onTheWayOrders = orders.filter((o) => classifyOrderTab(o) === 'on-the-way');
  const hasSearchQuery = searchQuery.trim().length > 0;
  const hasActiveFilter = filterOption !== 'all';
  const hasSearchOrFilter = hasSearchQuery || hasActiveFilter;
  const filteredToPackOrders = toPackOrders.filter(
    (o) =>
      matchesOrderSearchQuery(o, searchQuery) &&
      matchesOrderFilter(o, filterOption, o.placed_at)
  );
  const filteredOnTheWayOrders = onTheWayOrders.filter(
    (o) =>
      matchesOrderSearchQuery(o, searchQuery) &&
      matchesOrderFilter(
        o,
        filterOption,
        o.delivery?.picked_up_at || o.shipped_at || o.updated_at || o.placed_at
      )
  );

  const counts = {
    toPack: toPackOrders.length,
    onTheWay: onTheWayOrders.length,
  };

  const sliderTranslateClass =
    activeTab === 'to-pack' ? 'translate-x-0' : 'translate-x-full';

  return (
    <div
      {...swipeHandlers}
      id="view-orders"
      className="space-y-3.5 touch-pan-y min-h-[75vh] pt-[120px] sm:pt-[64px] pb-4 overflow-x-clip no-scrollbar"
    >
      {/* Unified Grey Fixed Navbar (matches History page navbar): 1 line on tablet/laptop (Tabs left, Search right), 2 lines on phone (Tabs top, Search below) */}
      <header
        id="orders-unified-navbar"
        className="fixed top-0 inset-x-0 z-30 bg-slate-200 pt-safe border-b border-slate-300 shadow-2xs"
      >
        <div className="w-full max-w-7xl mx-auto px-3 sm:px-6 pt-2 pb-3 sm:py-4 sm:min-h-[76px] flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 sm:gap-4">
          {/* Tabs: 1st line on phone, left side on tablet/laptop */}
          <div
            id="orders-top-navbar"
            role="tablist"
            aria-label="Orders stages navigation"
            className="order-1 relative grid grid-cols-2 sm:inline-grid shrink-0 w-full sm:w-auto sm:min-w-[260px]"
          >
            {/* Seamless Sliding Burnt Orange Underline */}
            <div
              aria-hidden="true"
              className={`absolute bottom-0 left-0 w-1/2 h-[3px] bg-[#d9541e] transition-transform duration-300 ease-out pointer-events-none ${sliderTranslateClass}`}
            />

            <button
              type="button"
              id="filter-btn-to-pack"
              role="tab"
              aria-selected={activeTab === 'to-pack'}
              onClick={() => handleTabChange('to-pack')}
              className={`px-3 py-3.5 sm:py-2.5 min-h-[52px] sm:min-h-[44px] flex items-center justify-center gap-1.5 text-xs sm:text-sm tracking-wide cursor-pointer select-none whitespace-nowrap bg-transparent focus:outline-none ${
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
              role="tab"
              aria-selected={activeTab === 'on-the-way'}
              onClick={() => handleTabChange('on-the-way')}
              className={`px-3 py-3.5 sm:py-2.5 min-h-[52px] sm:min-h-[44px] flex items-center justify-center gap-1.5 text-xs sm:text-sm tracking-wide cursor-pointer select-none whitespace-nowrap bg-transparent focus:outline-none ${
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
          </div>

          {/* Search Bar + Blue Filter Dropdown: 2nd line on phone, right side on tablet/laptop */}
          <NavbarSearchFilter
            inputId={activeTab === 'to-pack' ? 'input-search-to-pack' : 'input-search-on-the-way'}
            filterButtonId={activeTab === 'to-pack' ? 'btn-filter-to-pack' : 'btn-filter-on-the-way'}
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            searchAriaLabel={activeTab === 'to-pack' ? 'Search To Pack orders' : 'Search On The Way orders'}
            placeholder="Search order id.."
            filterValue={filterOption}
            filterOptions={activeTab === 'to-pack' ? TO_PACK_FILTER_OPTIONS : ON_THE_WAY_FILTER_OPTIONS}
            onFilterChange={setFilterOption}
            filterAriaLabel={activeTab === 'to-pack' ? 'Filter To Pack orders' : 'Filter On The Way orders'}
          />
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

      <OfflineBanner visible={fromCache} />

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
        activeTab === 'on-the-way' ? (
          <HistoryOrderListSkeleton groups={2} rowsPerGroup={3} />
        ) : (
          <div className="bg-white rounded-2xl border border-slate-100 shadow-sm p-10 text-center">
            <RefreshCw className="w-7 h-7 text-blue-600 animate-spin mx-auto mb-3" />
            <p className="text-sm font-bold text-slate-700">Loading live orders...</p>
          </div>
        )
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
              {filteredToPackOrders.length === 0 ? (
                <div className="md:col-span-2 min-h-[55vh] flex flex-col items-center justify-center px-6 py-12 text-center">
                  {hasSearchOrFilter ? (
                    <>
                      <p className="text-sm font-bold text-slate-700">No matching orders</p>
                      <p className="text-xs text-slate-400 mt-1">
                        Try a different order ID, filter, product, or customer name.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setSearchQuery('');
                          setFilterOption('all');
                        }}
                        className="mt-4 inline-flex items-center gap-1.5 px-4 py-2 bg-slate-100 text-slate-700 text-xs font-bold rounded-xl border border-slate-200 active:scale-95 transition cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>Clear Filters</span>
                      </button>
                    </>
                  ) : (
                    <>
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
                    </>
                  )}
                </div>
              ) : (
                filteredToPackOrders.map((order) => {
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
                      <div className={canManageAdminActions ? 'grid grid-cols-5 gap-2 pt-1 mt-auto' : 'pt-1 mt-auto'}>
                        {canManageAdminActions && (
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
                        )}

                        <button
                          type="button"
                          id={`btn-accept-order-${order.id}`}
                          disabled={isBusy}
                          onClick={() => handleStartPacking(order)}
                          className={`${
                            canManageAdminActions ? 'col-span-3' : 'w-full'
                          } min-h-[48px] px-3 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white font-bold text-sm shadow-md shadow-emerald-500/25 flex items-center justify-center gap-2 active:scale-[0.98] transition cursor-pointer disabled:opacity-50`}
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
            <div id="sublist-on-the-way" className="space-y-4">
              {refreshing && !loading && (
                <div
                  className="h-0.5 w-full bg-slate-200 overflow-hidden"
                  role="progressbar"
                  aria-label="Refreshing in transit orders"
                >
                  <div className="h-full w-1/3 bg-[#d9541e] animate-pulse" />
                </div>
              )}

              {filteredOnTheWayOrders.length === 0 ? (
                <div className="min-h-[55vh] flex flex-col items-center justify-center px-6 py-12 text-center space-y-2.5">
                  <div className="w-11 h-11 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center mx-auto text-slate-500">
                    {hasSearchOrFilter ? (
                      <Search className="w-5 h-5" />
                    ) : (
                      <Truck className="w-5 h-5" />
                    )}
                  </div>
                  <h3 className="text-base font-semibold text-[#111111]">
                    {hasSearchOrFilter ? 'No Matching Orders In Transit' : 'No Orders In Transit'}
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
                    {hasSearchOrFilter
                      ? 'Try a different order ID, filter, rider, or location.'
                      : 'Only orders assigned to a rider, picked up, and out for delivery will appear here.'}
                  </p>
                  {hasSearchOrFilter && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setFilterOption('all');
                      }}
                      className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 bg-slate-100 text-slate-700 text-xs font-semibold rounded-lg border border-slate-200 active:scale-95 transition cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Clear Filters</span>
                    </button>
                  )}
                </div>
              ) : (
                <HistoryOrderList
                  orders={filteredOnTheWayOrders}
                  statusLabel="In Transit"
                  getTimestamp={(order) =>
                    order.delivery?.picked_up_at ||
                    order.shipped_at ||
                    order.updated_at ||
                    order.placed_at
                  }
                />
              )}
            </div>
          )}

          {!fromCache && orders.length < totalActiveCount && (
            <div className="pt-1 pb-2 flex flex-col items-center gap-2">
              <p className="text-xs text-slate-500">
                Showing {orders.length} of {totalActiveCount} active orders
              </p>
              <button
                type="button"
                id="btn-load-more-orders"
                onClick={handleLoadMore}
                disabled={loadingMore}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-white hover:bg-slate-50 text-slate-800 text-xs font-bold rounded-xl border border-slate-200 shadow-2xs active:scale-95 transition cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingMore ? 'animate-spin' : ''}`} />
                <span>{loadingMore ? 'Loading...' : 'Load more orders'}</span>
              </button>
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
