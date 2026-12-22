import { supabase } from '../lib/supabaseClient';
import { withSkewRetry } from '../utils/supabaseHelper';
import { formatErrorMessage } from '../utils/orderHelpers';
import { isSafeImageUrl, isValidOrderId, stripControlChars } from '../utils/securityHelpers';
import { DeliveryPartner, Delivery, DeliveryStatus } from '../types';

const PARTNER_COLUMNS =
  'id, name, phone, vehicle_type, vehicle_number, is_active, rating, avatar_url, status, current_hub, created_at, updated_at';

const DELIVERY_COLUMNS =
  'id, order_id, delivery_partner_id, status, otp, assigned_at, picked_up_at, delivered_at, estimated_delivery_at, proof_of_delivery, failure_reason, failure_action, delivery_notes, created_at, updated_at';

const ALLOWED_DELIVERY_STATUSES: readonly DeliveryStatus[] = [
  'unassigned',
  'assigned',
  'in_transit',
  'delivered',
  'failed',
];

const ALLOWED_VEHICLE_TYPES: readonly DeliveryPartner['vehicle_type'][] = [
  'bike',
  'scooter',
  'auto',
  'van',
  'tempo',
];

function normalizeDeliveryStatus(status: string | null | undefined): DeliveryStatus {
  const norm = (status || '').trim().toLowerCase();
  if (ALLOWED_DELIVERY_STATUSES.includes(norm as DeliveryStatus)) {
    return norm as DeliveryStatus;
  }
  if (norm === 'picked_up' || norm === 'out_for_delivery' || norm === 'near_destination') {
    return 'in_transit';
  }
  if (norm === 'returned') {
    return 'failed';
  }
  return 'unassigned';
}

function normalizeDeliveryPartner(raw: any, activeOrderCount = 0): DeliveryPartner {
  return {
    id: String(raw.id),
    name: String(raw.name || 'Unnamed Rider'),
    phone: String(raw.phone || ''),
    vehicle_type: (raw.vehicle_type || 'bike') as DeliveryPartner['vehicle_type'],
    vehicle_number: String(raw.vehicle_number || ''),
    is_active: Boolean(raw.is_active ?? true),
    rating: Number(raw.rating ?? 5.0),
    avatar_url: raw.avatar_url || null,
    status: raw.status || null,
    current_hub: raw.current_hub || null,
    created_at: raw.created_at || null,
    updated_at: raw.updated_at || null,
    current_active_orders: activeOrderCount,
  };
}

function normalizeDelivery(raw: any, partnerMap?: Map<string, DeliveryPartner>): Delivery {
  const partnerId = raw.delivery_partner_id ? String(raw.delivery_partner_id) : null;
  const embeddedPartner = raw.delivery_partner
    ? normalizeDeliveryPartner(raw.delivery_partner)
    : partnerId && partnerMap?.has(partnerId)
    ? partnerMap.get(partnerId) || null
    : null;

  return {
    id: String(raw.id),
    order_id: String(raw.order_id),
    delivery_partner_id: partnerId,
    delivery_partner: embeddedPartner,
    status: normalizeDeliveryStatus(raw.status),
    otp: raw.otp || null,
    assigned_at: raw.assigned_at || null,
    picked_up_at: raw.picked_up_at || null,
    delivered_at: raw.delivered_at || null,
    estimated_delivery_at: raw.estimated_delivery_at || null,
    proof_of_delivery: raw.proof_of_delivery || null,
    failure_reason: raw.failure_reason || null,
    failure_action: raw.failure_action || null,
    delivery_notes: raw.delivery_notes || null,
    created_at: raw.created_at || null,
    updated_at: raw.updated_at || null,
  };
}

/**
 * Fetches active order counts per delivery partner from `deliveries` (assigned / in_transit).
 */
async function fetchActiveOrderCountsByPartner(): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  const { data, error } = await withSkewRetry(
    () =>
      supabase
        .from('deliveries')
        .select('delivery_partner_id, status')
        .in('status', ['assigned', 'in_transit'])
        .not('delivery_partner_id', 'is', null),
    2,
    500
  );

  if (error) {
    console.warn('[deliveryService] Failed to compute active rider counts:', error.message);
    return counts;
  }

  for (const row of data || []) {
    const pid = row.delivery_partner_id ? String(row.delivery_partner_id) : '';
    if (!pid) continue;
    counts.set(pid, (counts.get(pid) || 0) + 1);
  }
  return counts;
}

/**
 * Fetches all delivery partners directly from Supabase with computed active order counts.
 */
