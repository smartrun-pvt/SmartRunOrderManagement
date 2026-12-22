import React, { useEffect, useState, useRef } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import { Order, OrderItem, Delivery } from '../types';
import {
  fetchOrderByIdWithMeta,
  updateOrderStatus,
  cancelOrderRPC,
} from '../services/orderService';
import {
  fetchDeliveryByOrderId,
  autoAssignNearestDeliveryPartner,
} from '../services/deliveryService';
import { PackingSlip } from '../components/PackingSlip';
import { HistoryOrderDetailView } from '../components/HistoryOrderDetailView';
import { ToPackOrderDetailView } from '../components/ToPackOrderDetailView';
import { OfflineBanner } from '../components/OfflineBanner';
import { OrderTrackingMap } from '../components/OrderTrackingMap';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import {
  formatCurrency,
  formatShortDropLocation,
  formatShortId,
  getPaymentBadge,
} from '../utils/formatters';
import { formatErrorMessage, isOrderOnTheWay } from '../utils/orderHelpers';
import { isSafeImageUrl, isValidOrderId, safeJsonParseBooleanMap, sanitizePhone } from '../utils/securityHelpers';
import {
  ChevronLeft,
  Package,
  FileText,
  CheckCircle2,
  Bike,
  MapPin,
  Phone,
  MessageCircle,
  Star,
  Check,
  X,
  Loader2,
  AlertCircle,
  RefreshCw,
  Ban,
} from 'lucide-react';


const getInitials = (name?: string | null): string => {
  const cleaned = (name || '').trim();
  if (!cleaned) return 'CU';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
};

const formatTrackingStepTime = (dateStr?: string | null): string => {
  if (!dateStr) return 'Waiting...';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    const datePart = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    const timePart = d
      .toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true })
      .toLowerCase()
      .replace(/\s+/g, '');
    return `${datePart}, ${timePart}`;
  } catch {
    return dateStr;
  }
};

const formatMetaDate = (dateStr?: string | null): string => {
  if (!dateStr) return 'Pending';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  } catch {
    return dateStr;
  }
};

