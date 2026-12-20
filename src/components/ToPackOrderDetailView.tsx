import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import { Order, OrderItem } from '../types';
import { formatCurrency, formatShortId } from '../utils/formatters';
import { OfflineBanner } from './OfflineBanner';
import {
  Check,
  ChevronLeft,
  Loader2,
  MapPin,
  MessageCircle,
  Package,
  Phone,
  X,
} from 'lucide-react';

export interface ToPackOrderDetailViewProps {
  order: Order;
  items: OrderItem[];
  fromCache: boolean;
  canReject: boolean;
  updating: boolean;
  onAcceptOrder: () => void;
  onRejectOrder: () => void;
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
      <div className="w-12 h-12 rounded-xl bg-slate-50 border border-slate-200/70 flex items-center justify-center shrink-0">
        <Package className="w-5 h-5 text-slate-400" />
      </div>
    );
  }

  return (
    <div className="w-12 h-12 rounded-xl bg-slate-50 border border-slate-200/70 overflow-hidden shrink-0">
      <img
        src={src}
        alt={alt}
        loading="lazy"
        referrerPolicy="no-referrer"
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
}> = ({ src, alt, fallbackText }) => {
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [src]);

  if (!isSafeImageUrl(src) || failed) {
    return (
      <div className="w-12 h-12 rounded-xl bg-slate-100 border border-slate-200/70 flex items-center justify-center text-sm font-semibold text-slate-700 shrink-0">
        {fallbackText}
      </div>
    );
  }

  return (
    <div className="w-12 h-12 rounded-xl bg-slate-100 border border-slate-200/70 overflow-hidden shrink-0">
      <img
        src={src}
        alt={alt}
        loading="lazy"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className="w-full h-full object-cover"
      />
    </div>
  );
};

const getOptionalAmount = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const num = Number(value);
  return Number.isFinite(num) ? num : null;
};

