// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { dashboardScope, filtersInWords, scopeOf } from './scope';

// 2025-12-05T14:00:00Z
const DATA_END = Date.parse('2025-12-05T14:00:00Z') / 1000;

describe('scopeOf', () => {
  const ws = { title: 'Seaside', preset: 'hotels', workflowIds: ['bookings', 'stays'] };

  it('names the workspace, its workflows and the page range in the assistant’s words', () => {
    expect(scopeOf(ws, { range: '30d', workflows: [], filters: [] })).toEqual({
      preset: 'hotels',
      workspace: 'Seaside',
      workflows: ['bookings', 'stays'],
      range: 'last_30d',
    });
  });

  it('resolves relative ranges against DataClock when `at` is given', () => {
    expect(scopeOf(ws, { range: '30d', workflows: [], filters: [] }, DATA_END)).toEqual({
      preset: 'hotels',
      workspace: 'Seaside',
      workflows: ['bookings', 'stays'],
      from: '2025-11-06T00:00:00.000Z',
      to: '2025-12-05T14:00:00.000Z',
    });
    expect(scopeOf(ws, { range: '24h', workflows: [], filters: [] }, DATA_END)).toEqual({
      preset: 'hotels',
      workspace: 'Seaside',
      workflows: ['bookings', 'stays'],
      from: '2025-12-04T14:00:00.000Z',
      to: '2025-12-05T14:00:00.000Z',
    });
  });

  it('prefers the picked workflows, a zoomed window and says the filters in words', () => {
    const s = scopeOf(
      ws,
      {
        range: '7d',
        from: '2026-12-01T00:00:00Z',
        to: '2026-12-03T00:00:00Z',
        workflows: ['stays'],
        entity: 'Room 12',
        filters: [
          { field: 'channel', op: 'in', values: ['Web', 'Phone'] },
          { field: 'price', op: 'range', min: 100 },
        ],
      },
      DATA_END,
    );
    expect(s.workflows).toEqual(['stays']);
    expect(s.range).toBeUndefined();
    expect(s.from).toBe('2026-12-01T00:00:00Z');
    expect(s.to).toBe('2026-12-03T00:00:00Z');
    expect(s.entity).toBe('Room 12');
    expect(s.filters).toBe('channel = Web or Phone; price 100–…');
  });

  it('leaves the range out for all data', () => {
    expect(scopeOf(ws, { range: 'all', workflows: [], filters: [] }, DATA_END)).toEqual({
      preset: 'hotels',
      workspace: 'Seaside',
      workflows: ['bookings', 'stays'],
    });
    expect(filtersInWords([])).toBe('');
  });

  it('sets market domain for real-estate workspaces and forwards incidentId for monitoring', () => {
    const re = scopeOf(
      { title: 'Athens', preset: 'real-estate', workflowIds: ['listings'] },
      { range: '30d', workflows: [], filters: [] },
    );
    expect(re.domain).toBe('market');

    const mon = scopeOf(
      { title: 'Prod', preset: 'monitoring', workflowIds: ['api'] },
      { range: '24h', workflows: [], incidentId: 'inc-42', filters: [] },
    );
    expect(mon.incidentId).toBe('inc-42');
    expect(mon.domain).toBeUndefined();
  });
});

describe('dashboardScope', () => {
  it('returns null when no dashboard filters are active', () => {
    expect(dashboardScope({}, DATA_END)).toBeNull();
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
