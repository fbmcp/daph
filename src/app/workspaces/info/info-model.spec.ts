// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import type { QueryResponseDto } from '../../api/generated/models';
import { resolveWorkspaces } from '../shared/workspace-resolver';
import { buildCohortGrid, buildInfoKpis, resolveInfoRoles } from './info-model';

describe('info-model', () => {
  const ws = resolveWorkspaces([
    {
      id: 'school-students',
      description: null,
      latestRevision: 1,
      updatedAt: '2026-12-01T00:00:00Z',
      dataset: {
        group: 'School 2025/26',
        shape: 'records',
        mode: 'snapshot',
        subject: { field: 'student_id', label: 'Student' },
        fields: {
          student_id: 'id',
          first_name: 'personal',
          last_name: 'personal',
          school: 'dimension',
          classroom: 'dimension',
        },
        dashboard: {
          preset: 'schools',
          role: 'directory',
          slots: { hierarchy: ['school', 'classroom'] },
        },
      },
    } as never,
    {
      id: 'school-grades',
      description: null,
      latestRevision: 1,
      updatedAt: '2026-12-01T00:00:00Z',
      dataset: {
        group: 'School 2025/26',
        shape: 'measurements',
        mode: 'snapshot',
        subject: { field: 'student_id', label: 'Student' },
        fields: { student_id: 'id', subject: 'dimension', grade: 'measure' },
        dashboard: {
          preset: 'schools',
          role: 'assessments',
          slots: { primaryMeasure: 'grade', passThreshold: 10 },
        },
      },
    } as never,
  ])[0]!;

  it('resolves info roles, PII count, and KPI cards', () => {
    const roles = resolveInfoRoles(ws);
    expect(roles.piiCount).toBe(2);
    expect(roles.subjectField).toBe('student_id');
    expect(roles.primaryMeasure?.field).toBe('grade');

    const kpis = buildInfoKpis({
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
        { keys: ['> 10 h', 'Math'], values: { avg_grade: 14.2 }, count: 20 },
        { keys: ['< 2 h', 'Math'], values: { avg_grade: 9.8 }, count: 35 },
      ],
      overall: { avg_grade: 11.4 },
    } as unknown as QueryResponseDto;

    const grid = buildCohortGrid(
      res,
      'avg_grade',
      'Study time',
      'Subject',
      ['< 2 h', '2-5 h', '5-10 h', '> 10 h'],
      ['Math'],
    );
    expect(grid?.rows).toEqual(['< 2 h', '> 10 h']);
    expect(grid?.values).toEqual([[9.8], [14.2]]);
  });
});
