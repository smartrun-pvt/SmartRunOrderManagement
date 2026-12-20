import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeSearchTerm,
  classifyOrderSearch,
  normalizeAdminRole,
  isPrivilegedRole,
  isPermissionError,
  formatErrorMessage,
  formatMinutesOrDash,
  isOrderOnTheWay,
  classifyOrderTab,
  matchesOrderSearchQuery,
  matchesOrderFilter,
  isActiveOrderStatus,
  mergeUniqueOrdersById,
} from './orderHelpers';

describe('sanitizeSearchTerm', () => {
  it('strips commas, parentheses, percent, and asterisks', () => {
    assert.equal(sanitizeSearchTerm('  %foo, (bar)*  '), 'foo bar');
    assert.equal(sanitizeSearchTerm('DE7A0E6C'), 'DE7A0E6C');
    assert.equal(sanitizeSearchTerm('#de7a0e6c'), '#de7a0e6c');
  });

  it('returns empty string for nullish or whitespace input', () => {
    assert.equal(sanitizeSearchTerm(null), '');
    assert.equal(sanitizeSearchTerm(undefined), '');
    assert.equal(sanitizeSearchTerm('  ,()%*  '), '');
  });
});

describe('classifyOrderSearch', () => {
  it('returns empty for blank or punctuation-only queries', () => {
    assert.deepEqual(classifyOrderSearch(''), { kind: 'empty' });
    assert.deepEqual(classifyOrderSearch('  ,,,%%%  '), { kind: 'empty' });
  });

  it('detects 8-char hex short IDs with or without leading #', () => {
    assert.deepEqual(classifyOrderSearch('de7a0e6c'), {
      kind: 'short_id',
      value: 'DE7A0E6C',
    });
    assert.deepEqual(classifyOrderSearch('#de7a0e6c'), {
      kind: 'short_id',
      value: 'DE7A0E6C',
    });
  });

  it('detects full UUIDs', () => {
    const uuid = 'DE7A0E6C-1234-4567-89AB-CDEF01234567';
    assert.deepEqual(classifyOrderSearch(uuid), {
      kind: 'uuid',
      value: uuid.toLowerCase(),
    });
  });

  it('treats other queries as sanitized text', () => {
    assert.deepEqual(classifyOrderSearch('Priya, (380001)%'), {
      kind: 'text',
      value: 'Priya 380001',
    });
    assert.deepEqual(classifyOrderSearch('9876543210'), {
      kind: 'text',
      value: '9876543210',
    });
  });
});

describe('role helpers', () => {
  it('normalizes valid roles and defaults unknown values to warehouse', () => {
    assert.equal(normalizeAdminRole('warehouse'), 'warehouse');
    assert.equal(normalizeAdminRole('ADMIN'), 'admin');
    assert.equal(normalizeAdminRole('super_admin'), 'super_admin');
    assert.equal(normalizeAdminRole('unknown'), 'warehouse');
    assert.equal(normalizeAdminRole(null), 'warehouse');
  });

  it('grants privileged actions only to admin and super_admin', () => {
    assert.equal(isPrivilegedRole('warehouse'), false);
    assert.equal(isPrivilegedRole(null), false);
    assert.equal(isPrivilegedRole('admin'), true);
    assert.equal(isPrivilegedRole('super_admin'), true);
  });
});

describe('error formatting', () => {
  it('formats Postgres permission errors as friendly Not allowed messages', () => {
    assert.equal(isPermissionError({ code: '42501', message: 'permission denied' }), true);
    assert.equal(
      formatErrorMessage({ code: '42501', message: 'permission denied for function cancel_order' }),
      'Not allowed: permission denied for function cancel_order'
    );
    assert.equal(formatErrorMessage(new Error('Invalid OTP')), 'Invalid OTP');
    assert.equal(formatErrorMessage(null, 'Fallback'), 'Fallback');
  });
});

describe('formatMinutesOrDash', () => {
  it('returns dash when no data exists', () => {
    assert.equal(formatMinutesOrDash(null), '-');
    assert.equal(formatMinutesOrDash(undefined), '-');
    assert.equal(formatMinutesOrDash(Number.NaN), '-');
    assert.equal(formatMinutesOrDash(18), '18m');
  });
});