export const ToPackOrderDetailView: React.FC<ToPackOrderDetailViewProps> = ({
  order,
  items,
  fromCache,
  canReject,
  updating,
  onAcceptOrder,
  onRejectOrder,
}) => {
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

    const loadCustomerProfile = async () => {
      let emailToUse = typeof directEmail === 'string' ? directEmail.trim() : '';
      let avatarToUse: string | null = isSafeImageUrl(directAvatar) ? directAvatar : null;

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
          // Ignore if profiles table/columns are unavailable or restricted
        }
      }

      if (!avatarToUse && emailToUse) {
        avatarToUse = await buildGravatarUrl(emailToUse);
      }

      if (active) {
        setResolvedEmail(emailToUse);
        setResolvedAvatar(avatarToUse);
      }
    };

    loadCustomerProfile();

    return () => {
      active = false;
    };
  }, [order.id, order.user_id, directAvatar, directEmail]);

  const safeCustomerPhone = sanitizePhone(order.recipient_phone);
  const shortId = formatShortId(order.id);

  // Price breakdown strictly from real order / item fields
  const itemsSubtotal = items.reduce(
    (sum, item) => sum + (Number(item.price_at_purchase) || 0) * (Number(item.quantity) || 1),
    0
  );
  const orderAmount = Number(order.subtotal) || itemsSubtotal || Number(order.total_amount) || 0;
  const promoDiscount =
    getOptionalAmount(
      (order as any).coupon_discount ??
        (order as any).discount_amount ??
        (order as any).discount ??
        (order as any).promo_discount
    ) ?? 0;
  const deliveryFee = getOptionalAmount(
    (order as any).delivery_fee ??
      (order as any).delivery_charge ??
      (order as any).shipping_fee
  );
  const taxAmount = getOptionalAmount(
    (order as any).gst_amount ?? (order as any).tax_amount ?? (order as any).tax
  );
  const totalAmount = Number(order.total_amount) || Math.max(0, orderAmount - promoDiscount);

  return (
    <div
      id="to-pack-order-detail-view"
      className="max-w-md mx-auto pb-24 sm:pb-28 font-sans text-[#111111] space-y-3.5"
    >
      {/* Top Header */}
      <header className="flex items-center justify-between pt-1 pb-1">
        <Link
          id="to-pack-detail-back-btn"
          to="/orders"
          aria-label="Back to orders"
          className="w-10 h-10 rounded-xl bg-white border border-slate-200/70 shadow-[0_1px_4px_rgba(15,23,42,0.05)] flex items-center justify-center text-[#111111] hover:bg-slate-50 active:scale-95 transition"
        >
          <ChevronLeft className="w-5 h-5 stroke-[2]" />
        </Link>

        <h1 className="text-[17px] font-semibold text-[#111111] tracking-tight">
          Order Details
        </h1>

        <div className="w-10 h-10 shrink-0" aria-hidden="true" />
      </header>

      <OfflineBanner visible={fromCache} />

      {/* Card 1: Customer Info */}
      <section className="bg-white rounded-2xl border border-slate-200/70 shadow-[0_2px_10px_rgba(15,23,42,0.04)] p-4 sm:p-5">
        <h2 className="text-[16px] font-semibold text-[#111111] tracking-tight mb-3.5">
          Customer Info
        </h2>

        <div className="flex items-center gap-3">
          <AvatarBox
            src={resolvedAvatar}
            alt={customerName}
            fallbackText={getInitials(customerName)}
          />

          <div className="min-w-0 flex-1">
            <p className="text-[15px] font-semibold text-[#111111] leading-snug truncate">
              {customerName}
            </p>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {resolvedEmail || (order.city ? `${order.city}${order.pincode ? `, ${order.pincode}` : ''}` : `Order #${shortId}`)}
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
            <div
              className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center text-slate-400 shrink-0"
              aria-hidden="true"
            >
              <MessageCircle className="w-4 h-4" />
            </div>
          )}
        </div>

        <div className="mt-4 space-y-2.5 text-[13px] text-slate-600">
          <div className="flex items-start gap-2.5">
            <MapPin className="w-4 h-4 text-slate-500 shrink-0 mt-0.5" />
            {fullAddress ? (
              <a
                href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(fullAddress)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="leading-relaxed break-words hover:text-[#111111] hover:underline"
              >
                {fullAddress}
              </a>
            ) : (
              <span>No address provided</span>
            )}
          </div>

          <div className="flex items-center gap-2.5">
            <Phone className="w-4 h-4 text-slate-500 shrink-0" />
            {safeCustomerPhone ? (
              <a
                href={`tel:${safeCustomerPhone}`}
                className="text-slate-700 hover:text-[#111111] hover:underline font-medium tabular-nums"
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
        <h2 className="text-[16px] font-semibold text-[#111111] tracking-tight mb-3">
          Order Summary
        </h2>

        {items.length > 0 ? (
          <div className="divide-y divide-slate-100">
            {items.map((item) => {
              const qty = Number(item.quantity) || 1;
              const lineTotal = (Number(item.price_at_purchase) || 0) * qty;
              const variantMeta =
                (item as any).variant || (item as any).color || item.brand || '';
              const qtyText = `Qty: ${qty} ${item.unit || 'pcs'}${
                variantMeta ? ` / ${variantMeta}` : ''
              }`;
              const itemCode = item.sku ? `#${item.sku}` : `#${shortId}`;

              return (
                <div key={item.id} className="flex items-center gap-3 py-3 first:pt-1">
                  <ItemThumbnail src={item.product_image} alt={item.product_name} />

                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-semibold text-[#111111] leading-snug truncate">
                      {item.product_name}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5 truncate">{qtyText}</p>
                  </div>

                  <div className="text-right shrink-0 pl-2">
                    <p className="text-[14px] font-semibold text-[#111111] tabular-nums leading-snug">
                      {formatCurrency(lineTotal)}
                    </p>
                    <p className="text-[11px] text-slate-400 font-mono mt-0.5">{itemCode}</p>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-xs text-slate-400 py-3">No line items found for this order.</p>
        )}

        {/* Price Details */}
        <div className="mt-4 pt-4 border-t border-slate-100">
          <h3 className="text-[16px] font-semibold text-[#111111] tracking-tight mb-3">
            Price Details
          </h3>

          <div className="space-y-2.5 text-[13px]">
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Order Amount</span>
              <span className="font-semibold text-[#111111] tabular-nums">
                {formatCurrency(orderAmount)}
              </span>
            </div>

            {(promoDiscount > 0 || order.coupon_code) && (
              <div className="flex items-center justify-between">
                <span className="text-slate-600">
                  Promo-code{order.coupon_code ? ` (${order.coupon_code})` : ''}
                </span>
                <span className="font-semibold text-[#111111] tabular-nums">
                  {promoDiscount > 0 ? `-${formatCurrency(promoDiscount)}` : order.coupon_code}
                </span>
              </div>
            )}

            {deliveryFee !== null && (
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Delivery</span>
                <span className="font-semibold text-[#111111] tabular-nums">
                  {formatCurrency(deliveryFee)}
                </span>
              </div>
            )}

            {taxAmount !== null && (
              <div className="flex items-center justify-between">
                <span className="text-slate-600">Tax</span>
                <span className="font-semibold text-[#111111] tabular-nums">
                  {formatCurrency(taxAmount)}
                </span>
              </div>
            )}
          </div>

          <div className="mt-3.5 pt-3.5 border-t border-slate-100 flex items-center justify-between">
            <span className="text-[15px] font-semibold text-[#111111]">Total Amount</span>
            <span className="text-[22px] font-bold text-[#111111] tabular-nums tracking-tight">
              {formatCurrency(totalAmount)}
            </span>
          </div>
        </div>
      </section>

      {/* Bottom Sticky Action Bar (Reject Order | Accept Order) */}
      <div className="fixed bottom-[calc(3.75rem+env(safe-area-inset-bottom))] sm:bottom-[calc(4rem+env(safe-area-inset-bottom))] inset-x-0 z-30 bg-slate-50/95 backdrop-blur-xs border-t border-slate-200/70 px-3.5 sm:px-4 py-3 print:hidden">
        <div
          className={`max-w-md mx-auto ${
            canReject ? 'grid grid-cols-2 gap-3' : 'block'
          }`}
        >
          {canReject && (
            <button
              type="button"
              id="btn-to-pack-reject-order"
              onClick={onRejectOrder}
              disabled={updating}
              className="w-full h-12 px-4 rounded-xl bg-[#ff4747] hover:bg-[#ef3a3a] active:scale-[0.98] text-white text-[14px] font-semibold shadow-sm flex items-center justify-center gap-3 transition cursor-pointer disabled:opacity-50"
            >
              <span className="whitespace-nowrap">Reject Order</span>
              <span className="w-px h-5 bg-white/30 shrink-0" aria-hidden="true" />
              <X className="w-4 h-4 stroke-[2.5] shrink-0" />
            </button>
          )}

          <button
            type="button"
            id="btn-to-pack-accept-order"
            onClick={onAcceptOrder}
            disabled={updating}
            className="w-full h-12 px-4 rounded-xl bg-[#10b968] hover:bg-[#0ea35c] active:scale-[0.98] text-white text-[14px] font-semibold shadow-sm flex items-center justify-center gap-3 transition cursor-pointer disabled:opacity-50"
          >
            <span className="whitespace-nowrap">
              {updating ? 'Accepting...' : 'Accept Order'}
            </span>
            <span className="w-px h-5 bg-white/30 shrink-0" aria-hidden="true" />
            {updating ? (
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            ) : (
              <Check className="w-4 h-4 stroke-[2.5] shrink-0" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
