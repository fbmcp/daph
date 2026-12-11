// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { detectionStub } from '../../testing/detection-stub';
import { ApplicationRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import type { WorkflowDto } from '../../api/generated/models';
import { AnalyticsRepository } from '../../data/analytics.repository';
import { RulesRepository } from '../../data/rules.repository';
import { DataClock } from '../../core/data-clock';
import { DrillContext, DrillState, INITIAL_DRILL_STATE } from '../shared/drill-context';
import { resolveWorkspaces } from '../shared/workspace-resolver';
import { INITIAL_MONITORING_UI, MonitoringBloc } from './monitoring.bloc';

const dto = {
  id: 'crashes',
  thresholds: null,
  dataset: {
    dashboard: { preset: 'monitoring', role: 'crashes' },
    fields: { area: 'dimension', module: 'dimension' },
  },
} as unknown as WorkflowDto;
const workspace = resolveWorkspaces([dto])[0]!;

function setup() {
  const url = signal<DrillState>(INITIAL_DRILL_STATE);
  const drill = {
    state: url,
    bounds: () => ({ range: '30d', seconds: 30 * 86_400, custom: false }),
    setState: vi.fn((state: DrillState) => url.set(state)),
    setFocus: vi.fn((focus?: string) => url.set({ ...url(), focus })),
    patch: vi.fn((part: Partial<DrillState>) => url.set({ ...url(), ...part })),
    setEntity: vi.fn(),
  };
  const analytics = {
    workflowOverviews: async () => [
      {
        workflow: 'crashes',
        last24h: 500,
        days: [],
        terminals24h: [{ terminal: 'T1', count: 500 }],
        terminalBaseline: [],
      },
    ],
    dayTotals: async () => [],
    query: async () => ({
      rows: [{ keys: ['Cash'], count: 4, values: { n: 4 } }],
      overall: {},
      totalRows: 4,
    }),
  };
  TestBed.configureTestingModule({
    providers: [
      MonitoringBloc,
      { provide: DrillContext, useValue: drill },
      { provide: DataClock, useValue: { at: () => 1_800_000_000 } },
      detectionStub,
      { provide: AnalyticsRepository, useValue: analytics },
      { provide: RulesRepository, useValue: { rules: async () => [] } },
    ],
  });
  const bloc = TestBed.inject(MonitoringBloc);
  bloc.add({ type: 'opened', workspace, config: {} });
  const settle = () => TestBed.inject(ApplicationRef).whenStable();
  return { bloc, drill, url, settle };
}

describe('MonitoringBloc', () => {
  it('derives the fleet, verdict and breakdowns from the reads', async () => {
    const { bloc, settle } = setup();
    await settle();
    expect(bloc.fleet().map((c) => [c.terminal, c.state])).toEqual([['T1', 'critical']]);
    expect(bloc.verdict().tone).toBe('danger');
    expect(bloc.subsystemRows()[0]).toMatchObject({ key: 'Cash', value: 4 });
    expect(bloc.failed()).toBe(false);
  });

  it('applies the component thresholds', async () => {
    const { bloc, settle } = setup();
    bloc.add({
      type: 'opened',
      workspace,
      config: { thresholds: { terminalMinExtra: 1000, eventsMinExtra: 1000 } },
    });
    await settle();
    expect(bloc.fleet()[0]?.state).toBe('healthy');
  });

  it('steps back and forward through its own picks only', () => {
    const { bloc, drill } = setup();
    bloc.add({ type: 'scaleSet', scale: 'log' });
    bloc.add({ type: 'fleetSearchTyped', query: 'T' });
    bloc.add({ type: 'fleetSearchTyped', query: 'T1' });
    bloc.add({ type: 'steppedBack' });
    expect(bloc.ui()).toEqual({ ...INITIAL_MONITORING_UI, scale: 'log' });
    bloc.add({ type: 'steppedBack' });
    expect(bloc.canBack()).toBe(false);
    bloc.add({ type: 'steppedForward' });
    expect(bloc.ui().scale).toBe('log');
    expect(drill.setState).not.toHaveBeenCalled();
    expect(drill.patch).not.toHaveBeenCalled();
  });

  it('resets its picks as a step, and the URL when it holds a scope', () => {
    const { bloc, drill, url } = setup();
    bloc.add({ type: 'scaleSet', scale: 'log' });
    url.set({ ...INITIAL_DRILL_STATE, entity: 'T1' });
    expect(bloc.canReset()).toBe(true);
    bloc.add({ type: 'resetPressed' });
    expect(drill.setState).toHaveBeenCalledWith(INITIAL_DRILL_STATE);
    expect(bloc.ui()).toEqual(INITIAL_MONITORING_UI);
    expect(bloc.canReset()).toBe(false);
    bloc.add({ type: 'steppedBack' });
    expect(bloc.ui().scale).toBe('log');
  });

  it('toggles the URL focus of a picked rule without recording a step', () => {
    const { bloc, url } = setup();
    bloc.add({ type: 'rulePicked', key: 'rule:crashes:a' });
    expect(url().focus).toBe('rule:crashes:a');
    expect(bloc.ruleName()).toBe('a');
    bloc.add({ type: 'rulePicked', key: 'rule:crashes:a' });
    expect(url().focus).toBeUndefined();
    expect(bloc.canBack()).toBe(false);
  });
});
