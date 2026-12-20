import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { Order, OrderItem } from '../types';
import { formatShortDropLocation, formatShortId } from '../utils/formatters';
import { Bike, MapPin, Package, ShoppingBag, Target, User } from 'lucide-react';

export interface HistoryOrderListProps {
  orders: Order[];
  statusLabel: 'Delivered' | 'Cancelled' | 'In Transit';
  getTimestamp: (order: Order) => string | undefined | null;
}

const isSafeImageUrl = (url?: string | null): url is string => {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/')
  );
};

const getOrderItems = (order: Order): OrderItem[] => {
  if (Array.isArray(order.order_items) && order.order_items.length > 0) {
    return order.order_items;
  }
  const raw = (order as any).items;
  return Array.isArray(raw) ? raw : [];
};

const getDateGroupInfo = (iso?: string | null): { key: string; label: string; sortTs: number } => {
  if (!iso) {
    return { key: 'earlier', label: 'Earlier', sortTs: 0 };
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return { key: 'earlier', label: 'Earlier', sortTs: 0 };
  }

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const dateStart = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((todayStart - dateStart) / (24 * 60 * 60 * 1000));

  const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
    date.getDate()
  ).padStart(2, '0')}`;

  if (diffDays === 0) {
    return { key, label: 'Today', sortTs: dateStart };
  }
  if (diffDays === 1) {
    return { key, label: 'Yesterday', sortTs: dateStart };
  }

  const label = date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    ...(date.getFullYear() !== now.getFullYear() ? { year: 'numeric' } : {}),
  });

  return { key, label, sortTs: dateStart };
};

const formatOrderTime = (iso?: string | null): string => {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
};

const OrderRowThumbnail: React.FC<{ src?: string | null; alt: string }> = ({ src, alt }) => {
  const [failed, setFailed] = useState(false);

  if (!isSafeImageUrl(src) || failed) {
    return (
      <div className="w-12 h-12 rounded-xl bg-slate-100 border border-slate-200/70 flex items-center justify-center shrink-0">
        <Package className="w-5 h-5 text-slate-400" />
      </div>
    );
  }

  return (
    <div className="w-12 h-12 rounded-xl bg-slate-100 border border-slate-200/70 overflow-hidden shrink-0 flex items-center justify-center">
      <img
        src={src}
        alt={alt}
        loading="lazy"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover"
      />
    </div>
  );
};

export const HistoryOrderList: React.FC<HistoryOrderListProps> = ({
  orders,
  statusLabel,
  getTimestamp,
}) => {
  const groupsMap = new Map<string, { label: string; sortTs: number; orders: Order[] }>();

  for (const order of orders) {
    const ts = getTimestamp(order);
    const { key, label, sortTs } = getDateGroupInfo(ts);
    const existing = groupsMap.get(key);
    if (existing) {
      existing.orders.push(order);
    } else {
      groupsMap.set(key, { label, sortTs, orders: [order] });
    }
  }

  const groups = Array.from(groupsMap.entries())
    .map(([key, value]) => ({
      key,
      label: value.label,
      sortTs: value.sortTs,
      orders: value.orders.sort((a, b) => {
        const ta = new Date(getTimestamp(a) || 0).getTime() || 0;
        const tb = new Date(getTimestamp(b) || 0).getTime() || 0;
        return tb - ta;
      }),
    }))
    .sort((a, b) => b.sortTs - a.sortTs);

  return (
    <div className="space-y-4">
      {groups.map((group) => (
        <section
          key={group.key}
          className="bg-white rounded-none border border-slate-200/80 shadow-[0_1px_4px_rgba(15,23,42,0.04)] px-4 sm:px-5 pt-4 pb-1"
        >
          {/* Date Group Header */}
          <div className="flex items-center justify-between pb-1">
            <h2 className="text-[17px] sm:text-lg font-semibold text-[#111111] tracking-tight">
              {group.label}
            </h2>
          </div>

          {/* Flat Product Rows with Thin Horizontal Dividers */}
          <div className="divide-y divide-slate-200/80">
            {group.orders.map((order) => {
              const items = getOrderItems(order);
              const firstItem = items[0];
              const primaryName =
                firstItem?.product_name ||
                (firstItem as any)?.name ||
                'Order';
              const extraCount = items.length > 1 ? items.length - 1 : 0;
              const totalPcs =
                items.reduce((sum, item) => sum + (Number(item.quantity) || 1), 0) ||
                Number((order as any).item_count) ||
                1;
              const customerName =
                order.recipient_name || (order as any).customer_name || 'Customer';
              const isInTransit = statusLabel === 'In Transit';
              const riderName = order.delivery?.delivery_partner?.name || '';
              const displayPersonName = isInTransit
                ? riderName || 'Unassigned'
                : customerName;
              const deliveryStatus = (order.delivery?.status || '').toLowerCase();
              const orderStatus = (order.status || '').toLowerCase();
              const hasPickedUpAt = Boolean(order.delivery?.picked_up_at);
              const warehouseLabel =
                order.delivery?.delivery_partner?.current_hub?.trim() || 'Warehouse';
              const dropLabel = formatShortDropLocation(order);
              const fullDropAddress = [
                order.address_line1,
                order.address_line2,
                order.city,
                order.state,
                order.pincode,
              ]
                .filter(Boolean)
                .join(', ');
              const riderLineWidthClass =
                deliveryStatus === 'delivered'
                  ? 'flex-1'
                  : deliveryStatus === 'in_transit' || hasPickedUpAt || orderStatus === 'shipped'
                  ? 'w-[62%]'
                  : deliveryStatus === 'assigned'
                  ? 'w-[28%]'
                  : 'w-[12%]';
              const riderStatusTooltip =
                deliveryStatus === 'delivered'
                  ? 'Delivered'
                  : deliveryStatus === 'in_transit' || hasPickedUpAt || orderStatus === 'shipped'
                  ? 'In transit'
                  : deliveryStatus === 'assigned'
                  ? 'Assigned'
                  : 'At warehouse';
              const timeLabel = formatOrderTime(getTimestamp(order));

              return (
                <Link
                  key={order.id}
                  id={`${statusLabel.toLowerCase().replace(/\s+/g, '-')}-row-${order.id}`}
                  to={`/orders/${order.id}`}
                  className="block py-3.5 focus:outline-none"
                >
                  <div className="flex items-start gap-3">
                    <OrderRowThumbnail
                      src={firstItem?.product_image}
                      alt={primaryName}
                    />

                    {/* Middle: Product Name + Time */}
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-semibold text-[#111111] leading-snug truncate">
                        {primaryName}
                        {extraCount > 0 && (
                          <span className="text-xs font-medium text-slate-500 ml-1.5">
                            +{extraCount}
                          </span>
                        )}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5 leading-snug">
                        {timeLabel}
                      </p>
                    </div>

                    {/* Right: Status + Short Order ID */}
                    <div className="text-right shrink-0 pl-2">
                      {isInTransit ? (
                        <span className="inline-block px-2.5 py-0.5 rounded-md bg-[#FFF7E0] text-[#D98A00] text-[12px] sm:text-[13px] font-semibold leading-snug whitespace-nowrap">
                          In Transit
                        </span>
                      ) : (
                        <p className="text-[15px] font-semibold text-[#111111] leading-snug">
                          {statusLabel === 'Delivered' ? 'Shipped' : statusLabel}
                        </p>
                      )}
                      <p className="text-xs text-slate-500 font-mono-code mt-0.5 leading-snug">
                        #{formatShortId(order.id)}
                      </p>
                    </div>
                  </div>

                  {/* Bottom Meta Row: Pcs + Rider Name (In Transit) or Customer Name */}
                  <div className="mt-2.5 flex items-center gap-5 text-xs text-slate-600">
                    <span className="inline-flex items-center gap-1.5 shrink-0">
                      <ShoppingBag className="w-3.5 h-3.5 text-slate-700 stroke-[2] fill-none shrink-0" />
                      <span>{totalPcs} Pcs</span>
                    </span>
                    <span className="inline-flex items-center gap-1.5 min-w-0">
                      {isInTransit ? (
                        <Bike className="w-4 h-4 text-slate-700 stroke-[2.1] shrink-0" />
                      ) : (
                        <User className="w-3.5 h-3.5 text-slate-500 fill-slate-500/80 shrink-0" />
                      )}
                      <span className="truncate">{displayPersonName}</span>
                    </span>
                  </div>

                  {/* Transit Horizontal Dashed Line (In Transit rows only) */}
                  {isInTransit && (
                    <div
                      className="mt-3 pt-1"
                      aria-label={`Transit from ${warehouseLabel} to ${dropLabel} (${riderStatusTooltip})`}
                    >
                      <div className="relative flex items-center">
                        {/* Start: Warehouse origin target dot */}
                        <span
                          title={`Warehouse: ${warehouseLabel}`}
                          className="relative z-10 flex items-center justify-center shrink-0 text-[#E84C2B] bg-white"
                        >
                          <Target className="w-4 h-4 stroke-[2.2]" />
                        </span>

                        {/* Completed dashed segment */}
                        <div
                          className={`border-t-2 border-dashed border-[#E84C2B] mx-1.5 ${riderLineWidthClass}`}
                        />

                        {/* Middle: Rider live location dot */}
                        <span
                          title={
                            riderName
                              ? `Rider: ${riderName} · ${riderStatusTooltip}`
                              : `Rider: Unassigned · ${riderStatusTooltip}`
                          }
                          className="relative z-10 w-3.5 h-3.5 rounded-full border-[3px] border-[#E84C2B] bg-white shadow-[0_0_0_4px_rgba(232,76,43,0.18)] shrink-0"
                        />

                        {/* Remaining dashed segment */}
                        {deliveryStatus !== 'delivered' && (
                          <div className="border-t-2 border-dashed border-slate-300 mx-1.5 flex-1" />
                        )}

                        {/* End: Customer drop location pin */}
                        <span
                          title={`Drop location: ${fullDropAddress || dropLabel}`}
                          className="relative z-10 flex items-center justify-center shrink-0 text-slate-400 bg-white"
                        >
                          <MapPin className="w-4 h-4 stroke-[2]" />
                        </span>
                      </div>

                      <div className="mt-1.5 flex items-center justify-between gap-3 text-[11px] text-slate-500">
                        <span className="truncate max-w-[46%]" title={warehouseLabel}>
                          {warehouseLabel}
                        </span>
                        <span
                          className="truncate max-w-[46%] text-right"
                          title={fullDropAddress || dropLabel}
                        >
                          {dropLabel}
                        </span>
                      </div>
                    </div>
                  )}
                </Link>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
};

