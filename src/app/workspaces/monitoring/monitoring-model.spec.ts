// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import type { DayTotal, WorkflowOverview } from '../../data/overview';
import { resolveWorkspaces } from '../shared/workspace-resolver';
import {
  adaptiveMonitoringFacets,
  buildFleetCards,
  buildMonitoringKpis,
  buildMonitoringTimeline,
  buildMonitoringVerdict,
  DEFAULT_MONITORING_CONFIG,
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
        mode: 'append',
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
        mode: 'append',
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
});