export async function fetchDeliveryPartners(): Promise<DeliveryPartner[]> {
  const [{ data, error }, activeCounts] = await Promise.all([
    withSkewRetry(
      () =>
        supabase
          .from('delivery_partners')
          .select(PARTNER_COLUMNS)
          .order('is_active', { ascending: false })
          .order('name', { ascending: true }),
      3,
      600
    ),
    fetchActiveOrderCountsByPartner(),
  ]);

  if (error) {
    throw new Error(formatErrorMessage(error, 'Failed to load delivery partners'));
  }

  return (data || []).map((row) =>
    normalizeDeliveryPartner(row, activeCounts.get(String(row.id)) || 0)
  );
}

/**
 * Creates or updates a delivery partner sending ONLY real database columns.
 */
export async function saveDeliveryPartner(
  partner: Partial<DeliveryPartner> & { name: string; phone: string }
): Promise<DeliveryPartner> {
  const cleanName = stripControlChars(partner.name, 100);
  const cleanPhone = stripControlChars(partner.phone, 24);
  if (!cleanName || !cleanPhone) {
    throw new Error('Name and phone number are required.');
  }
  const safeVehicleType: DeliveryPartner['vehicle_type'] = ALLOWED_VEHICLE_TYPES.includes(
    partner.vehicle_type as DeliveryPartner['vehicle_type']
  )
    ? (partner.vehicle_type as DeliveryPartner['vehicle_type'])
    : 'bike';
  const rawRating = Number(partner.rating ?? 5.0);
  const safeRating = Number.isFinite(rawRating) ? Math.min(5, Math.max(0, rawRating)) : 5.0;
  const safeAvatarUrl = isSafeImageUrl(partner.avatar_url) ? partner.avatar_url : null;

  const nowIso = new Date().toISOString();
  const payload: Record<string, any> = {
    name: cleanName,
    phone: cleanPhone,
    vehicle_type: safeVehicleType,
    vehicle_number: stripControlChars(partner.vehicle_number, 32).toUpperCase(),
    is_active: Boolean(partner.is_active ?? true),
    rating: safeRating,
    avatar_url: safeAvatarUrl,
    status: partner.status ? stripControlChars(partner.status, 40) : null,
    current_hub: partner.current_hub ? stripControlChars(partner.current_hub, 80) : null,
    updated_at: nowIso,
  };

  if (partner.id) {
    if (!isValidOrderId(partner.id)) {
      throw new Error('Invalid delivery partner ID.');
    }
    const { data, error } = await supabase
      .from('delivery_partners')
      .update(payload)
      .eq('id', partner.id)
      .select(PARTNER_COLUMNS)
      .single();

    if (error) {
      throw new Error(formatErrorMessage(error, 'Failed to update delivery partner'));
    }

    const activeCounts = await fetchActiveOrderCountsByPartner();
    return normalizeDeliveryPartner(data, activeCounts.get(String(data.id)) || 0);
  }

  const { data, error } = await supabase
    .from('delivery_partners')
    .insert({ ...payload, created_at: nowIso })
    .select(PARTNER_COLUMNS)
    .single();

  if (error) {
    throw new Error(formatErrorMessage(error, 'Failed to create delivery partner'));
  }

  return normalizeDeliveryPartner(data, 0);
}

/**
 * Activates or deactivates a delivery partner in Supabase.
 */
export async function togglePartnerActiveStatus(
  partnerId: string,
  isActive: boolean
): Promise<DeliveryPartner> {
  if (!isValidOrderId(partnerId)) {
    throw new Error('Invalid delivery partner ID.');
  }
  const { data, error } = await supabase
    .from('delivery_partners')
    .update({ is_active: isActive, updated_at: new Date().toISOString() })
    .eq('id', partnerId)
    .select(PARTNER_COLUMNS)
    .single();

  if (error) {
    throw new Error(formatErrorMessage(error, 'Failed to update delivery partner status'));
  }

  const activeCounts = await fetchActiveOrderCountsByPartner();
  return normalizeDeliveryPartner(data, activeCounts.get(String(data.id)) || 0);
}

/**
 * Deactivates a delivery partner (is_active = false). Partners are never hard-deleted.
 */
export async function deleteDeliveryPartner(partnerId: string): Promise<DeliveryPartner> {
  return togglePartnerActiveStatus(partnerId, false);
}

/**
 * Fetches a single rider by ID from `delivery_partners`.
 */
