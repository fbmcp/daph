// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import {
  cloneDrillState,
  decodeDrillFilters,
  decodeDrillState,
  drillStateEquals,
  encodeDrillFilters,
  encodeDrillState,
  INITIAL_DRILL_STATE,
  resolveTimeBounds,
  toQueryFilters,
  toRowAttrsJson,
} from './drill-context';

describe('drill-context pure helpers', () => {
  it('round-trips multi-dimensional filters through URL encoding', () => {
    const filters = [
      { field: 'area', op: 'eq' as const, value: 'Cash handling' },
      { field: 'market_segment', op: 'in' as const, values: ['Online TA', 'Direct'] },
      { field: 'grade', op: 'range' as const, min: 0, max: 10, workflow: 'school-grades' },
    ];
    const encoded = encodeDrillFilters(filters);
    expect(encoded).toBeTruthy();
    const decoded = decodeDrillFilters(encoded);
    expect(decoded).toEqual(filters);
  });

  it('encodes and decodes full drill state', () => {
    const state = {
      range: '7d' as const,
      workflows: ['always-on-errors', 'always-on-xfs-dispense-errors'],
      entity: '0891',
      filters: [{ field: 'fault_class', op: 'eq' as const, value: 'Hardware fault' }],
      focus: 'withdrawal',
      compare: true,
      row: 'row-42',
      q: 'jam',
    };
    const params = encodeDrillState(state);
    const back = decodeDrillState(params);
    expect(back).toEqual({ ...state, from: undefined, to: undefined });
  });

  it('converts drill state to QueryFilterDto[] and Row Attrs JSON', () => {
    const filters = [
      { field: 'area', op: 'eq' as const, value: 'Cash handling' },
      { field: 'grade', op: 'range' as const, max: 10 },
    ];
    const qf = toQueryFilters(filters, '0891', '@source');
    expect(qf).toEqual([
      { field: '@source', op: 'eq', value: '0891' },
      { field: 'area', op: 'eq', value: 'Cash handling' },
      { field: 'grade', op: 'range', min: null, max: 10 },
    ]);
    expect(toRowAttrsJson(filters)).toBe(JSON.stringify({ area: 'Cash handling' }));
  });

  it('resolves time bounds from preset or custom zoom', () => {
    const nowMs = Date.UTC(2026, 4, 15, 12, 0, 0);
    const preset = resolveTimeBounds(
      { workflows: [], filters: [], compare: false },
      '7d',
      nowMs,
    );
    expect(preset.custom).toBe(false);
    expect(preset.seconds).toBe(7 * 86_400);
    expect(preset.toIso).toBe('2026-05-15T12:00:00.000Z');

    const all = resolveTimeBounds(
      { range: 'all', workflows: [], filters: [], compare: false },
      '30d',
      nowMs,
    );
    expect(all.fromIso).toBeUndefined();
    expect(all.range).toBe('all');
  });

  it('compares and clones drill states structurally', () => {
    const a = {
      ...INITIAL_DRILL_STATE,
      range: '7d' as const,
      workflows: ['wf-a'],
      filters: [{ field: 'area', op: 'in' as const, values: ['x', 'y'] }],
    };
    const b = cloneDrillState(a);
    expect(drillStateEquals(a, b)).toBe(true);
    expect(drillStateEquals(a, INITIAL_DRILL_STATE)).toBe(false);

    b.filters[0]!.values!.push('z');
    expect(drillStateEquals(a, b)).toBe(false);
    expect(a.filters[0]!.values).toEqual(['x', 'y']);
  });
});