describe('isOrderOnTheWay & classifyOrderTab (strict On The Way contract)', () => {
  it('excludes pending, confirmed, packing, packed, and ready orders without rider pickup', () => {
    for (const status of ['pending', 'confirmed', 'packing', 'packed', 'ready']) {
      assert.equal(isOrderOnTheWay({ status, delivery: null }), false, `status=${status}`);
      assert.equal(classifyOrderTab({ status, delivery: null }), 'to-pack', `status=${status}`);
    }
  });

  it('excludes orders when rider is assigned but has NOT picked up yet', () => {
    const assignedNotPickedUp = {
      id: 'd1',
      order_id: 'o1',
      delivery_partner_id: 'r1',
      status: 'assigned' as const,
      picked_up_at: null,
    };
    assert.equal(isOrderOnTheWay({ status: 'packed', delivery: assignedNotPickedUp }), false);
    assert.equal(classifyOrderTab({ status: 'packed', delivery: assignedNotPickedUp }), 'to-pack');
    assert.equal(isOrderOnTheWay({ status: 'shipped', delivery: assignedNotPickedUp }), false);
    assert.equal(classifyOrderTab({ status: 'shipped', delivery: assignedNotPickedUp }), 'to-pack');
  });

  it('excludes shipped orders with no assigned rider', () => {
    assert.equal(isOrderOnTheWay({ status: 'shipped', delivery: null }), false);
    assert.equal(
      isOrderOnTheWay({
        status: 'shipped',
        delivery: {
          id: 'd1',
          order_id: 'o1',
          delivery_partner_id: null,
          status: 'unassigned',
        },
      }),
      false
    );
    assert.equal(
      isOrderOnTheWay({
        status: 'shipped',
        delivery: {
          id: 'd1',
          order_id: 'o1',
          delivery_partner_id: '   ',
          status: 'in_transit',
          picked_up_at: '2026-12-20T10:00:00Z',
        },
      }),
      false
    );
  });

  it('excludes pre-pickup order statuses even if delivery claims in_transit', () => {
    for (const status of ['pending', 'confirmed', 'packing']) {
      assert.equal(
        isOrderOnTheWay({
          status,
          delivery: {
            id: 'd1',
            order_id: 'o1',
            delivery_partner_id: 'r1',
            status: 'in_transit',
            picked_up_at: '2026-12-20T10:00:00Z',
          },
        }),
        false
      );
    }
  });

  it('includes orders ONLY when rider is assigned AND picked up / in transit', () => {
    assert.equal(
      isOrderOnTheWay({
        status: 'shipped',
        delivery: {
          id: 'd1',
          order_id: 'o1',
          delivery_partner_id: 'r1',
          status: 'in_transit',
          picked_up_at: '2026-12-20T10:00:00Z',
        },
      }),
      true
    );
    assert.equal(
      classifyOrderTab({
        status: 'packed',
        delivery: {
          id: 'd1',
          order_id: 'o1',
          delivery_partner_id: 'r1',
          status: 'in_transit',
          picked_up_at: '2026-12-20T10:00:00Z',
        },
      }),
      'on-the-way'
    );
    assert.equal(
      classifyOrderTab({
        status: 'shipped',
        delivery: {
          id: 'd1',
          order_id: 'o1',
          delivery_partner_id: 'r1',
          status: 'assigned',
          picked_up_at: '2026-12-20T10:00:00Z',
        },
      }),
      'on-the-way'
    );
    assert.equal(
      classifyOrderTab({
        status: 'shipped',
        delivery: {
          id: 'd1',
          order_id: 'o1',
          delivery_partner: {
            id: 'r1',
            name: 'Amit',
            phone: '9999999999',
            vehicle_type: 'bike',
            vehicle_number: 'WB01AB1234',
            is_active: true,
            rating: 5,
          },
          status: 'in_transit',
        },
      }),
      'on-the-way'
    );
    assert.equal(
      isOrderOnTheWay({
        status: 'shipped',
        delivery: {
          id: 'd1',
          order_id: 'o1',
          delivery_partner_id: 'r1',
          status: 'picked_up' as any,
        },
      }),
      true
    );
  });

  it('routes delivered, cancelled, and failed orders/deliveries to completed or cancelled', () => {
    assert.equal(
      classifyOrderTab({
        status: 'delivered',
        delivery: { id: 'd1', order_id: 'o1', delivery_partner_id: 'r1', status: 'in_transit' },
      }),
      'completed'
    );
    assert.equal(
      classifyOrderTab({
        status: 'shipped',
        delivery: { id: 'd1', order_id: 'o1', delivery_partner_id: 'r1', status: 'delivered' },
      }),
      'completed'
    );
    assert.equal(
      classifyOrderTab({
        status: 'cancelled',
        delivery: { id: 'd1', order_id: 'o1', delivery_partner_id: 'r1', status: 'in_transit' },
      }),
      'cancelled'
    );
    assert.equal(
      classifyOrderTab({
        status: 'shipped',
        delivery: { id: 'd1', order_id: 'o1', delivery_partner_id: 'r1', status: 'failed' },
      }),
      'cancelled'
    );
  });
});

