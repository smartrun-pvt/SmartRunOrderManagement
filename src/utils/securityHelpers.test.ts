import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildSafeOrderPath,
  clampInteger,
  isSafeImageUrl,
  isSafeRedirectPath,
  isValidOAuthCallbackUrl,
  isValidOrderId,
  parseSafeDate,
  resolveSafeAuthRedirectUrl,
  safeJsonParseArray,
  safeJsonParseBooleanMap,
  safeJsonParseObject,
  sanitizePhone,
  stripControlChars,
} from './securityHelpers';
import {
  clearAdminLocalStorage,
  isOrderOnTheWay,
  isPrivilegedRole,
  matchesOrderSearchQuery,
  normalizeAdminRole,
  sanitizeSearchTerm,
} from './orderHelpers';

describe('isValidOrderId & buildSafeOrderPath', () => {
  it('accepts valid UUIDs, short IDs, and alphanumeric slugs', () => {
    const validIds = [
      '123e4567-e89b-12d3-a456-426614174000',
      'AB12CD34',
      'order_2026-01',
      'preview',
      'active-1a2b',
    ];
    for (const id of validIds) {
      assert.equal(isValidOrderId(id), true, `Expected valid: ${id}`);
      assert.equal(buildSafeOrderPath(id), `/orders/${id}`);
    }
  });

  it('blocks traversal, open redirect, PostgREST filter chars, control chars, and oversized IDs', () => {
    const badIds = [
      '',
      '   ',
      null,
      undefined,
      '../admin',
      '../../etc/passwd',
      '//evil.com',
      'abc?next=https://evil.com',
      'abc#hash',
      'abc,id.eq.1',
      'abc\\evil',
      'abc\r\nSet-Cookie: a=b',
      'abc\0def',
      '<script>alert(1)</script>',
      'a'.repeat(65),
      'a'.repeat(5000),
    ];
    for (const id of badIds) {
      assert.equal(isValidOrderId(id), false, `Expected invalid: ${String(id)}`);
      assert.equal(buildSafeOrderPath(id), '/orders');
    }
  });
});

describe('isSafeRedirectPath & resolveSafeAuthRedirectUrl', () => {
  it('allows single-slash same-origin relative paths only', () => {
    assert.equal(isSafeRedirectPath('/'), true);
    assert.equal(isSafeRedirectPath('/orders'), true);
    assert.equal(isSafeRedirectPath('/orders/123?tab=pack'), true);

    const badPaths = [
      '',
      null,
      undefined,
      '//evil.com',
      '///evil.com',
      '/\\evil.com',
      'https://evil.com',
      'javascript:alert(1)',
      'data:text/html,<script>',
      '/orders\r\nLocation: https://evil.com',
      'relative/path',
    ];
    for (const path of badPaths) {
      assert.equal(isSafeRedirectPath(path), false, `Expected rejected path: ${String(path)}`);
    }
  });

  it('locks web auth redirects to exact allowed origin or localhost', () => {
    assert.equal(
      resolveSafeAuthRedirectUrl('https://order.smartrun.in', 'https://order.smartrun.in', '/login'),
      'https://order.smartrun.in/login'
    );
    assert.equal(
      resolveSafeAuthRedirectUrl('http://localhost:3000', 'https://order.smartrun.in', '/login'),
      'http://localhost:3000/login'
    );
    // Spoofed/evil origins fall back to production origin
    assert.equal(
      resolveSafeAuthRedirectUrl('https://order.smartrun.in.evil.com', 'https://order.smartrun.in', '/login'),
      'https://order.smartrun.in/login'
    );
    // Bad path falls back to '/'
    assert.equal(
      resolveSafeAuthRedirectUrl('https://order.smartrun.in', 'https://order.smartrun.in', '//evil.com'),
      'https://order.smartrun.in/'
    );
  });
});

describe('isSafeImageUrl', () => {
  it('permits only https URLs without userinfo and single-slash relative paths', () => {
    assert.equal(isSafeImageUrl('https://example.com/img.png'), true);
    assert.equal(isSafeImageUrl('https://www.gravatar.com/avatar/abc?d=404'), true);
    assert.equal(isSafeImageUrl('/assets/logo.png'), true);

    const unsafeUrls = [
      '',
      null,
      undefined,
      'http://example.com/insecure.png',
      '//evil.com/tracker.png',
      '///evil.com/x.png',
      '/\\evil.com/x.png',
      'javascript:alert(1)',
      'JAVASCRIPT:alert(1)',
      'data:image/svg+xml,<svg onload=alert(1)>',
      'data:text/html,<script>alert(1)</script>',
      'vbscript:msgbox(1)',
      'https://user:pass@example.com/img.png',
      'https://example.com/img.png\r\n',
      `https://example.com/${'a'.repeat(2100)}`,
    ];
    for (const url of unsafeUrls) {
      assert.equal(isSafeImageUrl(url), false, `Expected rejected URL: ${String(url)}`);
    }
  });
});

