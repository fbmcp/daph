// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import type { Workflow } from '../data/models/workflows';
import { figureLook, lookOf, lookParams, noLook, readLook, starters } from './look';

const wf = (id: string, dataset: object) => ({ id, dataset }) as unknown as Workflow;

describe('look', () => {
  it('comes back from the URL as it was opened, an empty choice included', () => {
    const look = {
      workflows: ['a', 'b'],
      metric: '',
      agg: undefined,
      dim: '',
      dim2: undefined,
      filters: [{ field: 'area', op: 'neq' as const, value: 'North' }],
    };
    expect(readLook(lookParams(look))).toMatchObject({
      workflows: ['a', 'b'],
      metric: '',
      dim: '',
      filters: look.filters,
    });
    expect(readLook(noLook())).toBeNull();
    expect(readLook({ look: 'a' })).toMatchObject({ metric: undefined, dim: undefined });
  });

  it('is the query behind a chart, or one of its figures', () => {
    const query = {
      workflow: 'daily',
      groupBy: [{ field: 'property' }],
      metrics: [
        { agg: 'sum' as const, field: 'gop', alias: 'gop' },
        { agg: 'count' as const, alias: 'n' },
      ],
      filters: [{ field: 'property', op: 'eq' as const, value: 'CITY' }],
    };
    expect(lookOf(query)).toMatchObject({ metric: 'gop', agg: 'sum', dim: 'property' });
    expect(lookOf(query, 'n')).toMatchObject({ metric: '' });
    expect(lookOf(query, 'missing')).toBeNull();
    expect(figureLook(query, 'gop')).toMatchObject({ dim: undefined, filters: query.filters });
    expect(lookOf(null)).toBeNull();
  });

  it('begins with questions from every kind of data, none about people', () => {
    const list = starters([
      wf('grades', {
        shape: 'records',
        labels: { one: 'grade', many: 'grades' },
        fields: { subject: 'dimension', pupil: 'personal', mark: 'measure' },
      }),
      wf('faults', { shape: 'events', fields: { branch: 'dimension' } }),
    ]).map((s) => s.text);
    expect(list).toEqual([
      'Which subject has the highest mark?',
      'How many faults are there over time?',
      'Which branch has the most faults?',
    ]);
  });

  it('asks each export about another figure, and keeps abbreviations', () => {
    const fields = {
      adr: { role: 'measure', label: 'ADR' },
      revenue: { role: 'measure', label: 'Room RevPAR' },
    };
    const list = starters([
      wf('days', { shape: 'measurements', key: ['@time'], fields }),
      wf('months', { shape: 'measurements', key: ['@time'], fields }),
    ]).map((s) => s.text);
    expect(list).toEqual([
      'How does ADR change over time?',
      'How does room RevPAR change over time?',
    ]);
  });
});
