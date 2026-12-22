const CACHE_NAME = 'smartrun-admin-v5';
const SAFE_ORDER_ID_RE = /^[A-Za-z0-9_-]{1,64}$/;

function toSafeOrderPath(rawOrderId) {
  if (typeof rawOrderId !== 'string') return '/orders';
  const trimmed = rawOrderId.trim();
  return SAFE_ORDER_ID_RE.test(trimmed) ? `/orders/${trimmed}` : '/orders';
}

function toSafeSameOriginPath(rawUrl) {
  if (typeof rawUrl !== 'string') return '/orders';
  const trimmed = rawUrl.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return '/orders';
  }
  try {
    const resolved = new URL(trimmed, self.location.origin);
    if (resolved.origin !== self.location.origin) return '/orders';
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return '/orders';
  }
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      );
    })
  );
  self.clients.claim();
});

// Handle incoming background Push Notifications when app / web tab is closed
self.addEventListener('push', (event) => {
  let data = {
    title: '⚡ New Order Received!',
    body: 'Incoming warehouse order requires immediate fulfillment.',
    orderId: ''
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        if (typeof parsed.title === 'string') data.title = parsed.title.slice(0, 120);
        if (typeof parsed.body === 'string') data.body = parsed.body.slice(0, 240);
        if (typeof parsed.orderId === 'string') data.orderId = parsed.orderId;
      }
    } catch {
      const text = event.data.text();
      if (typeof text === 'string' && text.trim()) {
        data.body = text.trim().slice(0, 240);
      }
    }
  }

  const safeOrderId =
    typeof data.orderId === 'string' && SAFE_ORDER_ID_RE.test(data.orderId.trim())
      ? data.orderId.trim()
      : '';

  const options = {
    body: data.body,
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    vibrate: [300, 150, 300, 150, 600],
    data: {
      url: toSafeOrderPath(safeOrderId),
      orderId: safeOrderId,
    },
    requireInteraction: true,
    tag: safeOrderId ? `smartrun-order-${safeOrderId}` : 'smartrun-new-order',
    renotify: true,
    ...(safeOrderId
      ? {
          actions: [
            { action: 'accept', title: 'Accept' },
            { action: 'view', title: 'View Details' },
          ],
        }
      : {}),
  };

  event.waitUntil(
    self.registration.showNotification(data.title, options)
  );
});

// Focus or open app when user taps the notification
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  let targetUrl = toSafeSameOriginPath(event.notification.data && event.notification.data.url);
  if (event.action === 'accept' && targetUrl.startsWith('/orders/') && targetUrl.length > 8) {
    const separator = targetUrl.includes('?') ? '&' : '?';
    targetUrl = toSafeSameOriginPath(`${targetUrl}${separator}action=accept`);
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if (client.url && 'focus' in client) {
          client.navigate(targetUrl);
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  let url;
  try {
    url = new URL(event.request.url);
  } catch {
    return;
  }

  // Never intercept non-http(s), cross-origin, Supabase, API, or Vite dev/source requests
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  if (url.origin !== self.location.origin) return;
  if (url.hostname.includes('supabase.co')) return;
  if (
    url.pathname.startsWith('/api/') ||
    url.pathname.startsWith('/@') ||
    url.pathname.startsWith('/node_modules/') ||
    url.pathname.startsWith('/src/')
  ) {
    return;
  }

  event.respondWith(
    fetch(event.request).catch(async () => {
      const cached = await caches.match(event.request);
      return cached || Response.error();
    })
  );
});