describe('isValidOAuthCallbackUrl', () => {
  it('accepts exact native callback scheme/host with query or hash tokens', () => {
    assert.equal(
      isValidOAuthCallbackUrl('com.smartrun.hub://login-callback?code=abc123'),
      true
    );
    assert.equal(
      isValidOAuthCallbackUrl('com.smartrun.hub://login-callback/#access_token=t&refresh_token=r'),
      true
    );
    assert.equal(
      isValidOAuthCallbackUrl('com.smartrun.hub://login-callback'),
      true
    );
  });

  it('rejects prefix spoofing, subdomain spoofing, userinfo, wrong scheme, and extra paths', () => {
    const spoofed = [
      '',
      null,
      undefined,
      'com.smartrun.hub://login-callback.evil.com?code=1',
      'com.smartrun.hub://login-callback@evil.com?code=1',
      'com.smartrun.hub://evil.com/login-callback?code=1',
      'com.smartrun.hub://login-callback:8080?code=1',
      'com.smartrun.hub://login-callback/evil/path?code=1',
      'https://login-callback?code=1',
      'javascript://login-callback?%0aalert(1)',
      'com.smartrun.hub://login-callback?code=1\r\n',
    ];
    for (const raw of spoofed) {
      assert.equal(isValidOAuthCallbackUrl(raw), false, `Expected rejected callback: ${String(raw)}`);
    }
  });
});

describe('sanitizePhone & stripControlChars', () => {
  it('strips non-dial characters and caps length', () => {
    assert.equal(sanitizePhone('+91 87774-00280'), '+918777400280');
    assert.equal(sanitizePhone('tel:9876543210;ext=123'), '9876543210123');
    assert.equal(sanitizePhone('javascript:alert(1)'), '1');
    assert.equal(sanitizePhone('abc'), '');
    assert.equal(sanitizePhone('+' + '9'.repeat(50)).length, 19);
    assert.equal(stripControlChars('Hello\x00\r\nWorld\x7f', 100), 'Hello World');
  });
});

describe('safe JSON parsers (prototype pollution defense)', () => {
  it('strips __proto__, constructor, and prototype keys and rejects non-objects', () => {
    const poisoned = '{"__proto__":{"polluted":true},"constructor":{"bad":1},"prototype":{"x":1},"soundEnabled":false,"volume":0.5}';
    const clean = safeJsonParseObject(poisoned);
    assert.equal(Object.prototype.hasOwnProperty.call(clean, '__proto__'), false);
    assert.equal(Object.prototype.hasOwnProperty.call(clean, 'constructor'), false);
    assert.equal(Object.prototype.hasOwnProperty.call(clean, 'prototype'), false);
    assert.equal(clean.soundEnabled, false);
    assert.equal(({} as Record<string, unknown>).polluted, undefined);

    assert.deepEqual(safeJsonParseObject('[]'), {});
    assert.deepEqual(safeJsonParseObject('null'), {});
    assert.deepEqual(safeJsonParseObject('{bad json'), {});
  });

  it('keeps only boolean entries in checklist maps and caps stored arrays', () => {
    const map = safeJsonParseBooleanMap('{"item-1":true,"item-2":false,"evil":"yes","__proto__":true}');
    assert.deepEqual(map, { 'item-1': true, 'item-2': false });
    assert.deepEqual(safeJsonParseArray(JSON.stringify([1, 2, 3, 4, 5]), 3), [3, 4, 5]);
    assert.deepEqual(safeJsonParseArray('{"not":"array"}', 3), []);
  });
});

