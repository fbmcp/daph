// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { compact, formatRange } from './format';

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
