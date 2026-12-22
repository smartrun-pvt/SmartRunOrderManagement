import { createClient } from 'npm:@supabase/supabase-js@2';

interface FirebaseServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
  token_uri?: string;
}

interface OrderRecord {
  id?: string;
  short_id?: string | null;
  status?: string | null;
  recipient_name?: string | null;
  total_amount?: number | string | null;
  city?: string | null;
}

interface WebhookPayload {
  type?: string;
  table?: string;
  schema?: string;
  record?: OrderRecord | null;
}

const FCM_SCOPE = 'https://www.googleapis.com/auth/firebase.messaging';
const DEFAULT_TOKEN_URI = 'https://oauth2.googleapis.com/token';
const ALERT_CHANNEL_ID = 'smartrun_order_alerts_v2';
const REQUEST_TIMEOUT_MS = 8000;
const PENDING_STATUSES = new Set(['', 'pending', 'confirmed', 'placed']);

let cachedAccessToken: { token: string; expiresAtMs: number; projectId: string } | null = null;

function jsonResponse(body: Record<string, unknown>, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

const MAX_REQUEST_BODY_BYTES = 65_536;
const MAX_PUSH_TOKENS_PER_EVENT = 200;
const SAFE_ORDER_ID_REGEX = /^[A-Za-z0-9_-]{1,64}$/;
const CONTROL_CHARS_REGEX = /[\u0000-\u001F\u007F]+/g;

function stripControlChars(value: string, maxLength: number): string {
  return value.replace(CONTROL_CHARS_REGEX, ' ').trim().slice(0, maxLength);
}

async function timingSafeEqual(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b)),
  ]);
  const ab = new Uint8Array(hashA);
  const bb = new Uint8Array(hashB);
  let diff = 0;
  for (let i = 0; i < ab.length; i++) {
    diff |= ab[i] ^ bb[i];
  }
  return diff === 0;
}

function base64UrlEncode(input: Uint8Array | string): string {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function pemToArrayBuffer(pem: string): ArrayBuffer {
  const cleaned = pem
    .replace(/\\n/g, '\n')
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs = REQUEST_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function parseServiceAccount(): FirebaseServiceAccount {
  const raw = (
    Deno.env.get('FIREBASE_SERVICE_ACCOUNT_JSON') ||
    Deno.env.get('FIREBASE_SERVICE_ACCOUNT') ||
    ''
  ).trim();
  if (!raw) {
    throw new Error('Missing FIREBASE_SERVICE_ACCOUNT_JSON secret');
  }
  const parsed = JSON.parse(raw) as Partial<FirebaseServiceAccount>;
  if (!parsed.project_id || !parsed.client_email || !parsed.private_key) {
    throw new Error('Invalid FIREBASE_SERVICE_ACCOUNT_JSON shape');
  }
  const tokenUri = (parsed.token_uri || DEFAULT_TOKEN_URI).trim();
  if (tokenUri !== DEFAULT_TOKEN_URI) {
    throw new Error('Untrusted token_uri in FIREBASE_SERVICE_ACCOUNT_JSON');
  }
  return {
    project_id: parsed.project_id,
    client_email: parsed.client_email,
    private_key: parsed.private_key,
    token_uri: tokenUri,
  };
}

async function getFirebaseAccessToken(account: FirebaseServiceAccount): Promise<string> {
  const nowMs = Date.now();
  if (
    cachedAccessToken &&
    cachedAccessToken.projectId === account.project_id &&
    nowMs < cachedAccessToken.expiresAtMs - 60_000
  ) {
    return cachedAccessToken.token;
  }

  const nowSec = Math.floor(nowMs / 1000);
  const header = base64UrlEncode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64UrlEncode(
    JSON.stringify({
      iss: account.client_email,
      scope: FCM_SCOPE,
      aud: account.token_uri || DEFAULT_TOKEN_URI,
      iat: nowSec,
      exp: nowSec + 3600,
    })
  );
  const unsignedJwt = `${header}.${claim}`;

  const cryptoKey = await crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(account.private_key),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign']
  );

  const signature = await crypto.subtle.sign(
    'RSASSA-PKCS1-v1_5',
    cryptoKey,
    new TextEncoder().encode(unsignedJwt)
  );
  const assertion = `${unsignedJwt}.${base64UrlEncode(new Uint8Array(signature))}`;

  const tokenRes = await fetchWithTimeout(account.token_uri || DEFAULT_TOKEN_URI, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
  });

  if (!tokenRes.ok) {
    const errText = await tokenRes.text();
    throw new Error(`OAuth token exchange failed (${tokenRes.status}): ${errText.slice(0, 200)}`);
  }

  const tokenData = (await tokenRes.json()) as { access_token?: string; expires_in?: number };
  if (!tokenData.access_token) {
    throw new Error('OAuth response missing access_token');
  }

  cachedAccessToken = {
    token: tokenData.access_token,
    expiresAtMs: nowMs + (tokenData.expires_in ?? 3600) * 1000,
    projectId: account.project_id,
  };

  return tokenData.access_token;
}