const formatMetaDateTime = (dateStr?: string | null): string => {
  if (!dateStr) return 'Pending';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    const datePart = d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
    const timePart = d.toLocaleTimeString('en-US', {
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
    return `${datePart}, ${timePart}`;
  } catch {
    return dateStr;
  }
};

const OrderItemThumbnail: React.FC<{ src?: string | null; alt: string }> = ({ src, alt }) => {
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

const DetailAvatarBox: React.FC<{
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
      {isRider ? <Bike className="w-5 h-5 text-emerald-700" /> : fallbackText}
    </div>
  );
};

export const OrderDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { canManageAdminActions } = useAuth();
  const { showToast } = useToast();

  const [order, setOrder] = useState<Order | null>(null);
  const [items, setItems] = useState<OrderItem[]>([]);
  const [delivery, setDelivery] = useState<Delivery | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [updating, setUpdating] = useState<boolean>(false);
  const [assigningRider, setAssigningRider] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [fromCache, setFromCache] = useState<boolean>(false);
  const [showCancelConfirm, setShowCancelConfirm] = useState<boolean>(false);
  const [cancelReason, setCancelReason] = useState<string>('');

  // Camera Popup State
  const [isCameraOpen, setIsCameraOpen] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [scanningItem, setScanningItem] = useState<OrderItem | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const detailSeqRef = useRef<number>(0);
  const autoAcceptedOrderRef = useRef<string | null>(null);

  // Item Checklist State (square tick box beside product image)
  const [checkedItemIds, setCheckedItemIds] = useState<Record<string, boolean>>(() => {
    if (!isValidOrderId(id)) return {};
    try {
      const saved = localStorage.getItem(`gr_order_${id}_checked_items`);
      return safeJsonParseBooleanMap(saved);
    } catch {
      return {};
    }
  });

  useEffect(() => {
    if (!isValidOrderId(id)) {
      setCheckedItemIds({});
      return;
    }
    try {
      const saved = localStorage.getItem(`gr_order_${id}_checked_items`);
      setCheckedItemIds(safeJsonParseBooleanMap(saved));
    } catch {
      setCheckedItemIds({});
    }
  }, [id]);

  const toggleItemCheck = (itemId: string) => {
    setCheckedItemIds((prev) => {
      const next = { ...prev, [itemId]: !prev[itemId] };
      try {
        if (id) {
          localStorage.setItem(`gr_order_${id}_checked_items`, JSON.stringify(next));
        }
      } catch (e) {
        console.warn('Failed to persist checklist state:', e);
      }
      return next;
    });
  };

  const markItemChecked = (itemId: string) => {
    setCheckedItemIds((prev) => {
      const next = { ...prev, [itemId]: true };
      try {
        if (id) {
          localStorage.setItem(`gr_order_${id}_checked_items`, JSON.stringify(next));
        }
      } catch (e) {
        console.warn('Failed to persist checklist state:', e);
      }
      return next;
    });
  };

  const loadDetails = async () => {
    if (!isValidOrderId(id)) {
      detailSeqRef.current++;
      setOrder(null);
      setItems([]);
      setDelivery(null);
      setError('Invalid order ID.');
      setLoading(false);
      return;
    }

    const seq = ++detailSeqRef.current;
    setLoading(true);
    setError(null);

    try {
      const { order: loadedOrder, fromCache: isCached } = await fetchOrderByIdWithMeta(id);
      const deliveryData = isCached
        ? loadedOrder.delivery || null
        : await fetchDeliveryByOrderId(id).catch(() => loadedOrder.delivery || null);
      if (seq !== detailSeqRef.current) return;
      setOrder(loadedOrder);
      setItems(loadedOrder.order_items || []);
      setDelivery(deliveryData);
      setFromCache(isCached);
    } catch (err) {
      if (seq !== detailSeqRef.current) return;
      const msg = formatErrorMessage(err, 'Failed to load order information.');
      setError(msg);
      showToast(msg, 'error');
    } finally {
      if (seq === detailSeqRef.current) {
        setLoading(false);
      }
    }
  };

  useEffect(() => {
    loadDetails();

    if (!isValidOrderId(id)) {
      return;
    }

    const channel = supabase
      .channel(`order_detail_view_${id}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'orders', filter: `id=eq.${id}` },
        () => loadDetails()
      )
      .subscribe();

    return () => {
      detailSeqRef.current++;
      supabase.removeChannel(channel);
    };
  }, [id]);

  // Camera handling for SKU scan popup with checklist support
  const openCamera = async (targetItem?: OrderItem) => {
    setScanningItem(targetItem || null);
    setCameraError(null);
    setIsCameraOpen(true);
    try {
      if (navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      } else {
        setCameraError('Camera access not supported on this browser.');
      }
    } catch (err: any) {
      console.error('Camera access error:', err);
      setCameraError('Camera permission denied or camera not found.');
    }
  };

  const closeCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScanningItem(null);
    setIsCameraOpen(false);
  };

  // Automatic Barcode Detection when camera is open (for SKU checklist)
  useEffect(() => {
    if (!isCameraOpen) return;
    let animId: number;
    let detector: any = null;

    if ('BarcodeDetector' in window) {
      try {
        detector = new (window as any).BarcodeDetector({
          formats: ['qr_code', 'ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e'],
        });
      } catch {
        detector = null;
      }
    }

    const checkBarcode = async () => {
      if (detector && videoRef.current && videoRef.current.readyState >= 2) {
        try {
          const barcodes = await detector.detect(videoRef.current);
          if (barcodes && barcodes.length > 0 && scanningItem) {
            markItemChecked(scanningItem.id);
            closeCamera();
            return;
          }
        } catch {
          // Ignore frame decode errors
        }
      }
      if (isCameraOpen) {
        animId = requestAnimationFrame(checkBarcode);
      }
    };

    if (detector) {
      animId = requestAnimationFrame(checkBarcode);
    }

    return () => {
      if (animId) cancelAnimationFrame(animId);
    };
  }, [isCameraOpen, scanningItem]);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  // Confirm packing done
  const handleConfirmPackingDone = async () => {
    if (!order || !id) return;
    const canConfirm = items.length === 0 || items.every((it) => Boolean(checkedItemIds[it.id]));
    if (!canConfirm) {
      showToast('Please tick all order item checklist boxes before confirming packing.', 'warning');
      return;
    }
    setUpdating(true);
    try {
      const updated = await updateOrderStatus(id, 'packed', {
        currentStatus: order.status,
      });
      setOrder(updated);
      setItems(updated.order_items || items);
      showToast('Packing confirmed.', 'success');
    } catch (err) {
      showToast(formatErrorMessage(err, 'Failed to confirm packing.'), 'error');
    } finally {
      setUpdating(false);
    }
  };

  // Auto assign nearest rider
  const handleAutoAssignRider = async () => {
    if (!id) return;
    setAssigningRider(true);
    try {
      const res = await autoAssignNearestDeliveryPartner(id, 25);
      if (res.success && res.delivery) {
        setDelivery(res.delivery);
        showToast('Delivery partner assigned.', 'success');
      } else {
        showToast(res.message || 'Could not find an available rider to auto-assign.', 'warning');
      }
    } catch (err) {
      showToast(formatErrorMessage(err, 'Failed to auto-assign rider.'), 'error');
    } finally {
      setAssigningRider(false);
    }
  };

  const handleCancelOrder = async () => {
    if (!id) return;
    setUpdating(true);
    try {
      const updated = await cancelOrderRPC(id, cancelReason.trim() || 'Cancelled by admin');
      setOrder(updated);
      setShowCancelConfirm(false);
      setCancelReason('');
      showToast('Order cancelled.', 'success');
    } catch (err) {
      showToast(formatErrorMessage(err, 'Failed to cancel order.'), 'error');
    } finally {
      setUpdating(false);
    }
  };

  const handleAcceptOrder = async () => {
    if (!order || !id || updating) return;
    setUpdating(true);
    try {
      const updated = await updateOrderStatus(id, 'packing', {
        currentStatus: order.status,
      });
      setOrder(updated);
      setItems(updated.order_items || items);
      showToast('Order accepted and moved to packing.', 'success');
    } catch (err) {
      showToast(formatErrorMessage(err, 'Failed to accept order.'), 'error');
    } finally {
      setUpdating(false);
    }
  };

  // Auto-accept when opened from a notification "Accept" action button (?action=accept)
  useEffect(() => {
    if (loading || !order || !id) return;
    if (searchParams.get('action') !== 'accept') return;
    if (autoAcceptedOrderRef.current === id) return;
    autoAcceptedOrderRef.current = id;

    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('action');
    setSearchParams(nextParams, { replace: true });

    const status = (order.status || '').toLowerCase().trim();
    if (status === '' || status === 'pending' || status === 'confirmed' || status === 'placed') {
      void handleAcceptOrder();
    }
  }, [loading, order, id, searchParams, setSearchParams]);

  if (loading) {
    return (
      <div className="max-w-md mx-auto py-12 px-4 text-center">
        <Loader2 className="w-8 h-8 text-slate-400 animate-spin mx-auto mb-3" />
        <p className="text-xs text-slate-500">Loading order details...</p>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="max-w-md mx-auto py-10 px-4 text-center space-y-3">
        <AlertCircle className="w-8 h-8 text-rose-500 mx-auto" />
        <p className="text-sm font-semibold text-slate-800">{error || 'Order not found'}</p>
        <button
          type="button"
          onClick={loadDetails}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 text-xs font-semibold text-slate-700 hover:bg-slate-200 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Retry
        </button>
      </div>
    );
  }

  const normalizedStatus = (order.status || '').toLowerCase().trim();
  if (normalizedStatus === 'delivered' || normalizedStatus === 'completed') {
    return (
      <HistoryOrderDetailView
        order={order}
        items={items}
        delivery={delivery}
        variant="delivered"
      />
    );
  }
  if (normalizedStatus === 'cancelled' || normalizedStatus === 'canceled') {
    return (
      <HistoryOrderDetailView
        order={order}
        items={items}
        delivery={delivery}
        variant="cancelled"
        onOrderUpdated={(updated) => setOrder(updated)}
      />
    );
  }

  const isToPackOrder =
    normalizedStatus === 'pending' || normalizedStatus === 'confirmed';

  if (isToPackOrder) {
    return (
      <>
        <ToPackOrderDetailView
          order={order}
          items={items}
          fromCache={fromCache}
          canReject={canManageAdminActions}
          updating={updating}
          onAcceptOrder={handleAcceptOrder}
          onRejectOrder={() => setShowCancelConfirm(true)}
        />

        {showCancelConfirm && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-sm w-full p-5 space-y-4">
              <h3 className="text-base font-bold text-slate-900">
                Reject Order #{formatShortId(order.id)}?
              </h3>
              <p className="text-xs text-slate-600">
                This runs the server cancellation flow to restock items and update refund status.
              </p>
              <input
                type="text"
                maxLength={300}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Reason for cancellation (optional)"
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowCancelConfirm(false)}
                  disabled={updating}
                  className="px-4 py-2 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  Keep Order
                </button>
                <button
                  type="button"
                  onClick={handleCancelOrder}
                  disabled={updating}
                  className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer disabled:opacity-50"
                >
                  {updating ? 'Rejecting...' : 'Confirm Reject'}
                </button>
              </div>
            </div>
          </div>
        )}
      </>
    );
  }

  const fullAddress = [
    order.address_line1,
    order.address_line2,
    order.city,
    order.state,
    order.pincode,
  ]
    .filter(Boolean)
    .join(', ');

  const shortId = formatShortId(order.id);
  const shortLocation = formatShortDropLocation(order);
  const onTheWay = isOrderOnTheWay({ status: order.status, delivery });
  const backTarget = onTheWay ? '/dispatch' : '/orders';

  const rider = delivery?.delivery_partner || null;
  const hasAssignedRider = Boolean(
    rider || delivery?.delivery_partner_id
  );
  const safeRiderPhone = sanitizePhone(rider?.phone);
  const safeCustomerPhone = sanitizePhone(order.recipient_phone);
  const customerName = order.recipient_name || (order as any).customer_name || 'Customer';
  const customerEmail =
    (order as any).customer_email || (order as any).email || (order as any).recipient_email || '';
  const paymentBadge = getPaymentBadge(order.payment_status);

  const statusTagLabel = onTheWay
    ? 'Order In Transit'
    : order.status === 'packed'
    ? 'Ready to Ship'
    : order.status === 'packing'
    ? 'Packing'
    : order.status === 'shipped'
    ? 'Shipped'
    : 'In Progress';

  const trackingSubLabel = onTheWay
    ? 'Product in Transit'
    : order.status === 'packed'
    ? 'Packed & Waiting Pickup'
    : order.status === 'packing'
    ? 'Order Being Packed'
    : 'Order Tracking Status';

  const isPackagedDone =
    Boolean(order.packed_at) ||
    ['packed', 'shipped', 'delivered'].includes(normalizedStatus);
  const isSentOutDone =
    hasAssignedRider ||
    ['shipped', 'delivered'].includes(normalizedStatus) ||
    ['assigned', 'in_transit', 'delivered'].includes((delivery?.status || '').toLowerCase());
  const isInTransitDone =
    onTheWay ||
    ['shipped', 'delivered'].includes(normalizedStatus) ||
    ['in_transit', 'delivered'].includes((delivery?.status || '').toLowerCase());
  const isDeliveredDone =
    normalizedStatus === 'delivered' ||
    (delivery?.status || '').toLowerCase() === 'delivered';

  const trackingSteps = [
    {
      label: 'Packaged',
      timestamp:
        order.packed_at ||
        (isPackagedDone ? order.updated_at : null),
      completed: isPackagedDone,
    },
    {
      label: 'Sent out',
      timestamp:
        delivery?.assigned_at ||
        (hasAssignedRider ? delivery?.created_at : null),
      completed: isSentOutDone,
    },
    {
      label: 'In Transit',
      timestamp:
        delivery?.picked_up_at ||
        order.shipped_at ||
        null,
      completed: isInTransitDone,
    },
    {
      label: 'Delivered',
      timestamp:
        delivery?.delivered_at ||
        order.delivered_at ||
        null,
      completed: isDeliveredDone,
    },
  ];

  // Pricing breakdown matching HistoryOrderDetailView (Delivered page style)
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

  const pickedUpDateSource =
    delivery?.picked_up_at ||
    order.shipped_at ||
    null;

  const deliveryDateSource =
    delivery?.estimated_delivery_at ||
    delivery?.delivered_at ||
    order.delivered_at ||
    null;

  const isAlreadyPacked =
    order.status === 'packed' ||
    order.status === 'shipped' ||
    order.status === 'delivered';

  const allItemsChecked =
    items.length > 0
      ? items.every((it) => Boolean(checkedItemIds[it.id]))
      : true;

  return (
    <>
      <div className="max-w-lg lg:max-w-5xl xl:max-w-6xl mx-auto px-3.5 sm:px-5 lg:px-6 pt-2 sm:pt-3 pb-24 lg:pb-12 text-slate-900 space-y-5 font-sans">
        <OfflineBanner visible={fromCache} />

        {/* 1. Top Bar: Tailless back arrow, package icon, Order ID, and status tag */}
        <header className="flex items-center justify-between gap-2 pt-1">
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
            <Link
              id="order-detail-back-btn"
              to={backTarget}
              aria-label="Back to orders"
              className="w-9 h-9 -ml-2 flex items-center justify-center rounded-xl text-slate-900 hover:bg-slate-100 active:opacity-60 transition shrink-0"
            >
              <ChevronLeft className="w-6 h-6 stroke-[2]" />
            </Link>

            <Package className="w-5 h-5 text-emerald-700 shrink-0" />

            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 min-w-0">
              <h1 className="text-base sm:text-xl font-bold tracking-tight text-slate-900 truncate">
                Order #{shortId.toUpperCase()}
              </h1>
              <span
                id="order-detail-status-tag"
                className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] sm:text-xs font-semibold whitespace-nowrap ${
                  onTheWay
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-slate-100 text-slate-700'
                }`}
              >
                {statusTagLabel}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            className="w-9 h-9 rounded-xl flex items-center justify-center text-slate-600 hover:text-slate-900 hover:bg-slate-100 active:scale-95 transition cursor-pointer shrink-0"
            title="Print PDF"
            aria-label="Print PDF"
          >
            <FileText className="w-5 h-5" />
          </button>
        </header>

        {/* Responsive Body: single column in exact mobile order (< lg); gap-free 2-column grid on desktop (lg+) */}
        <div className="flex flex-col gap-5 lg:grid lg:grid-cols-[minmax(0,1.45fr)_minmax(340px,1fr)] lg:gap-6 lg:items-start">
          {/* Primary Column (desktop left): Map, Order Tracking, Order Info */}
          <div className="contents lg:block lg:space-y-5 lg:min-w-0">
            {/* 2. Starting Google Map */}
            <section aria-label="Delivery map" className="order-1 lg:order-none">
              <OrderTrackingMap
                address={fullAddress}
                recipientName={customerName}
                shortLocation={shortLocation}
                hubLabel={rider?.current_hub}
                originAddress={
                  rider?.current_hub
                    ? [rider.current_hub, order.city, order.state].filter(Boolean).join(', ')
                    : null
                }
              />
            </section>

            {/* 3. Order Tracking + Horizontal Progress Line + Metadata Row */}
            <section className="order-2 lg:order-none space-y-4">
              <div className="space-y-2.5">
                <h2 className="text-[16px] font-bold text-slate-900 tracking-tight">
                  Order Tracking
                </h2>

                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-slate-900">{trackingSubLabel}</span>
                </div>

                {/* Rounded horizontal tracking timeline matching reference screenshot */}
                <div className="rounded-2xl bg-slate-50 border border-slate-100 px-2.5 sm:px-4 py-4 overflow-x-auto">
                  <div className="grid grid-cols-4 min-w-[260px]">
                {trackingSteps.map((step, idx) => {
                  const isFirst = idx === 0;
                  const isLast = idx === trackingSteps.length - 1;
                  const prevCompleted = idx > 0 ? trackingSteps[idx - 1].completed : false;
                  const nextCompleted = !isLast && trackingSteps[idx + 1].completed;

                  return (
                    <div key={step.label} className="flex flex-col items-start min-w-0">
                      {/* Circle + connecting horizontal lines */}
                      <div className="flex items-center w-full mb-2.5">
                        {/* Short leading emerald segment before first step */}
                        <div
                          className={`h-[2px] w-2 shrink-0 rounded-full ${
                            isFirst
                              ? step.completed
                                ? 'bg-emerald-600'
                                : 'bg-slate-200'
                              : prevCompleted && step.completed
                              ? 'bg-emerald-600'
                              : 'bg-slate-200'
                          }`}
                        />

                        {step.completed ? (
                          <div className="w-5 h-5 rounded-full bg-emerald-700 text-white flex items-center justify-center shrink-0">
                            <Check className="w-3 h-3 stroke-[3]" />
                          </div>
                        ) : (
                          <div className="w-5 h-5 rounded-full bg-white border border-slate-300 shrink-0" />
                        )}

                        {!isLast && (
                          <div
                            className={`h-[2px] flex-1 mx-1.5 rounded-full ${
                              step.completed && nextCompleted
                                ? 'bg-emerald-600'
                                : 'bg-slate-200'
                            }`}
                          />
                        )}
                      </div>

                      <p
                        className={`text-[11px] sm:text-xs font-semibold leading-tight truncate w-full pr-1 ${
                          step.completed ? 'text-slate-900' : 'text-slate-500'
                        }`}
                      >
                        {step.label}
                      </p>
                      <p className="text-[10px] text-slate-400 mt-0.5 truncate w-full pr-1">
                        {formatTrackingStepTime(step.timestamp)}
                      </p>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* 3-column metadata row: Order Date, Picked Up, Delivery Date & Time */}
          <div className="grid grid-cols-3 gap-x-2 sm:gap-x-4 gap-y-2 pt-1">
            <div className="min-w-0">
              <p className="text-[10px] sm:text-[11px] text-slate-400 font-medium">Order Date</p>
              <p className="text-[11px] sm:text-[13px] font-semibold text-slate-900 mt-0.5 leading-snug break-words">
                {formatMetaDate(order.placed_at)}
              </p>
            </div>

            <div className="min-w-0">
              <p className="text-[10px] sm:text-[11px] text-slate-400 font-medium">Picked Up</p>
              <p className="text-[11px] sm:text-[13px] font-semibold text-slate-900 mt-0.5 leading-snug break-words">
                {pickedUpDateSource ? formatTrackingStepTime(pickedUpDateSource) : 'Pending'}
              </p>
            </div>

            <div className="min-w-0">
              <p className="text-[10px] sm:text-[11px] text-slate-400 font-medium">
                Delivery Date &amp; Time
              </p>
              <p className="text-[11px] sm:text-[13px] font-semibold text-slate-900 mt-0.5 leading-snug break-words">
                {formatMetaDateTime(deliveryDateSource)}
              </p>
            </div>
          </div>
        </section>

        {/* 6. Order Info (placed inside primary column on desktop; ordered 5th on mobile) */}
        <section className="order-5 lg:order-none space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[16px] font-bold text-slate-900 tracking-tight">
              Order Info
            </h2>
            {items.length > 0 && (
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded-full transition-colors ${
                  allItemsChecked
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-slate-100 text-slate-600'
                }`}
              >
                {items.filter((it) => checkedItemIds[it.id]).length}/{items.length} checked
              </span>
            )}
          </div>

          <div className="divide-y divide-slate-100 bg-white rounded-2xl border border-slate-200/70 shadow-[0_2px_10px_rgba(15,23,42,0.04)] px-3 sm:px-4">
            {items.length > 0 ? (
              items.map((item) => {
                const isChecked = Boolean(checkedItemIds[item.id]);
                const variantText =
                  (item as any).color || (item as any).variant || 'Standard';
                const unitLabel = item.unit
                  ? `${item.quantity} ${item.unit}`
                  : `${item.quantity} unit${item.quantity > 1 ? 's' : ''}`;

                return (
                  <div key={item.id} className="flex items-start gap-2 sm:gap-3 py-3.5">
                    {/* Square checklist tick box (preserved from existing design) */}
                    <div className="flex items-center shrink-0 gap-2 sm:gap-2.5 pt-0.5">
                      <button
                        type="button"
                        id={`checklist-box-${item.id}`}
                        role="checkbox"
                        aria-checked={isChecked}
                        onClick={() => toggleItemCheck(item.id)}
                        className={`w-5 h-5 rounded-[4px] border flex items-center justify-center cursor-pointer transition-all ${
                          isChecked
                            ? 'bg-emerald-600 border-emerald-600 text-white shadow-2xs'
                            : 'bg-white border-slate-300 hover:border-slate-400 text-transparent'
                        }`}
                        title={
                          isChecked
                            ? 'Item checked (click to uncheck)'
                            : 'Click to checklist item'
                        }
                        aria-label={`Checklist ${item.product_name}`}
                      >
                        <Check
                          className={`w-3.5 h-3.5 stroke-[3] transition-all duration-150 ${
                            isChecked ? 'scale-100 opacity-100' : 'scale-50 opacity-0'
                          }`}
                        />
                      </button>

                      <OrderItemThumbnail src={item.product_image} alt={item.product_name} />
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="font-semibold text-[13px] sm:text-sm text-slate-900 leading-snug line-clamp-2">
                        {item.product_name}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 truncate">
                        Colour: {variantText}
                        {item.sku ? ` • ${item.sku}` : ''}
                      </div>
                      <div className="text-[11px] text-slate-500">
                        Unit: {unitLabel}
                      </div>
                    </div>

                    <div className="flex flex-col items-end shrink-0 gap-1.5 pl-1">
                      <div className="text-[13px] sm:text-sm font-bold text-slate-900 leading-tight">
                        {formatCurrency(item.price_at_purchase * item.quantity)}
                      </div>
                      <div className="text-[11px] text-slate-400 leading-none">
                        Qty: {item.quantity}
                      </div>
                      <button
                        type="button"
                        onClick={() => openCamera(item)}
                        className={`px-2 py-0.5 text-[11px] font-semibold rounded-md active:scale-95 transition cursor-pointer ${
                          isChecked
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                        }`}
                        title="Open SKU scanner for this item"
                      >
                        {isChecked ? 'Checked' : 'SKU'}
                      </button>
                    </div>
                  </div>
                );
              })
            ) : (
              <p className="text-xs text-slate-500 py-4 text-center">No order items recorded.</p>
            )}
          </div>

          {/* Confirm packing done button (kept for pre-packed orders) */}
          {!isAlreadyPacked && (
            <div className="pt-1">
              <button
                type="button"
                id="btn-confirm-packing-done"
                onClick={handleConfirmPackingDone}
                disabled={updating || !allItemsChecked}
                aria-disabled={!allItemsChecked || updating}
                className={`w-full py-3 px-4 rounded-xl text-sm font-bold transition flex items-center justify-center gap-2 ${
                  allItemsChecked
                    ? 'bg-blue-600 hover:bg-blue-700 active:scale-[0.99] text-white cursor-pointer shadow-sm'
                    : 'bg-slate-200 text-slate-400 border border-slate-300 cursor-not-allowed select-none'
                }`}
              >
                {updating ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2
                    className={`w-4 h-4 ${!allItemsChecked ? 'text-slate-400' : ''}`}
                  />
                )}
                <span>Confirm packing done</span>
              </button>
              {!allItemsChecked && items.length > 0 && (
                <p className="text-[11px] text-slate-400 text-center mt-1.5 font-medium">
                  Tick all order items above to enable packing confirmation
                </p>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Secondary Sticky Sidebar Column (desktop right): Rider Info, Order Summary, Customer Details, Cancel Order */}
      <div className="contents lg:block lg:space-y-5 lg:min-w-0 lg:sticky lg:top-4">
        {/* 4. Rider Info (explicitly placed above Order Summary) */}
        <section
          id="order-detail-rider-card"
          className="order-3 lg:order-none bg-white rounded-2xl border border-slate-200/70 shadow-[0_2px_10px_rgba(15,23,42,0.04)] p-4 sm:p-5 space-y-3.5"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-[16px] font-bold text-slate-900 tracking-tight">
              Rider Info
            </h2>
            {hasAssignedRider && rider?.current_hub && (
              <span className="text-[11px] font-medium text-slate-500 truncate">
                {rider.current_hub}
              </span>
            )}
          </div>

          {hasAssignedRider ? (
            <>
              <div className="flex items-center gap-3">
                <DetailAvatarBox
                  src={rider?.avatar_url}
                  alt={rider?.name || 'Assigned Rider'}
                  fallbackText="RD"
                  isRider
                />

                <div className="min-w-0 flex-1">
                  <p className="text-[15px] font-semibold text-slate-900 leading-snug truncate">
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
                    className="w-10 h-10 rounded-xl bg-slate-100 hover:bg-slate-200/80 flex items-center justify-center text-slate-900 shrink-0 transition active:scale-95"
                  >
                    <Phone className="w-4 h-4 text-slate-900" />
                  </a>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs sm:text-[13px] text-slate-600">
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
            <div className="space-y-3">
              <div className="flex items-center gap-3 text-xs sm:text-[13px] text-slate-500">
                <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center shrink-0">
                  <Bike className="w-4 h-4 text-slate-400" />
                </div>
                <span>No rider assigned yet.</span>
              </div>
              <button
                type="button"
                onClick={handleAutoAssignRider}
                disabled={assigningRider || updating}
                className="w-full py-2.5 px-4 rounded-xl text-sm font-bold text-slate-900 bg-amber-400 hover:bg-amber-500 active:scale-[0.99] transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
              >
                {assigningRider ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Bike className="w-4 h-4" />
                )}
                <span>Auto assign nearest rider</span>
              </button>
            </div>
          )}

          {hasAssignedRider && (
            <button
              type="button"
              onClick={handleAutoAssignRider}
              disabled={assigningRider || updating}
              className="w-full py-2 px-3 rounded-xl text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200/80 active:scale-[0.99] transition cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              {assigningRider ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Bike className="w-3.5 h-3.5" />
              )}
              <span>Re-assign nearest rider</span>
            </button>
          )}
        </section>

        {/* 5. Order Summary (Delivered page price breakdown style) */}
        <section className="order-4 lg:order-none space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
            <h2 className="text-[16px] font-bold text-slate-900 tracking-tight">
              Order Summary
            </h2>
            <span className="text-[11px] font-semibold text-slate-500 capitalize">
              {order.payment_method || 'Cash on Delivery'} • {paymentBadge.label}
            </span>
          </div>

          <div className="rounded-2xl bg-slate-50 border border-slate-100 p-4 sm:p-5">
            <div className="space-y-2.5 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">Items Total</span>
                <span className="font-medium text-slate-900">{formatCurrency(itemsTotal)}</span>
              </div>

              <div className="flex items-center justify-between">
                <span
                  className={
                    itemDiscount > 0 ? 'text-emerald-700 font-medium' : 'text-slate-500'
                  }
                >
                  Item Discount
                </span>
                <span
                  className={
                    itemDiscount > 0
                      ? 'font-medium text-emerald-700'
                      : 'font-medium text-slate-900'
                  }
                >
                  -{itemDiscount > 0 ? formatCurrency(itemDiscount) : '₹0'}
                </span>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-slate-500">Delivery Partner Fee</span>
                {deliveryFee > 0 ? (
                  <span className="font-medium text-slate-900">
                    {formatCurrency(deliveryFee)}
                  </span>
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
                  <span className="font-medium text-slate-900">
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
                  <span className="font-medium text-slate-900">
                    {formatCurrency(handlingCharges)}
                  </span>
                ) : (
                  <span className="font-semibold text-emerald-700">FREE</span>
                )}
              </div>

              <div className="flex items-center justify-between">
                <span className="text-slate-500">GST (18%)</span>
                <span className="font-medium text-slate-900">
                  Included (₹{gstIncludedAmount.toLocaleString('en-IN')})
                </span>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-slate-500">
                  Coupon Discount{order.coupon_code ? ` (${order.coupon_code})` : ''}
                </span>
                <span
                  className={
                    couponDiscount > 0
                      ? 'font-medium text-emerald-700'
                      : 'font-medium text-slate-900'
                  }
                >
                  -{couponDiscount > 0 ? formatCurrency(couponDiscount) : '₹0'}
                </span>
              </div>
            </div>

            <div className="border-t border-slate-200/80 mt-4 pt-3.5 flex items-center justify-between">
              <span className="text-[15px] font-semibold text-slate-900">Total Amount</span>
              <span className="text-xl font-bold text-slate-900 tracking-tight">
                {formatCurrency(totalAmount)}
              </span>
            </div>
          </div>
        </section>

        {/* 7. Customer Details (below Order Info on mobile; in sidebar on desktop) */}
        <section
          id="order-detail-customer-card"
          className="order-6 lg:order-none bg-white rounded-2xl border border-slate-200/70 shadow-[0_2px_10px_rgba(15,23,42,0.04)] p-4 sm:p-5"
        >
          <h2 className="text-[16px] font-bold text-slate-900 tracking-tight mb-4">
            Customer Details
          </h2>

          <div className="flex items-center gap-3">
            <DetailAvatarBox
              src={(order as any).customer_avatar || (order as any).avatar_url}
              alt={customerName}
              fallbackText={getInitials(customerName)}
            />

            <div className="min-w-0 flex-1">
              <p className="text-[15px] font-semibold text-slate-900 leading-snug truncate">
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
                className="w-10 h-10 rounded-xl bg-slate-100 hover:bg-slate-200/80 flex items-center justify-center text-slate-900 shrink-0 transition active:scale-95"
              >
                <MessageCircle className="w-4 h-4 fill-slate-900 text-slate-900" />
              </a>
            ) : null}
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
                  className="text-slate-700 hover:text-slate-900 hover:underline font-medium"
                >
                  {order.recipient_phone}
                </a>
              ) : (
                <span>No phone provided</span>
              )}
            </div>
          </div>
        </section>

        {/* Order Actions */}
        {canManageAdminActions && !['delivered', 'cancelled'].includes(order.status) && (
          <section className="order-7 lg:order-none pt-1">
            <button
              type="button"
              id="btn-detail-cancel-order"
              onClick={() => setShowCancelConfirm(true)}
              disabled={updating || assigningRider}
              className="w-full py-3 px-4 rounded-xl text-sm font-bold text-white bg-red-600 hover:bg-red-700 active:scale-[0.99] transition cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50"
            >
              <Ban className="w-4 h-4" />
              <span>Cancel Order</span>
            </button>
          </section>
        )}
          </div>
        </div>
      </div>

      {/* Camera SKU Scan Popup: camera viewfinder, barcode detection, and checklist confirmation */}
      {isCameraOpen && (
        <div className="fixed inset-0 z-50 bg-black flex flex-col items-center justify-center">
          <button
            type="button"
            onClick={closeCamera}
            className="absolute top-4 right-4 z-20 w-10 h-10 rounded-full bg-black/60 text-white flex items-center justify-center active:scale-95 transition cursor-pointer"
            aria-label="Close camera"
          >
            <X className="w-6 h-6" />
          </button>

          {scanningItem && (
            <div className="absolute top-4 left-4 right-16 z-20">
              <div className="bg-black/70 backdrop-blur-xs text-white px-3 py-2 rounded-xl text-xs flex items-center gap-2 border border-white/10 shadow-lg">
                <span className="font-bold text-emerald-400 shrink-0">SKU Scanner:</span>
                <span className="truncate font-medium">{scanningItem.product_name}</span>
              </div>
            </div>
          )}

          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="w-full h-full object-cover"
          />

          {/* Viewfinder reticle overlay */}
          <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
            <div className="w-64 h-64 border-2 border-emerald-400/80 rounded-2xl relative shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]">
              <div className="absolute top-0 left-0 w-6 h-6 border-t-4 border-l-4 border-emerald-400 -mt-1 -ml-1 rounded-tl-sm" />
              <div className="absolute top-0 right-0 w-6 h-6 border-t-4 border-r-4 border-emerald-400 -mt-1 -mr-1 rounded-tr-sm" />
              <div className="absolute bottom-0 left-0 w-6 h-6 border-b-4 border-l-4 border-emerald-400 -mb-1 -ml-1 rounded-bl-sm" />
              <div className="absolute bottom-0 right-0 w-6 h-6 border-b-4 border-r-4 border-emerald-400 -mb-1 -mr-1 rounded-br-sm" />
              <div className="absolute inset-x-4 top-1/2 h-0.5 bg-emerald-400/70 shadow-[0_0_8px_#34d399] animate-pulse" />
            </div>
          </div>

          {/* Action to manually confirm / checklist item if barcode auto-detect is pending */}
          <div className="absolute bottom-8 inset-x-0 z-20 flex flex-col items-center gap-2 px-6">
            {scanningItem && (
              <button
                type="button"
                onClick={() => {
                  markItemChecked(scanningItem.id);
                  closeCamera();
                }}
                className="w-full max-w-xs py-3 px-4 bg-emerald-600 hover:bg-emerald-500 active:scale-95 text-white font-bold text-sm rounded-xl flex items-center justify-center gap-2 shadow-xl cursor-pointer transition"
              >
                <Check className="w-4 h-4 stroke-[3]" />
                Checklist Item as Verified
              </button>
            )}
            <span className="text-[11px] text-white/70">
              Align product barcode/SKU with frame or tap button to verify
            </span>
          </div>

          {cameraError && (
            <div className="absolute bottom-24 px-4 py-2 rounded-lg bg-rose-600/95 text-white text-xs max-w-[85%] text-center z-30 shadow-lg">
              {cameraError}
            </div>
          )}
        </div>
      )}

      {/* Admin Cancel Confirmation Modal */}
      {showCancelConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl max-w-sm w-full p-5 space-y-4">
            <h3 className="text-base font-bold text-slate-900">
              Cancel Order #{formatShortId(order.id)}?
            </h3>
            <p className="text-xs text-slate-600">
              This runs the server cancellation flow to restock items and update refund status.
            </p>
            <input
              type="text"
              maxLength={300}
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="Reason for cancellation (optional)"
              className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-rose-500/20 focus:border-rose-500"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowCancelConfirm(false)}
                disabled={updating}
                className="px-4 py-2 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                Keep Order
              </button>
              <button
                type="button"
                onClick={handleCancelOrder}
                disabled={updating}
                className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg cursor-pointer disabled:opacity-50"
              >
                {updating ? 'Cancelling...' : 'Confirm Cancel'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Hidden printable packing slip for PDF print button */}
      <PackingSlip order={order} items={items} />
    </>
  );
};
