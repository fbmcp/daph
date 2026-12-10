// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import type { QueryResponseDto } from '../../api/generated/models';
import { resolveWorkspaces } from '../shared/workspace-resolver';
import { buildCohortGrid, buildSchoolsKpis, resolveSchoolsRoles } from './schools-model';

describe('schools-model', () => {
  const ws = resolveWorkspaces([
    {
      id: 'subject-directory',
      description: null,
      latestRevision: 1,
      updatedAt: '2026-12-01T00:00:00Z',
      dataset: {
        group: 'Subjects',
        shape: 'records',
        mode: 'snapshot',
        subject: { field: 'subject_id', label: 'Subject' },
        fields: {
          subject_id: 'id',
          first_name: 'personal',
          last_name: 'personal',
          site: 'dimension',
          group: 'dimension',
        },
        dashboard: {
          preset: 'schools',
          title: 'Subjects',
          role: 'directory',
          slots: { hierarchy: ['site', 'group'] },
        },
      },
    } as never,
    {
      id: 'subject-scores',
      description: null,
      latestRevision: 1,
      updatedAt: '2026-12-01T00:00:00Z',
      dataset: {
        group: 'Subjects',
        shape: 'measurements',
        mode: 'snapshot',
        subject: { field: 'subject_id', label: 'Subject' },
        fields: { subject_id: 'id', subject: 'dimension', score: 'measure' },
        dashboard: {
          preset: 'schools',
          title: 'Subjects',
          role: 'assessments',
          slots: { primaryMeasure: 'score', passThreshold: 10 },
        },
      },
    } as never,
  ])[0]!;

  it('resolves schools roles, PII count, and KPI cards', () => {
    const roles = resolveSchoolsRoles(ws);
    expect(roles.piiCount).toBe(2);
    expect(roles.subjectField).toBe('subject_id');
    expect(roles.primaryMeasure?.field).toBe('score');

    const kpis = buildSchoolsKpis({
      roles,
      entityCount: 682,
      avgPrimary: 11.4,
      avgRisk: 4.8,
      avgSurvey: null,
      incidentCount: null,
    });
    expect(kpis[0]!.value).toBe('682');
    expect(kpis[0]!.sub).toContain('2 PII fields');
    expect(kpis[1]!.tone).toBe('ok');
  });

  it('builds a 2D cohort GridData respecting custom dimension order', () => {
    const res = {
      rows: [
        { keys: ['> 10 h', 'Math'], values: { avg_score: 14.2 }, count: 20 },
        { keys: ['< 2 h', 'Math'], values: { avg_score: 9.8 }, count: 35 },
      ],
      overall: { avg_score: 11.4 },
    } as unknown as QueryResponseDto;

    const grid = buildCohortGrid(
      res,
      'avg_score',
      'Study time',
      'Subject',
      ['< 2 h', '2-5 h', '5-10 h', '> 10 h'],
      ['Math'],
    );
    expect(grid?.rows).toEqual(['< 2 h', '> 10 h']);
    expect(grid?.values).toEqual([[9.8], [14.2]]);
  });
});
