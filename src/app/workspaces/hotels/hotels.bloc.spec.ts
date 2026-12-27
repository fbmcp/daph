// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ApplicationRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import type { WorkflowDto } from '../../api/generated/models';
import { AnalyticsRepository } from '../../data/analytics.repository';
import type { AnalyticsQuery, AnalyticsResult } from '../../data/query';
import { ReportDocumentsRepository } from '../../data/report-documents.repository';
import { DrillContext, DrillState, INITIAL_DRILL_STATE } from '../shared/drill-context';
import { resolveWorkspaces } from '../shared/workspace-resolver';
import { HotelsBloc } from './hotels.bloc';

const dto = {
  id: 'stays',
  dataset: {
    dashboard: { preset: 'hotels', role: 'transactions', currency: 'USD' },
    fields: { entity_name: 'dimension', channel: 'dimension', total_amount: 'measure' },
  },
} as unknown as WorkflowDto;
const workspace = resolveWorkspaces([dto])[0]!;

const answer: AnalyticsResult = {
  rows: [{ keys: ['North'], count: 3, values: { rev: 1500, total_revenue: 1500 } }],
  overall: { total_revenue: 1500 },
  totalRows: 3,
  totalGroups: 0,
};

function setup(query = vi.fn(async (_q: AnalyticsQuery) => answer)) {
  const url = signal<DrillState>(INITIAL_DRILL_STATE);
  const drill = {
    state: url,
    bounds: () => ({ range: 'all', seconds: 0, custom: false }),
    setEntity: vi.fn(),
    toggleDim: vi.fn(),
  };
  TestBed.configureTestingModule({
    providers: [
      HotelsBloc,
      { provide: AnalyticsRepository, useValue: { query } },
      { provide: DrillContext, useValue: drill },
    ],
  });
  const bloc = TestBed.inject(HotelsBloc);
  bloc.add({ type: 'opened', workspace, config: {} });
  const settle = () => TestBed.inject(ApplicationRef).whenStable();
  return { bloc, drill, url, query, settle };
}

describe('HotelsBloc', () => {
  it('loads the figures of the workspace into its selectors', async () => {
    const { bloc, settle } = setup();
    await settle();
    expect(bloc.kpis()[0]?.value).toBe('$1.5k');
    expect(bloc.entities()).toEqual(['North']);
    expect(bloc.failed()).toBe(false);
  });

  it('reads nothing again when the URL changes what no read depends on', async () => {
    const { url, query, settle } = setup();
    await settle();
    const reads = query.mock.calls.length;
    url.set({ ...INITIAL_DRILL_STATE, q: 'smith', row: '7' });
    await settle();
    expect(query.mock.calls.length).toBe(reads);
    url.set({ ...INITIAL_DRILL_STATE, entity: 'North' });
    await settle();
    expect(query.mock.calls.length).toBeGreaterThan(reads);
  });

  it('turns scope events into navigation', async () => {
    const { bloc, drill, url, settle } = setup();
    await settle();
    bloc.add({ type: 'entityToggled', entity: 'North' });
    expect(drill.setEntity).toHaveBeenLastCalledWith('North');
    url.set({ ...INITIAL_DRILL_STATE, entity: 'North' });
    bloc.add({ type: 'entityToggled', entity: 'North' });
    expect(drill.setEntity).toHaveBeenLastCalledWith(undefined);
    bloc.add({ type: 'mixSegmentPicked', value: 'Web' });
    expect(drill.toggleDim).toHaveBeenLastCalledWith(bloc.mixDim()?.field, 'Web');
  });

  it('keeps its picks when the workspace is read again', () => {
    const { bloc } = setup();
    bloc.add({ type: 'ledgerPicked', workflow: 'stays' });
    bloc.add({ type: 'opened', workspace: { ...workspace }, config: {} });
    expect(bloc.state().ledgerWorkflow).toBe('stays');
  });

  it('reports a failed read', async () => {
    const { bloc, settle } = setup(vi.fn(async () => Promise.reject(new Error('down'))));
    await settle();
    expect(bloc.failed()).toBe(true);
    expect(bloc.entities()).toEqual([]);
  });

  it('folds raw ledger by default and auto-opens on search or row selection', async () => {
    const { bloc, url, settle } = setup();
    await settle();
    expect(bloc.recordsOpen()).toBe(false);
    bloc.add({ type: 'recordsToggled' });
    expect(bloc.recordsOpen()).toBe(true);
    bloc.add({ type: 'recordsToggled' });
    expect(bloc.recordsOpen()).toBe(false);
    url.set({ ...INITIAL_DRILL_STATE, q: 'smith' });
    expect(bloc.recordsOpen()).toBe(true);
    expect(bloc.recordsHeld()).toBe(true);
  });

  it('creates a scoped executive report from a template and navigates to it', async () => {
    const create = vi.fn(async () => ({ id: 'rep-42' }));
    const navigate = vi.fn(async () => true);
    const url = signal<DrillState>({ ...INITIAL_DRILL_STATE, entity: 'North' });
    TestBed.configureTestingModule({
      providers: [
        HotelsBloc,
        { provide: AnalyticsRepository, useValue: { query: async () => answer } },
        {
          provide: DrillContext,
          useValue: {
            state: url,
            bounds: () => ({
              range: '30d',
              seconds: 30 * 86400,
              custom: false,
              fromIso: '2026-06-01T00:00:00.000Z',
              toIso: '2026-06-30T23:59:59.000Z',
            }),
            setEntity: vi.fn(),
            toggleDim: vi.fn(),
          },
        },
        { provide: ReportDocumentsRepository, useValue: { list: async () => [], create } },
        { provide: Router, useValue: { navigate } },
      ],
    });
    const bloc = TestBed.inject(HotelsBloc);
    bloc.add({ type: 'opened', workspace, config: {} });
    await TestBed.inject(ApplicationRef).whenStable();

    bloc.add({ type: 'reportTemplatePicked', template: bloc.hotelTemplates[0]! });
    await TestBed.inject(ApplicationRef).whenStable();

    expect(create).toHaveBeenCalledTimes(1);
    const arg = (
      create.mock.calls[0] as unknown as [{ title: string; preset: string; from: string }]
    )[0];
    expect(arg.preset).toBe('hotels');
    expect(arg.title).toContain('North');
    expect(arg.from).toBe('2026-06-01T00:00:00.000Z');
    expect(navigate).toHaveBeenCalledWith(['/reports', 'rep-42']);
  });
});
