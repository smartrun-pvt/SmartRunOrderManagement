export function formatCurrency(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || isNaN(amount)) return '₹0.00';
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(amount);
}

export function formatDateTime(dateStr: string | null | undefined): string {
  if (!dateStr) return '—';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });
  } catch {
    return dateStr;
  }
}

export function formatShortId(id: string | null | undefined): string {
  if (!id) return '---';
  const clean = id.startsWith('#') ? id.slice(1) : id;
  if (clean.includes('-')) {
    return clean.split('-')[0].toUpperCase();
  }
  if (clean.length > 8) {
    return clean.slice(0, 8).toUpperCase();
  }
  return clean.toUpperCase();
}

export function getPaymentBadge(paymentStatus: string | null | undefined) {
  const norm = (paymentStatus || '').toLowerCase();
  if (norm === 'paid' || norm === 'completed' || norm === 'success') {
    return {
      label: 'Paid',
      bg: 'bg-emerald-50',
      text: 'text-emerald-800',
      border: 'border-emerald-300',
    };
  }
  if (norm === 'pending' || norm === 'unpaid') {
    return {
      label: 'Unpaid',
      bg: 'bg-amber-50',
      text: 'text-amber-800',
      border: 'border-amber-300',
    };
  }
  if (norm === 'cod' || norm === 'cash_on_delivery') {
    return {
      label: 'Cash On Delivery',
      bg: 'bg-sky-50',
      text: 'text-sky-800',
      border: 'border-sky-300',
    };
  }
  if (norm === 'failed') {
    return {
      label: 'Failed',
      bg: 'bg-rose-50',
      text: 'text-rose-800',
      border: 'border-rose-300',
    };
  }
  return {
    label: paymentStatus || 'Pending',
    bg: 'bg-slate-100',
    text: 'text-slate-700',
    border: 'border-slate-300',
  };
}

/**
 * Calculates human duration string e.g. "18 mins ago" or "2 hrs"
 */
export function formatTimeElapsed(fromIso: string | null | undefined): string {
  if (!fromIso) return '—';
  try {
    const diffMs = Date.now() - new Date(fromIso).getTime();
    if (diffMs < 0) return 'Just now';
    const mins = Math.floor(diffMs / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ${mins % 60}m ago`;
    const days = Math.floor(hrs / 24);
    return `${days}d ago`;
  } catch {
    return '—';
  }
}

/**
 * State/UT short codes (update here if a state is officially renamed in the future).
 * Unlisted single-word names fall back cleanly to the incoming name so renames still display accurately.
 */
const STATE_SHORT_CODES: Record<string, string> = {
  'west bengal': 'WB',
  'andhra pradesh': 'AP',
  'arunachal pradesh': 'AR',
  assam: 'AS',
  bihar: 'BR',
  chhattisgarh: 'CG',
  delhi: 'DL',
  goa: 'GA',
  gujarat: 'GJ',
  haryana: 'HR',
  'himachal pradesh': 'HP',
  jharkhand: 'JH',
  karnataka: 'KA',
  kerala: 'KL',
  'madhya pradesh': 'MP',
  maharashtra: 'MH',
  manipur: 'MN',
  meghalaya: 'ML',
  mizoram: 'MZ',
  nagaland: 'NL',
  odisha: 'OD',
  orissa: 'OD',
  punjab: 'PB',
  rajasthan: 'RJ',
  sikkim: 'SK',
  'tamil nadu': 'TN',
  telangana: 'TS',
  tripura: 'TR',
  'uttar pradesh': 'UP',
  uttarakhand: 'UK',
  'jammu and kashmir': 'JK',
  ladakh: 'LA',
  chandigarh: 'CH',
  puducherry: 'PY',
};

export function formatStateShortCode(state?: string | null): string {
  const cleaned = (state || '').trim();
  if (!cleaned) return '';
  const mapped = STATE_SHORT_CODES[cleaned.toLowerCase()];
  if (mapped) return mapped;
  if (/^[a-z]{2,3}$/i.test(cleaned)) return cleaned.toUpperCase();
  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return words
      .map((w) => w[0]?.toUpperCase() || '')
      .join('')
      .slice(0, 3);
  }
  return cleaned;
}

function pickCleanAreaSegment(
  raw: string | null | undefined,
  stateName: string,
  stateShort: string
): string {
  if (!raw) return '';
  const stateLower = stateName.toLowerCase();
  const shortLower = stateShort.toLowerCase();
  const parts = raw
    .split(',')
    .map((p) => p.replace(/\b\d{6}\b/g, '').trim())
    .filter(Boolean)
    .filter((p) => {
      const lower = p.toLowerCase();
      if (lower === 'india' || lower === stateLower || lower === shortLower) return false;
      if (/^\d+[a-z]?$/i.test(p)) return false; // pure house/plot number
      if (/^(flat|house|plot|floor|room|shop|block)\s*[-#]?\s*\d+[a-z]?$/i.test(lower)) return false;
      return true;
    });

  if (parts.length === 0) return '';
  // Prefer the last meaningful locality/area segment (e.g. "Flat 4B, Action Area 1, Newtown" -> "Newtown")
  return parts[parts.length - 1];
}

export function formatShortDropLocation(order: {
  address_line1?: string | null;
  address_line2?: string | null;
  landmark?: string | null;
  city?: string | null;
  state?: string | null;
  pincode?: string | null;
}): string {
  const rawState = (order.state || '').trim();
  const stateShort = formatStateShortCode(rawState);

  const areaFromLine2 = pickCleanAreaSegment(order.address_line2, rawState, stateShort);
  const areaFromLine1 = pickCleanAreaSegment(order.address_line1, rawState, stateShort);
  const city = (order.city || '').trim();
  const rawLandmark = (order.landmark || '').replace(/^near\s+/i, '').trim();
  const areaFromLandmark = pickCleanAreaSegment(rawLandmark, rawState, stateShort);

  // Use town/area name first (e.g. "Newtown", "CC1"), then fall back to city/pincode
  const area = areaFromLine2 || areaFromLine1 || areaFromLandmark || city || (order.pincode || '').trim();

  if (area && stateShort) {
    if (area.toLowerCase().endsWith(`, ${stateShort.toLowerCase()}`)) return area;
    return `${area}, ${stateShort}`;
  }
  return area || stateShort || 'Drop Location';
}


