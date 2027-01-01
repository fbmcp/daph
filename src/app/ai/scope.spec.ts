// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { dashboardScope } from './scope';

// 2025-12-05T14:00:00Z
const DATA_END = Date.parse('2025-12-05T14:00:00Z') / 1000;

describe('dashboardScope', () => {
  it('returns null when no dashboard filters are active', () => {
    expect(dashboardScope({}, DATA_END)).toBeNull();
    expect(dashboardScope({}, DATA_END, 'hotels')).toEqual({ preset: 'hotels' });
    expect(dashboardScope({}, DATA_END, 'real-estate')).toEqual({
      preset: 'real-estate',
      domain: 'market',
    });
    expect(dashboardScope({ range: 'every' }, DATA_END)).toBeNull();
  });

  it('resolves dashboard filter ranges against DataClock and includes workflows and terminal', () => {
    expect(
      dashboardScope({ range: 'last_7d', workflows: ['atm'], terminal: 'T-01' }, DATA_END),
    ).toEqual({
      from: '2025-11-29T00:00:00.000Z',
      to: '2025-12-05T14:00:00.000Z',
      workflows: ['atm'],
      entity: 'T-01',
    });
  });

  it('keeps explicit custom from/to bounds on dashboards', () => {
    expect(
      dashboardScope({ from: '2025-10-01T00:00:00Z', to: '2025-10-08T00:00:00Z' }, DATA_END),
    ).toEqual({
      from: '2025-10-01T00:00:00Z',
      to: '2025-10-08T00:00:00Z',
    });
  });
});
