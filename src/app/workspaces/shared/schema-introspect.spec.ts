// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { resolveWorkspaces } from './workspace-resolver';
import {
  filterExistingMetrics,
  resolveSemanticField,
  resolveSemanticFieldList,
} from './schema-introspect';

describe('schema-introspect', () => {
  it('works identically on a single flat custom-named site workbook', () => {
    const ws = resolveWorkspaces([
      {
        id: 'my-academy-flat',
        description: null,
        latestRevision: 1,
        updatedAt: '2026-12-01T00:00:00Z',
        dataset: {
          group: 'My Academy',
          shape: 'measurements',
          mode: 'snapshot',
          subject: { field: 'pupil_id', label: 'Pupil' },
          fields: {
            pupil_id: 'id',
            full_name: 'personal',
            campus: { role: 'dimension', label: 'Campus' },
            homeroom: { role: 'dimension', label: 'Homeroom' },
            course: { role: 'dimension', label: 'Course' },
            term: { role: 'dimension', label: 'Term' },
            final_score: { role: 'measure', label: 'Final Score' },
          },
          dashboard: {
            preset: 'schools',
            role: 'assessments',
            slots: {
              hierarchy: ['campus', 'homeroom'],
              primaryMeasure: 'final_score',
              assessmentDimensions: ['course', 'term'],
            },
          },
        },
      } as never,
    ])[0]!;

    const primary = resolveSemanticField(ws, {
      slotKey: 'primaryMeasure',
      roleFilter: 'measure',
      fallbackToAny: true,
    });
    expect(primary?.field).toBe('final_score');
    expect(primary?.label).toBe('Final Score');

    const hierarchy = resolveSemanticFieldList(ws, {
      slotKey: 'hierarchy',
      roleFilter: 'dimension',
      includeRemaining: false,
    });
    expect(hierarchy.map((h) => h.field)).toEqual(['campus', 'homeroom']);

    // Personal field is never exposed
    const dims = resolveSemanticFieldList(ws, { roleFilter: 'dimension' });
    expect(dims.some((d) => d.field === 'full_name')).toBe(false);
  });

  it('filters out metrics not present on the target workflow', () => {
    const ws = resolveWorkspaces([
      {
        id: 'boutique-bookings',
        description: null,
        latestRevision: 1,
        updatedAt: '2026-12-01T00:00:00Z',
        dataset: {
          group: 'Boutique Entity',
          shape: 'events',
          mode: 'snapshot',
          fields: {
            entity_code: 'dimension',
            gross_rev: 'measure',
            adr: 'measure',
          },
          dashboard: { preset: 'hotels', role: 'transactions' },
        },
      } as never,
    ])[0]!;

    const kept = filterExistingMetrics(ws.workflows[0], [
      { field: 'gross_rev', agg: 'sum', alias: 'rev' },
      { field: 'gop', agg: 'sum', alias: 'gop' },
      { field: 'adr', agg: 'avg', alias: 'adr' },
    ]);
    expect(kept.map((m) => m.field)).toEqual(['gross_rev', 'adr']);
  });
});
