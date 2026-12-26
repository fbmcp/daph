// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import type { DayTotal, WorkflowOverview } from '../../data/overview';
import type { Run } from '../../data/models/runs';
import { resolveWorkspaces } from '../shared/workspace-resolver';
import {
  adaptiveMonitoringFacets,
  buildFleetCards,
  buildMonitoringAttributionRequest,
  buildMonitoringKpis,
  buildMonitoringRangeTones,
  buildMonitoringTimeline,
  buildMonitoringVerdict,
  DEFAULT_MONITORING_CONFIG,
  resolveLatestAdvancingBatch,
} from './monitoring-model';

describe('monitoring-model', () => {
  const ws = resolveWorkspaces([
    {
      id: 'monitoring-crashes',
      description: null,
      latestRevision: 1,
      updatedAt: '2026-12-01T00:00:00Z',
      dataset: {
        group: 'Monitoring',
        shape: 'events',
        source: { label: 'Terminal' },
        fields: {
          area: { role: 'dimension', label: 'Subsystem' },
          stacktrace: { role: 'dimension', label: 'Stacktrace' },
          owner: { role: 'dimension', label: 'Owner' },
        },
        dashboard: {
          preset: 'monitoring',
          title: 'Monitoring',
          role: 'crashes',
          severity: 'critical',
          slots: { facets: ['stacktrace', 'owner', 'area'] },
        },
      },
    } as never,
    {
      id: 'monitoring-errors',
      description: null,
      latestRevision: 1,
      updatedAt: '2026-12-01T00:00:00Z',
      dataset: {
        group: 'Monitoring',
        shape: 'events',
        source: { label: 'Terminal' },
        fields: {
          area: { role: 'dimension', label: 'Subsystem' },
          fault_class: { role: 'dimension', label: 'Symptom' },
          module: { role: 'dimension', label: 'Module' },
        },
        dashboard: {
          preset: 'monitoring',
          title: 'Monitoring',
          role: 'errors',
          severity: 'high',
          slots: { facets: ['fault_class', 'module', 'area'] },
        },
      },
    } as never,
  ])[0]!;

  const overview: WorkflowOverview[] = [
    {
      workflow: 'monitoring-crashes',
      last24h: 12,
      days: [{ day: '2025-05-09', matched: 2 }],
      terminals24h: [{ terminal: '0891', count: 10 }],
      terminalBaseline: [{ terminal: '0891', count: 1 }],
    } as unknown as WorkflowOverview,
    {
      workflow: 'monitoring-errors',
      last24h: 1200,
      days: [{ day: '2025-05-09', matched: 200 }],
      terminals24h: [
        { terminal: '0891', count: 1000 },
        { terminal: '0890', count: 200 },
      ],
      terminalBaseline: [
        { terminal: '0891', count: 100 },
        { terminal: '0890', count: 190 },
      ],
    } as unknown as WorkflowOverview,
  ];

  it("reads a source's baseline as a total over the baseline days", () => {
    const days = Array.from({ length: 14 }, (_, i) => ({ day: `2025-05-${i + 1}`, matched: 100 }));
    const cards = buildFleetCards(
      [
        {
          workflow: 'monitoring-errors',
          last24h: 100,
          days,
          terminals24h: [{ terminal: 'T1', count: 100 }],
          terminalBaseline: [{ terminal: 'T1', count: 1400 }],
        },
      ],
      [],
      [],
    );
    expect(cards[0]).toMatchObject({ usualDay: 100, ratio: 1, state: 'healthy' });
  });

  it('builds role-grouped KPI cards and critical fleet cards', () => {
    const kpis = buildMonitoringKpis(ws, overview, []);
    expect(kpis.length).toBe(2);
    expect(kpis[0]!.label).toBe('Crashes');
    expect(kpis[1]!.tone).toBe('danger');

    const cards = buildFleetCards(overview, [], []);
    expect(cards[0]!.terminal).toBe('0891');
    expect(cards[0]!.state).toBe('critical');
    expect(cards[1]!.terminal).toBe('0890');
    expect(cards[1]!.state).toBe('healthy');

    const verdict = buildMonitoringVerdict(ws, cards);
    expect(verdict.tone).toBe('danger');
    expect(verdict.headline).toContain('0891');
  });

  it('adapts technical facets to the active workflow', () => {
    const uehFacets = adaptiveMonitoringFacets(ws, ['monitoring-crashes']);
    expect(uehFacets.map((f) => f.field)).toEqual(['stacktrace', 'owner']);
  });

  it('builds multi-signal timeline ChartData', () => {
    const totals: DayTotal[] = [
      { workflow: 'monitoring-errors', day: '2025-05-09', matched: 100 } as unknown as DayTotal,
      { workflow: 'monitoring-errors', day: '2025-05-10', matched: 500 } as unknown as DayTotal,
    ];
    const chart = buildMonitoringTimeline(totals, ['monitoring-errors']);
    expect(chart?.x.length).toBe(2);
    expect(Array.from(chart?.series[0]?.counts ?? [])).toEqual([100, 500]);
  });

  it('computes KPI totals from dailyTotals for multi-day or custom windows even when last24h is 0', () => {
    const zeroLast24hOverview: WorkflowOverview[] = [
      {
        workflow: 'monitoring-crashes',
        last24h: 0,
        days: [{ day: '2025-05-12', matched: 2 }],
        terminals24h: [],
        terminalBaseline: [],
      } as unknown as WorkflowOverview,
      overview[1]!,
    ];
    const dailyTotals: DayTotal[] = [
      {
        workflow: 'monitoring-crashes',
        day: '2025-05-12',
        matched: 2,
      } as unknown as DayTotal,
      {
        workflow: 'monitoring-errors',
        day: '2025-05-12',
        matched: 2045,
      } as unknown as DayTotal,
    ];
    const kpis = buildMonitoringKpis(ws, zeroLast24hOverview, [], dailyTotals, {
      label: '30d',
      days: 30,
      useLive24h: false,
    });
    const crashes = kpis.find((k) => k.id === 'role:crashes')!;
    expect(crashes.value).toBe('2');
    expect(crashes.tone).toBe('warn');
    expect(crashes.sub).toContain('30d');
  });

  it('lets a workflow override the fleet thresholds, and the component override the workflow', () => {
    const state = (
      ...args: Parameters<typeof buildFleetCards> extends [unknown, unknown, unknown, ...infer R]
        ? R
        : never
    ) => buildFleetCards(overview, [], [], ...args)[0]!.state;
    const lenient = () => ({ terminalMinExtra: 100_000, eventsMinExtra: 100_000 });
    expect(state()).toBe('critical');
    expect(state(undefined, lenient)).toBe('healthy');
    expect(
      state({ ...DEFAULT_MONITORING_CONFIG, thresholds: { terminalMinExtra: 200 } }, lenient),
    ).toBe('critical');
  });

  it('normalizes terminalBaseline totals by baselineDays in ML attribution requests', () => {
    const ov: WorkflowOverview = {
      workflow: 'errors',
      last24h: 300,
      days: Array.from({ length: 14 }, (_, i) => ({
        day: `2025-11-${String(i + 1).padStart(2, '0')}`,
        matched: 100,
      })),
      terminals24h: [{ terminal: 'T1', count: 300 }],
      terminalBaseline: [{ terminal: 'T1', count: 1400 }],
    };
    const req = buildMonitoringAttributionRequest([ov], ['errors']);
    expect(req?.baseline).toEqual([
      { dimensions: { workflow: 'errors', terminal: 'T1' }, value: 100 },
    ]);
    expect(req?.current).toEqual([
      { dimensions: { workflow: 'errors', terminal: 'T1' }, value: 300 },
    ]);
  });

  it('resolves latest advancing batch and ignores older historical backfills', () => {
    const mk = (workflowId: string, firstEventAt: string, lastEventAt: string, rowCount = 100) =>
      ({
        workflowId,
        status: 'succeeded',
        rowCount,
        firstEventAt,
        lastEventAt,
      }) as unknown as Run;

    const batch = resolveLatestAdvancingBatch(
      [
        // Newer-created backfill of September (older data) should be ignored
        mk('monitoring-crashes', '2025-09-01T00:00:00Z', '2025-09-30T23:00:00Z', 500),
        // Advancing November monthly batch
        mk('monitoring-crashes', '2025-11-01T00:00:00Z', '2025-11-30T23:00:00Z', 1200),
        // Empty run ignored
        mk('monitoring-crashes', '2025-12-05T00:00:00Z', '2025-12-05T01:00:00Z', 0),
      ],
      ['monitoring-crashes'],
    );
    expect(batch?.label).toBe('Latest batch (2025-11-01 – 2025-11-30)');
  });

  it('surfaces window anomalies and cold-start baseline in verdict and range tones', () => {
    const healthyCards = [
      {
        terminal: 'T1',
        state: 'healthy' as const,
        events24h: 100,
        usualDay: 100,
        ratio: 1,
        worstWorkflow: null,
        spark: [100],
      },
    ];
    // Cold start (<3 baseline days) -> Baseline building
    const cold = buildMonitoringVerdict(ws, healthyCards, [], 1);
    expect(cold.headline).toContain('Baseline building');

    // Calm latest day + seasonal anomaly 10 days ago -> amber verdict + range dots
    const anomaly = {
      ts: '2025-11-20T00:00:00Z',
      value: 800,
      expected: 100,
      lower: 50,
      upper: 150,
      seasonal: 0,
      trend: 100,
      score: 7.5,
      is_anomaly: true,
      direction: 'high' as const,
      top_features: [],
    };
    const verdict = buildMonitoringVerdict(ws, healthyCards, [anomaly], 14);
    expect(verdict.tone).toBe('warn');
    expect(verdict.headline).toContain('1 seasonal anomaly');

    const clockSec = Math.floor(Date.parse('2025-11-30T23:00:00Z') / 1000);
    const batch = {
      from: '2025-11-01T00:00:00.000Z',
      to: '2025-11-30T23:00:01.000Z',
      label: 'Latest batch',
    };
    const tones = buildMonitoringRangeTones(healthyCards, [anomaly], batch, clockSec);
    expect(tones['24h']).toBe('ok');
    expect(tones['7d']).toBe('ok');
    expect(tones['30d']).toBe('danger');
    expect(tones.batch).toBe('danger');
  });
});
