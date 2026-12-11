// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import type { WorkflowDto } from '../../api/generated/models';
import { RequestCache } from '../../data/request-cache';
import { RulesRepository } from '../../data/rules.repository';
import { DrillContext } from './drill-context';
import { WorkspaceFlowsBloc } from './workspace-flows.bloc';
import { resolveWorkspaces } from './workspace-resolver';

const dto = {
  id: 'incidents',
  thresholds: null,
  dataset: { dashboard: { preset: 'schools', role: 'incidents' }, fields: {} },
} as unknown as WorkflowDto;
const workspace = resolveWorkspaces([dto])[0]!;

function setup(bounds: { range: string; fromIso?: string; toIso?: string }) {
  const total = (extra: object) => ({
    workflow: 'incidents',
    rule: 'relapse',
    count: 3,
    durations: { count: 3 },
    ...extra,
  });
  const rules = {
    rules: async () => [{ workflow: 'incidents', name: 'relapse', kind: 'duration' }],
    ruleTotals: vi.fn(async (p: { By: string }) =>
      p.By === 'day'
        ? [total({ day: '2026-01-05' }), total({ day: '2026-01-09' })]
        : [total({ outcome: 'completed' })],
    ),
    ruleDurations: vi.fn(async () => ({
      start: '2026-01-05T00:00:00Z',
      buckets: 1,
      bucketSeconds: 86_400,
      points: [{ count: 3, min: 1, avg: 2, max: 3, p50: 2, p95: 3, p99: 3 }],
    })),
  };
  TestBed.configureTestingModule({
    providers: [
      WorkspaceFlowsBloc,
      { provide: DrillContext, useValue: { bounds: () => bounds } },
      { provide: RequestCache, useValue: { version: () => 0 } },
      { provide: RulesRepository, useValue: rules },
    ],
  });
  const bloc = TestBed.inject(WorkspaceFlowsBloc);
  bloc.add({ type: 'opened', workspace });
  const settle = () => TestBed.inject(ApplicationRef).whenStable();
  return { bloc, rules, settle };
}

describe('WorkspaceFlowsBloc', () => {
  it('asks for durations over the days that have flows when the range is "All"', async () => {
    const { bloc, rules, settle } = setup({ range: 'all' });
    await settle();
    expect(bloc.plotted()?.rule).toBe('relapse');
    expect(rules.ruleDurations).toHaveBeenCalledWith(
      expect.objectContaining({ From: '2026-01-05T00:00:00.000Z', To: '2026-01-10T00:00:00.000Z' }),
    );
    expect(bloc.durationChart()).not.toBeNull();
  });

  it('keeps the dashboard range when it has one', async () => {
    const { rules, settle } = setup({
      range: '30d',
      fromIso: '2026-01-01T00:00:00Z',
      toIso: '2026-01-31T00:00:00Z',
    });
    await settle();
    expect(rules.ruleDurations).toHaveBeenCalledWith(
      expect.objectContaining({ From: '2026-01-01T00:00:00Z', To: '2026-01-31T00:00:00Z' }),
    );
    expect(rules.ruleTotals).not.toHaveBeenCalledWith(expect.objectContaining({ By: 'day' }));
  });
});