export async function fetchRiderById(partnerId: string): Promise<DeliveryPartner | null> {
  if (!isValidOrderId(partnerId)) return null;

  const { data, error } = await withSkewRetry(
    () =>
      supabase
        .from('delivery_partners')
        .select(PARTNER_COLUMNS)
        .eq('id', partnerId)
        .maybeSingle(),
    2,
    400
  );

  if (error) {
    throw new Error(formatErrorMessage(error, 'Failed to load rider details'));
  }

  if (!data) return null;
  const activeCounts = await fetchActiveOrderCountsByPartner();
  return normalizeDeliveryPartner(data, activeCounts.get(String(data.id)) || 0);
}

/**
 * Fetches all assigned deliveries from Supabase keyed by order_id.
 */
export async function fetchAllAssignedDeliveries(): Promise<Record<string, Delivery>> {
  const [{ data, error }, partners] = await Promise.all([
    withSkewRetry(
      () =>
        supabase
          .from('deliveries')
          .select(DELIVERY_COLUMNS)
          .order('updated_at', { ascending: false }),
      2,
      500
    ),
    fetchDeliveryPartners().catch(() => [] as DeliveryPartner[]),
  ]);

  if (error) {
    throw new Error(formatErrorMessage(error, 'Failed to load deliveries'));
  }

  const partnerMap = new Map(partners.map((p) => [p.id, p]));
  const result: Record<string, Delivery> = {};
  for (const row of data || []) {
    if (!row.order_id) continue;
    if (!result[row.order_id]) {
      result[row.order_id] = normalizeDelivery(row, partnerMap);
    }
  }
  return result;
}

/**
 * Fetches the delivery record for a specific order from Supabase.
 */
export async function fetchDeliveryByOrderId(orderId: string): Promise<Delivery | null> {
  if (!isValidOrderId(orderId)) return null;

  const { data, error } = await withSkewRetry(
    () =>
      supabase
        .from('deliveries')
        .select(DELIVERY_COLUMNS)
        .eq('order_id', orderId)
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    2,
    400
  );

  if (error) {
    throw new Error(formatErrorMessage(error, 'Failed to load delivery record'));
  }

  if (!data) return null;

  let partner: DeliveryPartner | null = null;
  if (data.delivery_partner_id) {
    partner = await fetchRiderById(String(data.delivery_partner_id)).catch(() => null);
  }

  const delivery = normalizeDelivery(data);
  delivery.delivery_partner = partner;
  return delivery;
}

/**
 * Assigns a delivery partner strictly via the `assign_rider` database RPC.
 * The RPC assigns the rider, marks the rider busy, generates the delivery OTP, and logs tracking.
 */
export async function assignDeliveryPartner(
  orderId: string,
  partnerId: string,
  estimatedMinutes = 30,
  notes?: string
): Promise<Delivery> {
  if (!isValidOrderId(orderId) || !isValidOrderId(partnerId)) {
    throw new Error('Valid Order ID and delivery partner are required.');
  }

  const { error } = await supabase.rpc('assign_rider', {
    p_order_id: orderId,
    p_partner_id: partnerId,
    p_estimated_minutes: Math.min(1440, Math.max(1, Math.round(Number(estimatedMinutes) || 30))),
    p_notes: notes ? stripControlChars(notes, 300) || null : null,
  });

  if (error) {
    throw new Error(formatErrorMessage(error, 'Failed to assign delivery partner'));
  }

  const updated = await fetchDeliveryByOrderId(orderId);
  if (!updated) {
    throw new Error('Rider was assigned, but the updated delivery record could not be loaded.');
  }

  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent('rider_assigned', {
        detail: { orderId, partnerId, delivery: updated },
      })
    );
  }

  return updated;
}

/**
 * Auto-selects the active delivery partner with the fewest active orders (then highest rating)
 * and calls `assign_rider` RPC.
 */
export async function autoAssignNearestDeliveryPartner(
  orderId: string,
  estimatedMinutes = 30
): Promise<{ success: boolean; delivery?: Delivery; partner?: DeliveryPartner; message?: string }> {
  const partners = await fetchDeliveryPartners();
  const activePartners = partners.filter((p) => p.is_active);

  if (activePartners.length === 0) {
    return {
      success: false,
      message: 'No active delivery partners are currently available.',
    };
  }

  activePartners.sort((a, b) => {
    const aActive = a.current_active_orders || 0;
    const bActive = b.current_active_orders || 0;
    if (aActive !== bActive) return aActive - bActive;
    return (b.rating || 0) - (a.rating || 0);
  });

  const chosen = activePartners[0];
  const delivery = await assignDeliveryPartner(
    orderId,
    chosen.id,
    estimatedMinutes,
    'Auto-assigned to available rider'
  );

  return {
    success: true,
    delivery,
    partner: delivery.delivery_partner || chosen,
  };
}
