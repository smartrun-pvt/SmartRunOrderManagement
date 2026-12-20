import React, { useState, useEffect, useCallback, useRef } from 'react';
import { supabase } from '../lib/supabaseClient';
import { Order } from '../types';
import { fetchOrdersList } from '../services/orderService';
import { formatCurrency } from '../utils/formatters';
import { HistoryOrderList, HistoryOrderListSkeleton } from '../components/HistoryOrderList';
import { OfflineBanner } from '../components/OfflineBanner';
import { useToast } from '../context/ToastContext';
import {
  formatErrorMessage,
  matchesOrderFilter,
  type OrderFilterOption,
} from '../utils/orderHelpers';
import { Sparkles, Search, RefreshCw, AlertCircle } from 'lucide-react';

export interface DeliveredOrdersPageProps {
  searchQuery?: string;
  filterOption?: OrderFilterOption;
  hideToolbar?: boolean;
  onSummaryChange?: (summary: { count: number; revenue: number }) => void;
}

export const DeliveredOrdersPage: React.FC<DeliveredOrdersPageProps> = ({
  searchQuery: externalSearchQuery,
  filterOption: externalFilterOption,
  hideToolbar = false,
  onSummaryChange,
}) => {
  const filterOption: OrderFilterOption = externalFilterOption ?? 'all';
  const { showToast } = useToast();
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [fromCache, setFromCache] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [internalSearchQuery, setInternalSearchQuery] = useState('');
  const searchQuery = externalSearchQuery !== undefined ? externalSearchQuery : internalSearchQuery;
  const setSearchQuery = setInternalSearchQuery;

  const seqRef = useRef(0);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const loadDeliveredOrders = useCallback(async (isSilent = false) => {
    const reqId = ++seqRef.current;
    if (!isSilent) setLoading(true);
    else setRefreshing(true);
    setError(null);

    try {
      const res = await fetchOrdersList({ status: 'delivered', pageSize: 150 });
      if (!mountedRef.current || reqId !== seqRef.current) return;
      setOrders(res.orders);
      setFromCache(res.fromCache);
    } catch (err) {
      if (!mountedRef.current || reqId !== seqRef.current) return;
      const msg = formatErrorMessage(err, 'Failed to load delivered orders');
      setError(msg);
      if (!isSilent) showToast(msg, 'error');
    } finally {
      if (mountedRef.current && reqId === seqRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, [showToast]);

  useEffect(() => {
    loadDeliveredOrders();

    const channel = supabase
      .channel('delivered_orders_realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders' },
        () => loadDeliveredOrders(true)
      )
      .subscribe();

    const handleVisibilityOrOnline = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        loadDeliveredOrders(true);
      }
    };
    const handleOnline = () => loadDeliveredOrders(true);

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityOrOnline);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('online', handleOnline);
    }

    return () => {
      supabase.removeChannel(channel);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityOrOnline);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('online', handleOnline);
      }
    };
  }, [loadDeliveredOrders]);

  const filteredOrders = orders.filter((o) => {
    if (!matchesOrderFilter(o, filterOption, o.delivered_at || o.updated_at || o.placed_at)) {
      return false;
    }
    if (!searchQuery.trim()) return true;
    const term = searchQuery.toLowerCase();
    const qNoHash = term.replace(/^#+/, '').trim();
    const partnerName = o.delivery?.delivery_partner?.name?.toLowerCase() || '';
    const itemMatch = Array.isArray(o.order_items)
      ? o.order_items.some((item) => item.product_name?.toLowerCase().includes(term))
      : false;
    return (
      o.recipient_name?.toLowerCase().includes(term) ||
      o.recipient_phone?.includes(term) ||
      (qNoHash ? o.id.toLowerCase().includes(qNoHash) : false) ||
      (qNoHash && o.short_id ? o.short_id.toLowerCase().includes(qNoHash) : false) ||
      o.city?.toLowerCase().includes(term) ||
      o.pincode?.includes(term) ||
      partnerName.includes(term) ||
      itemMatch
    );
  });

  const totalDeliveredRevenue = orders.reduce((sum, o) => sum + (o.total_amount || 0), 0);

  useEffect(() => {
    if (onSummaryChange) {
      onSummaryChange({ count: orders.length, revenue: totalDeliveredRevenue });
    }
  }, [orders.length, totalDeliveredRevenue, onSummaryChange]);

  return (
    <div className="space-y-4">
      <OfflineBanner visible={fromCache} />
      {error && (
        <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-xs sm:text-sm text-rose-800 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <span className="flex-1">{error}</span>
          <button
            type="button"
            onClick={() => loadDeliveredOrders(false)}
            className="text-xs font-semibold underline cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}
      {/* Standalone Search Toolbar (hidden when rendered inside unified History navbar) */}
      {!hideToolbar && (
        <div className="bg-white rounded-xl border border-slate-200 p-2.5 sm:p-3 shadow-2xs flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              id="input-search-delivered"
              type="text"
              placeholder="Search order id.."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 focus:bg-white transition"
            />
          </div>

          <div className="flex items-center justify-between sm:justify-end gap-2 shrink-0">
            <div className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold font-mono-code flex items-center gap-1.5">
              <span>{orders.length} delivered</span>
              <span className="text-emerald-400">•</span>
              <span className="font-bold">{formatCurrency(totalDeliveredRevenue)}</span>
            </div>

            <button
              id="btn-refresh-delivered"
              type="button"
              onClick={() => loadDeliveredOrders(true)}
              disabled={refreshing || loading}
              className="flex items-center justify-center p-2 text-xs font-semibold text-slate-700 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg transition active:scale-95 cursor-pointer"
              title="Refresh"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-emerald-600' : ''}`} />
            </button>
          </div>
        </div>
      )}

      {/* Content (items only — navbar and search bar never reload) */}
      {refreshing && !loading && (
        <div
          className="h-0.5 w-full bg-slate-200 overflow-hidden"
          role="progressbar"
          aria-label="Refreshing delivered orders"
        >
          <div className="h-full w-1/3 bg-[#d9541e] animate-pulse" />
        </div>
      )}

      {loading ? (
        <HistoryOrderListSkeleton groups={2} rowsPerGroup={3} />
      ) : filteredOrders.length === 0 ? (
        <div className="bg-white rounded-none border border-slate-200 p-12 text-center space-y-2.5">
          <div className="w-11 h-11 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center mx-auto text-slate-500">
            <Sparkles className="w-5 h-5" />
          </div>
          <h3 className="text-base font-semibold text-[#111111]">No Delivered Orders Yet</h3>
          <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
            {searchQuery || filterOption !== 'all'
              ? 'No delivered orders match your search or filter.'
              : 'Completed orders will appear here grouped by day.'}
          </p>
        </div>
      ) : (
        <HistoryOrderList
          orders={filteredOrders}
          statusLabel="Delivered"
          getTimestamp={(order) => order.delivered_at || order.updated_at || order.placed_at}
        />
      )}
    </div>
  );
};