export const HistoryOrderListSkeleton: React.FC<{ groups?: number; rowsPerGroup?: number }> = ({
  groups = 2,
  rowsPerGroup = 3,
}) => {
  return (
    <div
      className="space-y-4"
      role="status"
      aria-live="polite"
      aria-label="Loading orders"
    >
      {Array.from({ length: groups }).map((_, groupIdx) => (
        <section
          key={groupIdx}
          className="bg-white rounded-none border border-slate-200/80 shadow-[0_1px_4px_rgba(15,23,42,0.04)] px-4 sm:px-5 pt-4 pb-1 animate-pulse"
        >
          {/* Date Group Header Skeleton */}
          <div className="flex items-center justify-between pb-2.5">
            <div className="h-5 w-24 rounded-xs bg-slate-200" />
          </div>

          {/* Order Row Skeletons */}
          <div className="divide-y divide-slate-200/80">
            {Array.from({ length: rowsPerGroup }).map((__, rowIdx) => (
              <div key={rowIdx} className="py-3.5">
                <div className="flex items-start gap-3">
                  {/* Thumbnail Skeleton */}
                  <div className="w-12 h-12 rounded-xl bg-slate-200/90 shrink-0" />

                  {/* Middle: Product Name + Time */}
                  <div className="min-w-0 flex-1 space-y-2 pt-0.5">
                    <div className="h-4 w-3/4 max-w-[190px] rounded-xs bg-slate-200" />
                    <div className="h-3 w-16 rounded-xs bg-slate-100" />
                  </div>

                  {/* Right: Status + Short Order ID */}
                  <div className="shrink-0 pl-2 flex flex-col items-end space-y-2 pt-0.5">
                    <div className="h-4 w-16 rounded-xs bg-slate-200" />
                    <div className="h-3 w-14 rounded-xs bg-slate-100" />
                  </div>
                </div>

                {/* Bottom Meta Row: Pcs + Customer Name */}
                <div className="mt-3 flex items-center gap-5">
                  <div className="h-3 w-14 rounded-xs bg-slate-100" />
                  <div className="h-3 w-28 rounded-xs bg-slate-100" />
                </div>
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
};

