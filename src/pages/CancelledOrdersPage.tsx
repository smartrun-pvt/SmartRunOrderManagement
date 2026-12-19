import React, { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabaseClient';
import { Order } from '../types';
import { fetchOrdersList } from '../services/orderService';
import { HistoryOrderList } from '../components/HistoryOrderList';
import { XCircle, Search, RefreshCw } from 'lucide-react';

export interface CancelledOrdersPageProps {
  searchQuery?: string;
  hideToolbar?: boolean;
  onCountChange?: (count: number) => void;
}

export const CancelledOrdersPage: React.FC<CancelledOrdersPageProps> = ({
  searchQuery: externalSearchQuery,
  hideToolbar = false,
  onCountChange,
}) => {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [internalSearchQuery, setInternalSearchQuery] = useState('');
  const searchQuery = externalSearchQuery !== undefined ? externalSearchQuery : internalSearchQuery;
  const setSearchQuery = setInternalSearchQuery;

  const loadCancelledOrders = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true);

    try {
      const res = await fetchOrdersList({ status: 'cancelled', pageSize: 150 });
      setOrders(res.orders);
    } catch (err) {
      console.error('Failed to load cancelled orders from backend:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCancelledOrders();

    const channel = supabase
      .channel('cancelled_orders_realtime')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders' },
        () => loadCancelledOrders(true)
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [loadCancelledOrders]);

  const filteredOrders = orders.filter((o) => {
    if (!searchQuery.trim()) return true;
    const term = searchQuery.toLowerCase();
    const reason = (o.cancellation_reason || (o as any).cancel_reason || o.notes || '').toLowerCase();
    const itemMatch = Array.isArray(o.order_items)
      ? o.order_items.some((item) => item.product_name?.toLowerCase().includes(term))
      : false;
    return (
      o.recipient_name?.toLowerCase().includes(term) ||
      o.recipient_phone?.includes(term) ||
      o.id.toLowerCase().includes(term) ||
      reason.includes(term) ||
      o.city?.toLowerCase().includes(term) ||
      itemMatch
    );
  });

  useEffect(() => {
    if (onCountChange) {
      onCountChange(orders.length);
    }
  }, [orders.length, onCountChange]);

  return (
    <div className="space-y-4">
      {/* Standalone Search Toolbar (hidden when rendered inside unified History navbar) */}
      {!hideToolbar && (
        <div className="bg-white rounded-xl border border-slate-200 p-2.5 sm:p-3 shadow-2xs">
          <div className="relative w-full">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              id="input-search-cancelled"
              type="text"
              placeholder="Search cancelled archive by customer, phone, ID, reason..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-slate-50 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500 focus:bg-white transition"
            />
          </div>
        </div>
      )}

      {/* Content */}
      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
          <RefreshCw className="w-7 h-7 text-slate-500 animate-spin mx-auto mb-3" />
          <p className="text-sm font-medium text-slate-600">Loading cancelled orders...</p>
        </div>
      ) : filteredOrders.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-2.5">
          <div className="w-11 h-11 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center mx-auto text-slate-500">
            <XCircle className="w-5 h-5" />
          </div>
          <h3 className="text-base font-semibold text-[#111111]">No Cancelled Orders</h3>
          <p className="text-xs sm:text-sm text-slate-500 max-w-md mx-auto">
            {searchQuery
              ? 'No cancelled orders match your search criteria.'
              : 'Cancelled orders will appear here grouped by day.'}
          </p>
        </div>
      ) : (
        <HistoryOrderList
          orders={filteredOrders}
          statusLabel="Cancelled"
          getTimestamp={(order) => order.cancelled_at || order.updated_at || order.placed_at}
        />
      )}
    </div>
  );
};
