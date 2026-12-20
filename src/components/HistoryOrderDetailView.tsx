import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import { Delivery, Order, OrderItem } from '../types';
import { markRefundCompletedRPC } from '../services/orderService';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { formatErrorMessage } from '../utils/orderHelpers';
import { formatCurrency, formatDateTime, formatShortId } from '../utils/formatters';
import {
  Bike,
  ChevronLeft,
  MapPin,
  MessageCircle,
  Package,
  Phone,
  Star,
  CheckCircle2,
} from 'lucide-react';

interface HistoryOrderDetailViewProps {
  order: Order;
  items: OrderItem[];
  delivery: Delivery | null;
  variant: 'delivered' | 'cancelled';
  onOrderUpdated?: (updated: Order) => void;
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

const sanitizePhone = (phone?: string | null): string => {
  if (!phone || typeof phone !== 'string') return '';
  return phone.replace(/[^\d+]/g, '');
};

const getInitials = (name?: string | null): string => {
  const cleaned = (name || '').trim();
  if (!cleaned) return 'CU';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

const buildGravatarUrl = async (email: string): Promise<string | null> => {
  const normalized = email.trim().toLowerCase();
  if (!normalized || !normalized.includes('@')) return null;
  if (typeof window === 'undefined' || !window.crypto?.subtle) return null;
  try {
    const encoded = new TextEncoder().encode(normalized);
    const hashBuffer = await window.crypto.subtle.digest('SHA-256', encoded);
    const hashHex = Array.from(new Uint8Array(hashBuffer))
      .map((byte) => byte.toString(16).padStart(2, '0'))
      .join('');
    return `https://www.gravatar.com/avatar/${hashHex}?d=404&s=160`;
  } catch {
    return null;
  }
};

const ItemThumbnail: React.FC<{ src?: string | null; alt: string }> = ({ src, alt }) => {
  const [failed, setFailed] = useState(false);

  if (!isSafeImageUrl(src) || failed) {
    return (
      <div className="w-14 h-14 rounded-xl bg-slate-100 border border-slate-200/70 flex items-center justify-center shrink-0">
        <Package className="w-5 h-5 text-slate-400" />
      </div>
    );
  }

  return (
    <div className="w-14 h-14 rounded-xl bg-slate-100 border border-slate-200/70 overflow-hidden shrink-0">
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

const AvatarBox: React.FC<{
  src?: string | null;
  alt: string;
  fallbackText: string;
  isRider?: boolean;
}> = ({ src, alt, fallbackText, isRider }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (isSafeImageUrl(src) && !failed) {
    return (
      <div className="w-12 h-12 rounded-xl bg-slate-100 border border-slate-200/70 overflow-hidden shrink-0">
        <img
          src={src}
          alt={alt}
          onError={() => setFailed(true)}
          className="w-full h-full object-cover"
        />
      </div>
    );
  }

  return (
    <div className="w-12 h-12 rounded-xl bg-slate-100 border border-slate-200/70 flex items-center justify-center shrink-0 text-slate-700 font-semibold text-sm">
      {isRider ? <Bike className="w-5 h-5 text-slate-600" /> : fallbackText}
    </div>
  );
};

export const HistoryOrderDetailView: React.FC<HistoryOrderDetailViewProps> = ({
  order,
  items,
  delivery,
  variant,
  onOrderUpdated,
}) => {
  const { canManageAdminActions } = useAuth();
  const { showToast } = useToast();
  const [refunding, setRefunding] = useState(false);
  const isDelivered = variant === 'delivered';
  const isCancelled = variant === 'cancelled';

  const handleMarkRefundCompleted = async () => {
    setRefunding(true);
    try {
      const updated = await markRefundCompletedRPC(order.id);
      showToast('Refund marked completed.', 'success');
      if (onOrderUpdated) onOrderUpdated(updated);
    } catch (err) {
      showToast(formatErrorMessage(err, 'Failed to mark refund completed'), 'error');
    } finally {
      setRefunding(false);
    }
  };

  const fullAddress = [
    order.address_line1,
    order.address_line2,
    order.city,
    order.state,
    order.pincode,
  ]
    .filter(Boolean)
    .join(', ');

  const customerName = order.recipient_name || (order as any).customer_name || 'Customer';
  const directEmail =
    (order as any).customer_email || (order as any).email || (order as any).recipient_email || '';
  const directAvatar =
    (order as any).customer_avatar ||
    (order as any).avatar_url ||
    (order as any).photo_url ||
    (order as any).profile_picture ||
    (order as any).user_avatar ||
    null;

  const [resolvedEmail, setResolvedEmail] = useState<string>(directEmail);
  const [resolvedAvatar, setResolvedAvatar] = useState<string | null>(
    isSafeImageUrl(directAvatar) ? directAvatar : null
  );

  useEffect(() => {
    let active = true;

    const loadCustomerAvatar = async () => {
      let emailToUse = typeof directEmail === 'string' ? directEmail.trim() : '';
      let avatarToUse: string | null = isSafeImageUrl(directAvatar) ? directAvatar : null;

      // 1. If missing stored avatar or email, look up customer profile on our server when user_id exists
      if ((!avatarToUse || !emailToUse) && order.user_id) {
        try {
          const { data: profileData, error: profileError } = await supabase
            .from('profiles')
            .select('avatar_url, photo_url, profile_picture, picture, email')
            .eq('id', order.user_id)
            .maybeSingle();

          if (!profileError && profileData) {
            const serverAvatar =
              (profileData as any).avatar_url ||
              (profileData as any).photo_url ||
              (profileData as any).profile_picture ||
              (profileData as any).picture ||
              null;
            if (!avatarToUse && isSafeImageUrl(serverAvatar)) {
              avatarToUse = serverAvatar;
            }
            if (!emailToUse && typeof (profileData as any).email === 'string') {
              emailToUse = (profileData as any).email.trim();
            }
          }
        } catch {
          // Silently fall back if profiles table or columns are unavailable/restricted
        }
      }

      // 2. If still no stored photo URL and we have an email, try Gravatar (?d=404 falls back cleanly to initials)
      if (!avatarToUse && emailToUse) {
        avatarToUse = await buildGravatarUrl(emailToUse);
      }

      if (active) {
        setResolvedEmail(emailToUse);
        setResolvedAvatar(avatarToUse);
      }
    };

    loadCustomerAvatar();

    return () => {
      active = false;
    };
  }, [order.id, order.user_id, directAvatar, directEmail]);

  const customerEmail = resolvedEmail;
  const customerAvatar = resolvedAvatar;
  const safeCustomerPhone = sanitizePhone(order.recipient_phone);

  // Rider info resolution (strictly from real delivery/order data)
  const rider = delivery?.delivery_partner || null;
  const hasAssignedRider = Boolean(
    rider ||
      delivery?.delivery_partner_id ||
      (order as any).delivery_partner_id ||
      (order as any).rider_id
  );
  const safeRiderPhone = sanitizePhone(rider?.phone);
  const showRiderCard = isDelivered || (isCancelled && hasAssignedRider);

  // Pricing calculation strictly from real order / line items
  const itemsSubtotal = items.reduce(
    (sum, item) => sum + (Number(item.price_at_purchase) || 0) * (Number(item.quantity) || 0),
    0
  );
  const itemsMrpTotal = items.reduce((sum, item) => {
    const qty = Number(item.quantity) || 0;
    const price = Number(item.price_at_purchase) || 0;
    const mrp = Number((item as any).mrp ?? (item as any).original_price ?? price) || price;
    return sum + Math.max(mrp, price) * qty;
  }, 0);
  const computedItemDiscount = Math.max(0, itemsMrpTotal - itemsSubtotal);
  const explicitItemDiscount =
    Number((order as any).item_discount ?? (order as any).product_discount ?? 0) || 0;
  const itemDiscount = explicitItemDiscount > 0 ? explicitItemDiscount : computedItemDiscount;
  const itemsTotal =
    explicitItemDiscount > 0
      ? (Number(order.subtotal) || itemsSubtotal || Number(order.total_amount) || 0) +
        explicitItemDiscount
      : itemsMrpTotal > itemsSubtotal
      ? itemsMrpTotal
      : Number(order.subtotal) || itemsSubtotal || Number(order.total_amount) || 0;

  const deliveryFee =
    Number(
      (order as any).delivery_fee ??
        (order as any).delivery_charge ??
        (order as any).shipping_fee ??
        0
    ) || 0;
  const platformPackingFee =
    Number(
      (order as any).platform_fee ??
        (order as any).packing_charge ??
        (order as any).platform_packing_charges ??
        0
    ) || 0;
  const handlingCharges =
    Number(
      (order as any).handling_charge ??
        (order as any).handling_fee ??
        (order as any).handling_charges ??
        0
    ) || 0;
  const couponDiscount =
    Number(
      (order as any).coupon_discount ??
        (order as any).discount_amount ??
        (order as any).discount ??
        (order as any).promo_discount ??
        0
    ) || 0;
  const explicitTaxAmount =
    Number((order as any).gst_amount ?? (order as any).tax_amount ?? (order as any).tax ?? 0) || 0;
  const totalAmount =
    Number(order.total_amount) ||
    Math.max(
      0,
      itemsTotal - itemDiscount - couponDiscount + deliveryFee + platformPackingFee + handlingCharges
    );
  const gstIncludedAmount =
    explicitTaxAmount > 0
      ? Math.round(explicitTaxAmount)
      : Math.round(totalAmount - totalAmount / 1.18);

  const cancelReason = order.cancel_reason || order.cancellation_reason || '';
  const shortId = formatShortId(order.id);
  const backTarget = isCancelled ? '/cancelled' : '/delivered';

  return (
    <div className="max-w-md mx-auto pb-10 font-sans text-[#111111] space-y-4">
      {/* Top Header */}
      <header className="flex items-center justify-between pt-1 pb-1">
        <Link
          id="history-detail-back-btn"
          to={backTarget}
          aria-label="Back to orders"
          className="w-10 h-10 flex items-center justify-center text-[#111111] active:opacity-60 transition -ml-2"
        >
          <ChevronLeft className="w-6 h-6 stroke-[2]" />
        </Link>

        <h1 className="text-[17px] font-semibold text-[#111111] tracking-tight">
          Order Details
        </h1>

        <div className="w-10 h-10 shrink-0" aria-hidden="true" />
      </header>

      {/* Card 1: Customer Info */}
      <section className="bg-white rounded-2xl border border-slate-200/70 shadow-[0_2px_10px_rgba(15,23,42,0.04)] p-4 sm:p-5">
        <h2 className="text-[16px] font-semibold text-[#111111] tracking-tight mb-4">
          Customer Info
        </h2>

        <div className="flex items-center gap-3">
          <AvatarBox
            src={customerAvatar}
            alt={customerName}
            fallbackText={getInitials(customerName)}
          />

          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold text-[#111111] leading-snug truncate">
              {customerName}
            </p>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {customerEmail || order.city || 'Customer'}
            </p>
          </div>

          {safeCustomerPhone ? (
            <a
              href={`sms:${safeCustomerPhone}`}
              aria-label={`Message ${customerName}`}
              className="w-10 h-10 rounded-xl bg-slate-100 hover:bg-slate-200/80 flex items-center justify-center text-[#111111] shrink-0 transition active:scale-95"
            >
              <MessageCircle className="w-4 h-4 fill-[#111111] text-[#111111]" />
            </a>
          ) : (
            <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center text-slate-400 shrink-0">
              <MessageCircle className="w-4 h-4" />
            </div>
          )}
        </div>

        <div className="mt-4 space-y-2.5 text-xs sm:text-[13px] text-slate-600">
          <div className="flex items-start gap-2.5">
            <MapPin className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
            <span className="leading-relaxed break-words">
              {fullAddress || 'No address provided'}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <Phone className="w-4 h-4 text-slate-500 shrink-0" />
            {safeCustomerPhone ? (
              <a
                href={`tel:${safeCustomerPhone}`}
                className="text-slate-700 hover:text-[#111111] hover:underline font-medium"
              >
                {order.recipient_phone}
              </a>
            ) : (
              <span>No phone provided</span>
            )}
          </div>
        </div>
      </section>

      {/* Card 2: Order Summary + Price Details */}
      <section className="bg-white rounded-2xl border border-slate-200/70 shadow-[0_2px_10px_rgba(15,23,42,0.04)] p-4 sm:p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-[16px] font-semibold text-[#111111] tracking-tight">
            Order Summary
          </h2>
          {isCancelled && (
            <span className="text-xs font-semibold text-red-600">Cancelled</span>
          )}
        </div>

        {/* Product Rows */}
        <div className="divide-y divide-slate-100">
          {items.length > 0 ? (
            items.map((item) => {
              const unitQty = item.quantity || 1;
              const lineTotal = (Number(item.price_at_purchase) || 0) * unitQty;
              const variantText =
                (item as any).size || (item as any).color || (item as any).variant || '';
              const unitLabel = item.unit ? `${unitQty} ${item.unit}` : `${unitQty} pcs`;

              return (
                <div key={item.id} className="flex items-start gap-3 py-3 first:pt-1">
                  <ItemThumbnail src={item.product_image} alt={item.product_name} />

                  <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-semibold text-[#111111] leading-snug truncate">
                      {item.product_name}
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      Qty: {unitLabel}
                      {variantText ? ` / ${variantText}` : ''}
                    </p>
                  </div>

                  <div className="text-right shrink-0 pl-2">
                    <p className="text-[15px] font-semibold text-[#111111] leading-snug">
                      {formatCurrency(lineTotal)}
                    </p>
                    <p className="text-xs text-slate-400 font-mono-code mt-1">#{shortId}</p>
                  </div>
                </div>
              );
            })
          ) : (
            <p className="text-xs text-slate-500 py-3">No line items recorded.</p>
          )}
        </div>

        {/* Price Details */}
        <div className="border-t border-slate-100 mt-3 pt-4">
          <h3 className="text-[16px] font-semibold text-[#111111] tracking-tight mb-3.5">
            Price Details
          </h3>

          <div className="space-y-2.5 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Items Total</span>
              <span className="font-medium text-[#111111]">{formatCurrency(itemsTotal)}</span>
            </div>

            <div className="flex items-center justify-between">
              <span className={itemDiscount > 0 ? 'text-emerald-700 font-medium' : 'text-slate-500'}>
                Item Discount
              </span>
              <span className={itemDiscount > 0 ? 'font-medium text-emerald-700' : 'font-medium text-[#111111]'}>
                -{itemDiscount > 0 ? formatCurrency(itemDiscount) : '₹0'}
              </span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-500">Delivery Partner Fee</span>
              {deliveryFee > 0 ? (
                <span className="font-medium text-[#111111]">{formatCurrency(deliveryFee)}</span>
              ) : (
                <span className="inline-flex items-center gap-1.5">
                  <span className="text-slate-400 line-through">₹40</span>
                  <span className="font-semibold text-emerald-700">FREE</span>
                </span>
              )}
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-500">Platform &amp; Packing Charges</span>
              {platformPackingFee > 0 ? (
                <span className="font-medium text-[#111111]">
                  {formatCurrency(platformPackingFee)}
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5">
                  <span className="text-slate-400 line-through">₹15</span>
                  <span className="font-semibold text-emerald-700">FREE</span>
                </span>
              )}
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-500">Handling Charges</span>
              {handlingCharges > 0 ? (
                <span className="font-medium text-[#111111]">
                  {formatCurrency(handlingCharges)}
                </span>
              ) : (
                <span className="font-semibold text-emerald-700">FREE</span>
              )}
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-500">GST (18%)</span>
              <span className="font-medium text-[#111111]">
                Included (₹{gstIncludedAmount.toLocaleString('en-IN')})
              </span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-slate-500">
                Coupon Discount{order.coupon_code ? ` (${order.coupon_code})` : ''}
              </span>
              <span className={couponDiscount > 0 ? 'font-medium text-emerald-700' : 'font-medium text-[#111111]'}>
                -{couponDiscount > 0 ? formatCurrency(couponDiscount) : '₹0'}
              </span>
            </div>
          </div>

          <div className="border-t border-slate-100 mt-4 pt-3.5 flex items-center justify-between">
            <span className="text-[15px] font-semibold text-[#111111]">Total Amount</span>
            <span className="text-xl font-bold text-[#111111] tracking-tight">
              {formatCurrency(totalAmount)}
            </span>
          </div>

          {isCancelled && cancelReason && (
            <div className="mt-4 pt-3 border-t border-red-100 text-xs text-red-600 leading-relaxed">
              <span className="font-semibold">Reason: </span>
              <span>{cancelReason}</span>
            </div>
          )}

          {(order.delivered_at || delivery?.delivered_at || order.cancelled_at) && (
            <p className="mt-3 text-[11px] text-slate-400">
              {isDelivered
                ? `Delivered: ${formatDateTime(delivery?.delivered_at || order.delivered_at)}`
                : `Cancelled: ${formatDateTime(order.cancelled_at || order.updated_at)}`}
            </p>
          )}
        </div>
      </section>

      {/* Cancelled Status Tag: Red & White Rectangle matching Delivered/Shipped tag */}
      {isCancelled && (
        <div className="pt-1 space-y-2.5">
          <div
            id="btn-cancelled-status-tag"
            className="w-full rounded-none bg-red-600 text-white font-bold text-sm tracking-wide py-3.5 px-4 border border-red-700/40 shadow-[0_1px_4px_rgba(15,23,42,0.06)] text-center select-none"
          >
            Canceled
          </div>
          {canManageAdminActions && order.refund_status === 'pending' && (
            <button
              id="btn-mark-refund-completed"
              type="button"
              onClick={handleMarkRefundCompleted}
              disabled={refunding}
              className="w-full py-3 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{refunding ? 'Updating Refund...' : 'Mark Refund Completed'}</span>
            </button>
          )}
          {order.refund_status === 'completed' && (
            <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold text-center">
              Refund Completed
            </div>
          )}
        </div>
      )}

      {/* Card 3: Rider Info (below Order Summary; always shown on Delivered; only shown on Cancelled if a rider was assigned) */}
      {showRiderCard && (
        <section
          id="history-detail-rider-card"
          className="bg-white rounded-2xl border border-slate-200/70 shadow-[0_2px_10px_rgba(15,23,42,0.04)] p-4 sm:p-5"
        >
          <h2 className="text-[16px] font-semibold text-[#111111] tracking-tight mb-3.5">
            Rider Info
          </h2>

          {hasAssignedRider ? (
            <>
              <div className="flex items-center gap-3">
                <AvatarBox
                  src={rider?.avatar_url}
                  alt={rider?.name || 'Assigned Rider'}
                  fallbackText="RD"
                  isRider
                />

                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold text-[#111111] leading-snug truncate">
                    {rider?.name || 'Assigned Rider'}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5 truncate capitalize">
                    {[rider?.vehicle_type, rider?.vehicle_number].filter(Boolean).join(' • ') ||
                      'Delivery Partner'}
                  </p>
                </div>

                {safeRiderPhone && (
                  <a
                    href={`tel:${safeRiderPhone}`}
                    aria-label={`Call ${rider?.name || 'rider'}`}
                    className="w-10 h-10 rounded-xl bg-slate-100 hover:bg-slate-200/80 flex items-center justify-center text-[#111111] shrink-0 transition active:scale-95"
                  >
                    <Phone className="w-4 h-4 text-[#111111]" />
                  </a>
                )}
              </div>

              <div className="mt-3.5 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs sm:text-[13px] text-slate-600">
                {rider?.phone && (
                  <div className="flex items-center gap-2">
                    <Phone className="w-3.5 h-3.5 text-slate-500 shrink-0" />
                    <a
                      href={`tel:${safeRiderPhone}`}
                      className="text-slate-700 hover:underline font-medium"
                    >
                      {rider.phone}
                    </a>
                  </div>
                )}

                {typeof rider?.rating === 'number' && rider.rating > 0 && (
                  <div className="flex items-center gap-1">
                    <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-400 shrink-0" />
                    <span className="font-medium text-slate-700">{rider.rating.toFixed(1)}</span>
                  </div>
                )}
              </div>
            </>
          ) : (
            <div className="flex items-center gap-3 text-xs sm:text-[13px] text-slate-500">
              <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center shrink-0">
                <Bike className="w-4 h-4 text-slate-400" />
              </div>
              <span>No rider details recorded for this order.</span>
            </div>
          )}
        </section>
      )}

      {/* Delivered Status Tag: Yellow Rectangle "Shipped" Confirmation Tag */}
      {isDelivered && (
        <div className="pt-1">
          <div
            id="btn-delivered-shipped-status"
            className="w-full rounded-none bg-[#FACC15] text-[#111111] font-bold text-sm tracking-wide py-3.5 px-4 border border-yellow-500/40 shadow-[0_1px_4px_rgba(15,23,42,0.06)] text-center select-none"
          >
            Shipped
          </div>
        </div>
      )}
    </div>
  );
};