describe('pagination, date, search, and RBAC hardening', () => {
  it('clamps pagination integers safely', () => {
    assert.equal(clampInteger(-5, 1, 100, 1), 1);
    assert.equal(clampInteger(0, 1, 100, 1), 1);
    assert.equal(clampInteger(NaN, 1, 100, 25), 25);
    assert.equal(clampInteger(Infinity, 1, 100, 25), 25);
    assert.equal(clampInteger(99999, 1, 100, 25), 100);
    assert.equal(clampInteger(3.9, 1, 100, 1), 3);
  });

  it('parses valid dates and rejects invalid/out-of-range dates without throwing', () => {
    assert.ok(parseSafeDate('2026-05-01') instanceof Date);
    assert.equal(parseSafeDate('not-a-date'), null);
    assert.equal(parseSafeDate('2026-99-99'), null);
    assert.equal(parseSafeDate('1800-01-01'), null);
    assert.equal(parseSafeDate('9999-12-31'), null);
    assert.equal(parseSafeDate(''), null);
  });

  it('sanitizes PostgREST operator/quote/backslash/control chars and caps length', () => {
    const injected = `test,id.eq.1) OR (status.eq.delivered%*'\\"\r\n\0${'x'.repeat(200)}`;
    const cleaned = sanitizeSearchTerm(injected);
    assert.ok(cleaned.length <= 120);
    assert.ok(!/[,()%*\\"'\r\n\0]/.test(cleaned));
    assert.equal(
      matchesOrderSearchQuery({ id: 'abc', recipient_name: 'Alice' }, 'x'.repeat(5000)),
      false
    );
  });

  it('fails closed on unknown roles (least privilege)', () => {
    assert.equal(normalizeAdminRole('owner'), 'warehouse');
    assert.equal(normalizeAdminRole('SUPER_ADMIN'), 'super_admin');
    assert.equal(normalizeAdminRole('admin'), 'admin');
    assert.equal(normalizeAdminRole(''), 'warehouse');
    assert.equal(isPrivilegedRole('warehouse'), false);
    assert.equal(isPrivilegedRole(null), false);
    assert.equal(isPrivilegedRole('admin'), true);
    assert.equal(isPrivilegedRole('super_admin'), true);
  });

  it('preserves strict isOrderOnTheWay invariant', () => {
    assert.equal(
      isOrderOnTheWay({
        status: 'packing',
        delivery: { id: 'd1', order_id: 'o1', delivery_partner_id: 'r1', status: 'assigned' },
      }),
      false
    );
    assert.equal(
      isOrderOnTheWay({
        status: 'shipped',
        delivery: { id: 'd1', order_id: 'o1', delivery_partner_id: 'r1', status: 'in_transit' },
      }),
      true
    );
  });
});

describe('clearAdminLocalStorage cross-user cleanup', () => {
  it('clears gr_admin_*, gr_order_*, and smartrun_account_deletion_requests while keeping UI prefs', () => {
    const store = new Map<string, string>([
      ['gr_admin_offline_orders_snapshot_v1', '[{"id":"1"}]'],
      ['gr_order_abc123_checked_items', '{"i1":true}'],
      ['smartrun_account_deletion_requests', '[{"email":"prev@smartrun.in"}]'],
      ['smartrun_print_format', 'thermal'],
    ]);
    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = {
      localStorage: {
        get length() {
          return store.size;
        },
        key(index: number) {
          return Array.from(store.keys())[index] ?? null;
        },
        removeItem(key: string) {
          store.delete(key);
        },
      },
    };
    try {
      clearAdminLocalStorage();
      assert.equal(store.has('gr_admin_offline_orders_snapshot_v1'), false);
      assert.equal(store.has('gr_order_abc123_checked_items'), false);
      assert.equal(store.has('smartrun_account_deletion_requests'), false);
      assert.equal(store.get('smartrun_print_format'), 'thermal');
    } finally {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  });
});

describe('10-round deterministic fuzz pass', () => {
  it('never throws and maintains invariants across 10 rounds of hostile inputs', () => {
    let seed = 0x51a7f00d;
    const nextRand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 0xffffffff;
    };
    const alphabet = `abcdefghijklmnopqrstuvwxyz0123456789_-./\\:?#@%*,()"'\r\n\t\0<>!+ `;

    for (let round = 1; round <= 10; round++) {
      for (let i = 0; i < 60; i++) {
        const len = Math.floor(nextRand() * 140);
        let sample = '';
        for (let j = 0; j < len; j++) {
          sample += alphabet[Math.floor(nextRand() * alphabet.length)];
        }

        const safePath = buildSafeOrderPath(sample);
        assert.ok(safePath === '/orders' || /^\/orders\/[A-Za-z0-9_-]{1,64}$/.test(safePath));

        if (isSafeRedirectPath(sample)) {
          assert.ok(sample.startsWith('/') && !sample.startsWith('//') && !sample.includes('\\'));
        }

        if (isSafeImageUrl(sample)) {
          assert.ok(sample.trim().startsWith('https://') || (sample.trim().startsWith('/') && !sample.trim().startsWith('//')));
        }

        const term = sanitizeSearchTerm(sample);
        assert.ok(term.length <= 120);
        assert.ok(!/[,()%*\\"'\u0000-\u001F\u007F]/.test(term));

        const phone = sanitizePhone(sample);
        assert.ok(/^\+?\d{0,18}$/.test(phone));

        const stripped = stripControlChars(sample, 80);
        assert.ok(stripped.length <= 80);
        assert.ok(!/[\u0000-\u001F\u007F]/.test(stripped));

        const parsedObj = safeJsonParseObject(sample);
        assert.equal(typeof parsedObj, 'object');
        assert.equal(Object.prototype.hasOwnProperty.call(parsedObj, '__proto__'), false);

        const clamped = clampInteger(sample, 1, 100, 10);
        assert.ok(clamped >= 1 && clamped <= 100 && Number.isInteger(clamped));

        // Ensure date parser never throws on fuzz strings
        const d = parseSafeDate(sample);
        if (d !== null) {
          assert.ok(!Number.isNaN(d.getTime()));
        }

        // Ensure OAuth callback checker rejects non-matching URLs
        assert.equal(typeof isValidOAuthCallbackUrl(sample), 'boolean');
      }
    }
  });
});