describe('matchesOrderSearchQuery', () => {
  const sampleOrder = {
    id: '0d0d0e2d-0d49-4cd2-98be-475a2c1f6e61',
    short_id: '0D0D0E2D',
    recipient_name: 'Priya Das',
    recipient_phone: '9876543210',
    address_line1: 'Action Area 1, Newtown',
    city: 'Kolkata',
    state: 'West Bengal',
    pincode: '700156',
    order_items: [
      {
        id: 'i1',
        order_id: '0d0d0e2d-0d49-4cd2-98be-475a2c1f6e61',
        product_name: 'Anchor Roma Switch',
        quantity: 2,
        price_at_purchase: 120,
        sku: 'ANC-SW-101',
        brand: 'Anchor',
      },
    ],
    delivery: {
      id: 'd1',
      order_id: '0d0d0e2d-0d49-4cd2-98be-475a2c1f6e61',
      delivery_partner_id: 'r1',
      status: 'in_transit' as const,
      delivery_partner: {
        id: 'r1',
        name: 'Rahul Sen',
        phone: '9000011111',
        vehicle_type: 'bike' as const,
        vehicle_number: 'WB01AA1111',
        is_active: true,
        rating: 4.9,
        current_hub: 'Salt Lake Hub',
      },
    },
  };

  it('matches all orders when query is blank', () => {
    assert.equal(matchesOrderSearchQuery(sampleOrder, ''), true);
    assert.equal(matchesOrderSearchQuery(sampleOrder, '   '), true);
    assert.equal(matchesOrderSearchQuery(sampleOrder, null), true);
  });

  it('matches order ID, short ID with #, customer, location, product, SKU, and rider', () => {
    assert.equal(matchesOrderSearchQuery(sampleOrder, '#0d0d0e2d'), true);
    assert.equal(matchesOrderSearchQuery(sampleOrder, '0d0d'), true);
    assert.equal(matchesOrderSearchQuery(sampleOrder, 'priya'), true);
    assert.equal(matchesOrderSearchQuery(sampleOrder, '98765'), true);
    assert.equal(matchesOrderSearchQuery(sampleOrder, 'newtown'), true);
    assert.equal(matchesOrderSearchQuery(sampleOrder, '700156'), true);
    assert.equal(matchesOrderSearchQuery(sampleOrder, 'roma switch'), true);
    assert.equal(matchesOrderSearchQuery(sampleOrder, 'anc-sw-101'), true);
    assert.equal(matchesOrderSearchQuery(sampleOrder, 'rahul sen'), true);
    assert.equal(matchesOrderSearchQuery(sampleOrder, 'salt lake'), true);
  });

  it('returns false when query does not match any field', () => {
    assert.equal(matchesOrderSearchQuery(sampleOrder, 'nonexistent-xyz'), false);
  });
});

