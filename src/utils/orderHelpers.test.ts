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
