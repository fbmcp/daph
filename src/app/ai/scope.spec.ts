// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { filtersInWords, scopeOf } from './scope';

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

  it('prefers the picked workflows, a zoomed window and says the filters in words', () => {
    const s = scopeOf(ws, {
      range: '7d',
      from: '2026-12-01T00:00:00Z',
      to: '2026-12-03T00:00:00Z',
      workflows: ['stays'],
      entity: 'Room 12',
      filters: [
        { field: 'channel', op: 'in', values: ['Web', 'Phone'] },
        { field: 'price', op: 'range', min: 100 },
      ],
    });
    expect(s.workflows).toEqual(['stays']);
    expect(s.range).toBeUndefined();
    expect(s.from).toBe('2026-12-01T00:00:00Z');
    expect(s.entity).toBe('Room 12');
    expect(s.filters).toBe('channel = Web or Phone; price 100–…');
  });

  it('leaves the range out for all data', () => {
    expect(scopeOf(ws, { range: 'all', workflows: [], filters: [] }).range).toBeUndefined();
    expect(filtersInWords([])).toBe('');
  });
});
