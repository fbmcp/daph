// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { accessOf } from '../../testing/access';
import { detectionStub } from '../../testing/detection-stub';
import { ApplicationRef, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import type { WorkflowDto } from '../../api/generated/models';
import { AnalyticsRepository } from '../../data/analytics.repository';
import { ChangesRepository } from '../../data/changes.repository';
import { MlRepository } from '../../data/ml.repository';
import { RulesRepository } from '../../data/rules.repository';
import { RunsRepository } from '../../data/runs.repository';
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
  const storedChanges: {
    id: string;
    workspace: string;
    ts: string;
    kind: string;
    title: string;
    version?: string | null;
  }[] = [];
  const changesRepo = {
    list: vi.fn(async (q: { from?: string; to?: string }) =>
      storedChanges.filter((c) => {
        if (q.from && c.ts < q.from) return false;
        if (q.to && c.ts > q.to) return false;
        return true;
      }),
    ),
    create: vi.fn(
      async (body: {
        workspace: string;
        ts?: string | null;
        kind: string;
        title: string;
        version?: string | null;
      }) => {
        const created = {
          id: `chg-${storedChanges.length + 1}`,
          workspace: body.workspace,
          ts: body.ts ?? new Date().toISOString(),
          kind: body.kind,
          title: body.title,
          version: body.version ?? null,
        };
        storedChanges.push(created);
        return created;
      },
    ),
    remove: vi.fn(async (id: string) => {
      const idx = storedChanges.findIndex((c) => c.id === id);
      if (idx >= 0) storedChanges.splice(idx, 1);
    }),
  };
  const drill = {
    state: url,
    bounds: () => ({
      fromIso: '2026-11-13T00:00:00.000Z',
      toIso: '2026-12-13T00:00:00.000Z',
      range: '30d',
      seconds: 30 * 86_400,
      custom: false,
    }),
    setState: vi.fn((state: DrillState) => url.set(state)),
    patch: vi.fn((part: Partial<DrillState>) => url.set({ ...url(), ...part })),
    setEntity: vi.fn(),
    setWorkflows: vi.fn(),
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
    dayTotals: async () =>
      Array.from({ length: 12 }, (_, i) => ({
        workflow: 'crashes',
        terminal: null,
        day: `2026-12-${String(i + 1).padStart(2, '0')}`,
        matched: i === 11 ? 500 : 40,
      })),
    query: async () => ({
      rows: [{ keys: ['Cash'], count: 4, values: { n: 4 } }],
      overall: {},
      totalRows: 4,
      totalGroups: 0,
    }),
  };
  TestBed.configureTestingModule({
    providers: [
      MonitoringBloc,
      { provide: DrillContext, useValue: drill },
      { provide: DataClock, useValue: { at: () => 1_800_000_000 } },
      detectionStub,
      accessOf('viewer'),
      { provide: AnalyticsRepository, useValue: analytics },
      {
        provide: MlRepository,
        useValue: {
          status: async () => ({ configured: true, reachable: true, version: '0.1.0' }),
          explainAttribution: async () => ({
            status: 'ok',
            reason: null,
            baseline_total: 0,
            current_total: 500,
            total_delta: 500,
            relative_change: null,
            drivers: [
              {
                dimensions: { workflow: 'crashes', terminal: 'T1' },
                combination_size: 2,
                baseline_value: 0,
                current_value: 500,
                delta: 500,
                delta_share: 1,
                baseline_share: 0,
                current_share: 1,
                lift: null,
                share_lift: null,
                is_new: true,
                score: 2,
              },
            ],
          }),
          detectAnomalies: async () => ({
            status: 'ok',
            entities: [
              {
                entity_id: '_default',
                status: 'ok',
                reason: null,
                method_used: 'ewma',
                seasonal_period_used: null,
                total_points: 12,
                anomaly_count: 1,
                points: [
                  {
                    ts: '2026-12-12T00:00:00Z',
                    value: 500,
                    expected: 40,
                    lower: 20,
                    upper: 60,
                    seasonal: null,
                    trend: null,
                    score: 12,
                    is_anomaly: true,
                    direction: 'high',
                    top_features: [],
                  },
                ],
              },
            ],
          }),
          predictForecast: async () => ({
            status: 'ok',
            entities: [
              {
                entity_id: '_default',
                status: 'ok',
                reason: null,
                method_used: 'linear',
                seasonal_period_used: null,
                history_points: 12,
                backtest_mae: 5,
                backtest_mape: 0.1,
                forecast: [{ ts: '2026-12-13T00:00:00Z', p10: 30, p50: 45, p90: 60 }],
              },
            ],
          }),
          listModels: async () => [
            {
              model_id: 'monitoring.terminal-risk',
              version: 1,
              algorithm_used: 'gbdt',
              trained_at: '2026-12-12T00:00:00Z',
              schema_hash: 'abc',
              feature_names: ['events_24h'],
              metrics: {
                roc_auc: 0.92,
                pr_auc: 0.9,
                brier_score: 0.08,
                positive_rate_train: 0.3,
                positive_rate_val: 0.3,
                train_rows: 100,
                val_rows: 20,
              },
              feature_stats: [],
              metadata: { vertical: 'monitoring' },
            },
          ],
          scoreModel: async () => ({
            status: 'ok',
            model_id: 'monitoring.terminal-risk',
            version: 1,
            schema_warnings: [],
            scores: [
              {
                entity_id: 'T1',
                score: 0.91,
                risk_band: 'high',
                reasons: [{ feature: 'events_24h', value: 500, impact: 0.45 }],
              },
            ],
          }),
        },
      },
      { provide: RulesRepository, useValue: { rules: async () => [] } },
      { provide: ChangesRepository, useValue: changesRepo },
      {
        provide: RunsRepository,
        useValue: {
          history: async () => ({
            items: [
              {
                workflowId: 'crashes',
                status: 'succeeded',
                rowCount: 1200,
                firstEventAt: '2026-12-01T00:00:00Z',
                lastEventAt: '2026-12-12T23:59:59Z',
              },
            ],
            page: 1,
            pageSize: 50,
            total: 1,
          }),
        },
      },
    ],
  });
  const bloc = TestBed.inject(MonitoringBloc);
  bloc.add({ type: 'opened', workspace, config: {} });
  const settle = () => TestBed.inject(ApplicationRef).whenStable();
  return { bloc, drill, url, settle, changesRepo };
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

  it('loads ML statistical drivers and drills into workflow + terminal when picked', async () => {
    const { bloc, drill, settle } = setup();
    await settle();
    expect(bloc.mlDrivers().length).toBe(1);
    expect(bloc.mlDriverTitle()).toBe('Statistical drivers (2026-12-12 vs. usual day)');
    expect(bloc.mlDriverSubtitle()).toContain('+500 vs. usual day');
    expect(bloc.mlAnomalies().length).toBe(1);
    expect(bloc.mlForecast().length).toBe(1);
    expect(bloc.mlRiskScores()[0]).toMatchObject({ entity_id: 'T1', risk_band: 'high' });
    expect(bloc.latestBatch()?.label).toBe('Latest batch (2026-12-01 – 2026-12-12)');
    expect(bloc.rangeTones().batch).toBe('danger');

    bloc.add({ type: 'mlDriverPicked', driver: bloc.mlDrivers()[0]! });
    expect(drill.patch).toHaveBeenCalledWith({
      workflows: ['crashes'],
      entity: 'T1',
      filters: [],
      row: undefined,
    });

    bloc.add({ type: 'mlAnomalyPicked', ts: '2026-12-12T00:00:00Z' });
    expect(drill.patch).toHaveBeenCalledWith({
      from: '2026-12-12T00:00:00.000Z',
      to: '2026-12-13T00:00:00.000Z',
      row: undefined,
    });
  });

  it('keeps rangeTones stable when switching between 7d and 30d ranges', async () => {
    const { bloc, url, settle } = setup();
    await settle();
    const tones30d = bloc.rangeTones();
    expect(tones30d['30d']).toBe('danger');
    expect(tones30d['90d']).toBe('danger');

    // Switch to 7d and back to 30d: range dots must remain stable
    url.set({ ...url(), range: '7d' });
    await settle();
    expect(bloc.rangeTones()['30d']).toBe('danger');
    expect(bloc.rangeTones()['90d']).toBe('danger');

    url.set({ ...url(), range: '30d' });
    await settle();
    expect(bloc.rangeTones()['30d']).toBe('danger');
    expect(bloc.rangeTones()['90d']).toBe('danger');
  });

  it('anchors new markers inside the active timeline window, toggles visibility, and removes them', async () => {
    const { bloc, settle, changesRepo } = setup();
    await settle();

    // Default timestamp must sit inside [fromIso, toIso] and the timeline's last day (2026-12-12)
    expect(bloc.defaultMarkerTs()).toBe('2026-12-12T23:59:00.000Z');
    expect(bloc.defaultMarkerInput()).toBe('2026-12-12T23:59');

    bloc.add({ type: 'changeMarked', kind: 'deploy', title: 'v2.14.0 rollout', version: '2.14.0' });
    await settle();
    await settle();

    expect(changesRepo.create).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'deploy',
        title: 'v2.14.0 rollout',
        version: '2.14.0',
        ts: '2026-12-12T23:59:00.000Z',
      }),
    );
    expect(bloc.allChangeMarkers()).toHaveLength(1);
    expect(bloc.changeMarkers()).toHaveLength(1);
    expect(bloc.showMarkers()).toBe(true);

    // Toggling hides markers on the chart while keeping allChangeMarkers count available
    bloc.add({ type: 'markersToggled' });
    expect(bloc.showMarkers()).toBe(false);
    expect(bloc.changeMarkers()).toHaveLength(0);
    expect(bloc.allChangeMarkers()).toHaveLength(1);

    bloc.add({ type: 'markersToggled' });
    expect(bloc.showMarkers()).toBe(true);
    expect(bloc.changeMarkers()).toHaveLength(1);

    // Removing deletes the marker and refreshes
    bloc.add({ type: 'changeRemoved', id: bloc.allChangeMarkers()[0]!.id });
    await settle();
    await settle();
    expect(changesRepo.remove).toHaveBeenCalledWith('chg-1');
    expect(bloc.allChangeMarkers()).toHaveLength(0);
    expect(bloc.changeMarkers()).toHaveLength(0);
  });
});