describe('matchesOrderFilter', () => {
  const fixedNow = new Date('2026-12-20T12:00:00Z').getTime();

  it('filters paid online vs COD orders', () => {
    assert.equal(matchesOrderFilter({ payment_status: 'paid' }, 'paid'), true);
    assert.equal(matchesOrderFilter({ payment_status: 'paid' }, 'cod'), false);
    assert.equal(matchesOrderFilter({ payment_status: 'pending', payment_method: 'cod' }, 'cod'), true);
    assert.equal(matchesOrderFilter({ payment_status: 'pending', payment_method: 'cod' }, 'paid'), false);
  });

  it('filters To Pack stages accurately', () => {
    assert.equal(matchesOrderFilter({ status: 'pending' }, 'pending_review'), true);
    assert.equal(matchesOrderFilter({ status: 'confirmed' }, 'pending_review'), true);
    assert.equal(matchesOrderFilter({ status: 'packing' }, 'packing'), true);
    assert.equal(matchesOrderFilter({ status: 'packed' }, 'packed'), true);
    assert.equal(matchesOrderFilter({ status: 'packing' }, 'packed'), false);
  });

  it('filters refund statuses for cancelled orders', () => {
    assert.equal(matchesOrderFilter({ refund_status: 'pending' }, 'refund_pending'), true);
    assert.equal(matchesOrderFilter({ refund_status: 'completed' }, 'refunded'), true);
    assert.equal(matchesOrderFilter({ refund_status: 'not_applicable' }, 'refund_pending'), false);
  });

  it('filters today and last7 using the provided timestamp', () => {
    const todayIso = new Date('2026-12-20T08:00:00Z').toISOString();
    const threeDaysAgoIso = new Date('2026-12-17T08:00:00Z').toISOString();
    const tenDaysAgoIso = new Date('2026-12-10T08:00:00Z').toISOString();

    assert.equal(matchesOrderFilter({}, 'today', todayIso, fixedNow), true);
    assert.equal(matchesOrderFilter({}, 'today', threeDaysAgoIso, fixedNow), false);
    assert.equal(matchesOrderFilter({}, 'last7', threeDaysAgoIso, fixedNow), true);
    assert.equal(matchesOrderFilter({}, 'last7', tenDaysAgoIso, fixedNow), false);
  });
});

describe('isActiveOrderStatus', () => {
  it('excludes terminal delivered, completed, cancelled, rejected, and failed statuses', () => {
    assert.equal(isActiveOrderStatus('delivered'), false);
    assert.equal(isActiveOrderStatus('completed'), false);
    assert.equal(isActiveOrderStatus('cancelled'), false);
    assert.equal(isActiveOrderStatus('canceled'), false);
    assert.equal(isActiveOrderStatus('rejected'), false);
    assert.equal(isActiveOrderStatus('failed'), false);
    assert.equal(isActiveOrderStatus('DELIVERED'), false);
  });

  it('keeps active, null, blank, and custom pre-completion statuses', () => {
    assert.equal(isActiveOrderStatus('pending'), true);
    assert.equal(isActiveOrderStatus('confirmed'), true);
    assert.equal(isActiveOrderStatus('packing'), true);
    assert.equal(isActiveOrderStatus('packed'), true);
    assert.equal(isActiveOrderStatus('shipped'), true);
    assert.equal(isActiveOrderStatus(null), true);
    assert.equal(isActiveOrderStatus(''), true);
    assert.equal(isActiveOrderStatus('awaiting_pickup'), true);
  });
});

describe('mergeUniqueOrdersById', () => {
  const baseOrder = (id: string, status: any = 'pending') =>
    ({
      id,
      status,
      total_amount: 100,
      subtotal: 100,
      pincode: '700156',
      placed_at: '2026-12-20T00:00:00Z',
      recipient_name: 'Test',
      recipient_phone: '9999999999',
      address_line1: 'Street 1',
      city: 'Kolkata',
      state: 'WB',
    });

  it('updates matching IDs in place and appends unseen orders without duplicates', () => {
    const merged = mergeUniqueOrdersById(
      [baseOrder('a', 'pending'), baseOrder('b', 'packing')],
      [baseOrder('b', 'packed'), baseOrder('c', 'pending')]
    );
    assert.deepEqual(
      merged.map((o) => ({ id: o.id, status: o.status })),
      [
        { id: 'a', status: 'pending' },
        { id: 'b', status: 'packed' },
        { id: 'c', status: 'pending' },
      ]
    );
  });
});