function isSafeIdentifier(name: string): boolean {
  return /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name);
}

function formatAmount(raw: number | string | null | undefined): string {
  const num = typeof raw === 'number' ? raw : Number(raw ?? 0);
  if (!Number.isFinite(num) || num < 0) return '0';
  return Number.isInteger(num) ? String(num) : num.toFixed(2);
}

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  // Verify shared webhook secret before doing any privileged work
  const webhookSecret = Deno.env.get('ORDER_PUSH_WEBHOOK_SECRET')?.trim();
  const providedSecret = req.headers.get('x-webhook-secret')?.trim() || '';
  if (!webhookSecret || !(await timingSafeEqual(providedSecret, webhookSecret))) {
    return jsonResponse({ error: 'Unauthorized' }, 401);
  }

  const contentLengthHeader = Number(req.headers.get('content-length') || '0');
  if (Number.isFinite(contentLengthHeader) && contentLengthHeader > MAX_REQUEST_BODY_BYTES) {
    return jsonResponse({ error: 'Payload too large' }, 413);
  }

  let payload: WebhookPayload;
  try {
    const rawBody = await req.text();
    if (new TextEncoder().encode(rawBody).byteLength > MAX_REQUEST_BODY_BYTES) {
      return jsonResponse({ error: 'Payload too large' }, 413);
    }
    const parsed = JSON.parse(rawBody);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return jsonResponse({ error: 'Invalid JSON payload' }, 400);
    }
    payload = parsed as WebhookPayload;
  } catch {
    return jsonResponse({ error: 'Invalid JSON payload' }, 400);
  }

  // Only alert on newly inserted pending/confirmed/placed orders
  if (payload.type !== 'INSERT' || payload.table !== 'orders' || !payload.record?.id) {
    return jsonResponse({ skipped: true, reason: 'Not an order INSERT event' }, 200);
  }

  const order = payload.record;
  const orderId = String(order.id).trim();
  if (!SAFE_ORDER_ID_REGEX.test(orderId)) {
    return jsonResponse({ error: 'Invalid order ID format' }, 400);
  }
  const normalizedStatus = String(order.status ?? '').trim().toLowerCase();
  if (!PENDING_STATUSES.has(normalizedStatus)) {
    return jsonResponse({ skipped: true, reason: 'Order status is not pending' }, 200);
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')?.trim();
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim();
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: 'Missing Supabase server credentials' }, 500);
  }

  const tokensTable = (Deno.env.get('PUSH_TOKENS_TABLE') || 'push_tokens').trim();
  const tokenColumn = (Deno.env.get('PUSH_TOKEN_COLUMN') || 'token').trim();
  if (!isSafeIdentifier(tokensTable) || !isSafeIdentifier(tokenColumn)) {
    return jsonResponse({ error: 'Invalid push token table configuration' }, 500);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  // Load authorized admin/warehouse user IDs so delivery riders do not get warehouse order alarms
  const { data: adminRows, error: adminErr } = await supabase
    .from('admin_users')
    .select('user_id');

  if (adminErr) {
    console.error('[send-order-push] Admin user lookup error:', adminErr.message);
    return jsonResponse({ error: 'Failed to load admin users' }, 500);
  }

  const adminUserIds = Array.from(
    new Set((adminRows ?? []).map((row: Record<string, unknown>) => String(row.user_id ?? '').trim()).filter(Boolean))
  );

  if (adminUserIds.length === 0) {
    return jsonResponse({ sent: 0, failed: 0, pruned: 0 }, 200);
  }

  // Load registered Android FCM tokens for admin/warehouse accounts only
  const { data: rows, error: dbError } = await supabase
    .from(tokensTable)
    .select(tokenColumn)
    .eq('platform', 'android')
    .in('user_id', adminUserIds);

  if (dbError) {
    console.error('[send-order-push] Token lookup error:', dbError.message);
    return jsonResponse({ error: 'Failed to load device tokens' }, 500);
  }

  const tokens = Array.from(
    new Set(
      (rows ?? [])
        .map((row: Record<string, unknown>) => String(row[tokenColumn] ?? '').trim())
        .filter((token) => token.length > 0 && token.length <= 4096)
    )
  ).slice(0, MAX_PUSH_TOKENS_PER_EVENT);

  if (tokens.length === 0) {
    return jsonResponse({ sent: 0, failed: 0, pruned: 0 }, 200);
  }

  let account: FirebaseServiceAccount;
  let accessToken: string;
  try {
    account = parseServiceAccount();
    accessToken = await getFirebaseAccessToken(account);
  } catch (err) {
    console.error('[send-order-push] Firebase auth error:', err instanceof Error ? err.message : 'auth failed');
    return jsonResponse({ error: 'Firebase authentication failed' }, 500);
  }

  const shortId = stripControlChars(
    (order.short_id || orderId.slice(0, 8)).toString().toUpperCase(),
    24
  );
  const customerName = stripControlChars(String(order.recipient_name || 'Customer'), 80) || 'Customer';
  const amount = formatAmount(order.total_amount);
  const city = stripControlChars(String(order.city || 'Express Delivery'), 60) || 'Express Delivery';
  const title = `New Order Received #${shortId}`;
  const body = `${customerName} • Rs.${amount} • ${city}`;

  const endpoint = `https://fcm.googleapis.com/v1/projects/${encodeURIComponent(
    account.project_id
  )}/messages:send`;

  let sent = 0;
  let failed = 0;
  const staleTokens: string[] = [];

  // Send high-priority DATA-ONLY payloads (no top-level "notification" object) so Android
  // always wakes SmartRunFirebaseMessagingService and rings even when the app is closed.
  const results = await Promise.allSettled(
    tokens.map(async (token) => {
      const fcmRes = await fetchWithTimeout(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          message: {
            token,
            android: {
              priority: 'HIGH',
              ttl: '300s',
            },
            data: {
              order_id: orderId,
              orderId,
              title,
              body,
              customer_name: customerName,
              amount,
              city,
              channel_id: ALERT_CHANNEL_ID,
            },
          },
        }),
      });

      if (fcmRes.ok) {
        return { ok: true as const };
      }

      const errBody = await fcmRes.text();
      const isStale =
        fcmRes.status === 404 ||
        errBody.includes('UNREGISTERED') ||
        errBody.includes('registration-token-not-registered');

      if (isStale) {
        staleTokens.push(token);
      }

      return { ok: false as const, status: fcmRes.status, errBody: errBody.slice(0, 200) };
    })
  );

  for (const res of results) {
    if (res.status === 'fulfilled' && res.value.ok) {
      sent++;
    } else {
      failed++;
    }
  }

  // Prune dead/uninstalled FCM tokens cleanly
  let pruned = 0;
  if (staleTokens.length > 0) {
    const { error: deleteErr } = await supabase
      .from(tokensTable)
      .delete()
      .in(tokenColumn, staleTokens);
    if (!deleteErr) {
      pruned = staleTokens.length;
    } else {
      console.warn('[send-order-push] Failed pruning stale tokens:', deleteErr.message);
    }
  }

  return jsonResponse({ sent, failed, pruned }, 200);
});
