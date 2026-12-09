// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { compact, fieldLabel, formatFieldValue, formatRange, formatShare, polarityTone } from './format';

const t = (iso: string) => Date.parse(iso) / 1000;

describe('compact', () => {
  it('shortens axis numbers', () => {
    expect(compact(950)).toBe('950');
    expect(compact(1500)).toBe('1.5k');
    expect(compact(1_200_000)).toBe('1.2M');
  });
});

describe('formatRange', () => {
  it('shows a whole UTC day as its date', () => {
    expect(formatRange(t('2026-11-11T00:00:00Z'), t('2026-11-12T00:00:00Z'))).not.toContain('UTC');
    expect(formatRange(t('2026-11-11T00:00:00Z'), t('2026-11-12T00:00:00Z'))).toMatch(/11/);
  });

  it('shows times within a day in UTC', () => {
    const s = formatRange(t('2026-11-11T15:15:00Z'), t('2026-11-11T15:30:00Z'));
    expect(s).toContain('15:15');
    expect(s).toContain('15:30');
    expect(s.endsWith('UTC')).toBe(true);
  });

  it('shows both dates when a range crosses midnight', () => {
    const s = formatRange(t('2026-11-11T22:00:00Z'), t('2026-11-12T02:00:00Z'));
    expect(s.match(/Nov|11|12/g)?.length).toBeGreaterThan(2);
  });
});

describe('formatShare', () => {
  it('never rounds below-100% shares up to 100%', () => {
    expect(formatShare(0)).toBe('0%');
    expect(formatShare(-0.1)).toBe('0%');
    expect(formatShare(0.0005)).toBe('<0.1%');
    expect(formatShare(0.054)).toBe('5.4%');
    expect(formatShare(0.5)).toBe('50%');
    expect(formatShare(0.995)).toBe('99.9%');
    expect(formatShare(0.996)).toBe('99.9%');
    expect(formatShare(0.9999)).toBe('99.9%');
    expect(formatShare(1)).toBe('100%');
  });
});

describe('Schema v5 field formatting & polarity', () => {
  it('formats currency, percent, integer, compact, durationMs, and plain fields', () => {
    expect(formatFieldValue(null, { role: 'measure', format: 'currency', unit: 'USD' })).toBe('—');
    expect(formatFieldValue(42.5, { role: 'measure', format: 'currency', unit: '$' })).toBe('$42.50');
    expect(formatFieldValue(1250, { role: 'measure', format: 'currency', unit: 'USD' })).toMatch(/1,250/);
    expect(formatFieldValue(12.345, { role: 'measure', format: 'percent' })).toBe('12.35%');
    expect(formatFieldValue(0.25, { role: 'measure', format: 'percent', unit: 'ratio' })).toBe('25%');
    expect(formatFieldValue(15.6, { role: 'measure', format: 'integer', unit: 'pts' })).toBe('16 pts');
    expect(formatFieldValue(1500, { role: 'measure', format: 'compact', unit: 'tx' })).toBe('1.5k tx');
    expect(formatFieldValue(450, { role: 'measure', format: 'durationMs' })).toBe('450 ms');
    expect(formatFieldValue(2500, { role: 'measure', format: 'durationMs' })).toBe('2.50 s');
    expect(formatFieldValue(125000, { role: 'measure', format: 'durationMs' })).toBe('2m 5s');
  });

  it('resolves labels and polarity tones', () => {
    expect(fieldLabel('gmv', { gmv: { role: 'measure', label: 'Gross Volume' } })).toBe('Gross Volume');
    expect(fieldLabel('@source')).toBe('Source');
    expect(fieldLabel('@time')).toBe('Time');
    expect(polarityTone(10, 'higherBetter')).toBe('ok');
    expect(polarityTone(10, 'lowerBetter')).toBe('bad');
    expect(polarityTone(-5, 'lowerBetter')).toBe('ok');
    expect(polarityTone(10, 'neutral')).toBe('neutral');
  });
});
