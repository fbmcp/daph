// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { detectionStub } from '../../testing/detection-stub';
import { AssistService } from '../../ai/assist';
import { Component, input, output, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import type { WorkflowDto } from '../../api/generated/models';
import { DataClock } from '../../core/data-clock';
import { WorkflowGroupStore } from '../../core/workflow-group-store';
import { AnalyticsRepository } from '../../data/analytics.repository';
import { MlRepository } from '../../data/ml.repository';
import { RecordsRepository } from '../../data/records.repository';
import { RulesRepository } from '../../data/rules.repository';
import { RunsRepository } from '../../data/runs.repository';
import { DrillContext, DrillState, INITIAL_DRILL_STATE } from '../shared/drill-context';
import { Me } from '../../core/me';
import type { AnalyticsQuery } from '../../data/query';
import { resolveWorkspaces } from '../shared/workspace-resolver';

/** Stands in for the time chart: jsdom has no canvas for it to draw on. */
@Component({ selector: 'app-time-chart', template: '' })
class NoTimeChart {
  readonly data = input.required<unknown>();
  readonly scale = input<string>();
  readonly bucketClick = output<unknown>();
  readonly rangeSelect = output<unknown>();
}

const dto = {
  id: 'crashes',
  thresholds: null,
  dataset: {
    dashboard: { preset: 'monitoring', role: 'crashes' },
    fields: { area: 'dimension', module: 'dimension' },
  },
} as unknown as WorkflowDto;

describe('MonitoringDashboard', () => {
  it('draws the BLoC state and sends picks back as events', async () => {
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener() {},
      removeEventListener() {},
    }));
    Element.prototype.scrollTo = () => {};
    const { MonitoringDashboard } = await import('./monitoring-dashboard');
    const { TimeChart } = await import('../../charts/time-chart');

    const url = signal<DrillState>(INITIAL_DRILL_STATE);
    const setEntity = vi.fn((entity?: string) => url.set({ ...url(), entity }));
    const drill = {
      state: url,
      bounds: () => ({ range: '30d', seconds: 30 * 86_400, custom: false }),
      setEntity,
    };
    const overview = {
      workflow: 'crashes',
      last24h: 500,
      days: [],
      terminals24h: [{ terminal: 'T1', count: 500 }],
      terminalBaseline: [],
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: DrillContext, useValue: drill },
        { provide: Me, useValue: { canChangeWorkflows: signal(false) } },
        { provide: AssistService, useValue: { available: signal(false) } },
        { provide: DataClock, useValue: { at: () => 1_800_000_000 } },
        detectionStub,
        {
          provide: WorkflowGroupStore,
          useValue: { groups: signal([]), error: signal(null), load: async () => {} },
        },
        {
          provide: AnalyticsRepository,
          useValue: {
            workflowOverviews: async () => [overview],
            dayTotals: async () => [],
            // 60 values, and the events without one; the most frequent first, as many as were asked for.
            query: async (q: AnalyticsQuery) => ({
              rows: Array.from({ length: 61 }, (_, i) => ({
                keys: [i ? `value-${i}` : ''],
                count: 100 - i,
                values: { n: 100 - i },
              })).slice(0, q.pageSize),
              overall: {},
              totalRows: 4270,
              totalGroups: 61,
            }),
          },
        },
        {
          provide: RecordsRepository,
          useValue: { rows: async () => ({ items: [], total: 0 }) },
        },
        {
          provide: MlRepository,
          useValue: {
            status: async () => ({ configured: false, reachable: false, version: null }),
          },
        },
        { provide: RulesRepository, useValue: { rules: async () => [] } },
        {
          provide: RunsRepository,
          useValue: { history: async () => ({ items: [], page: 1, pageSize: 50, total: 0 }) },
        },
      ],
    });
    TestBed.overrideComponent(MonitoringDashboard, {
      remove: { imports: [TimeChart] },
      add: { imports: [NoTimeChart] },
    });
    const fixture = TestBed.createComponent(MonitoringDashboard);
    fixture.componentRef.setInput('workspace', resolveWorkspaces([dto])[0]);
    await fixture.whenStable();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('app-verdict-banner')?.textContent).toContain('critical');
    expect(el.querySelector('app-kpi-ribbon')?.textContent).toContain('Crashes');
    expect(el.textContent).not.toContain('could not be loaded');

    const tile = () => el.querySelector<HTMLButtonElement>('.fleet-tile')!;
    tile().click();
    await fixture.whenStable();
    expect(setEntity).toHaveBeenLastCalledWith('T1');
    expect(tile().classList).toContain('active');

    const log = [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Log')!;
    log.click();
    await fixture.whenStable();
    expect(log.classList).toContain('on');
    expect(el.querySelector<HTMLButtonElement>('[aria-label^="Back to"]')?.disabled).toBe(false);

    const press = async (label: string, within = el) => {
      [...within.querySelectorAll('button')].find((b) => b.textContent!.includes(label))!.click();
      await fixture.whenStable();
    };
    await press('Categories');
    const values = el.querySelector<HTMLElement>('.tech-panel app-facet-panel')!;
    // 30 are read, and one of them has no name.
    await press('Show 29 of 60', values);
    expect(values.textContent).toContain('29 of 60');
    await press('Show more', values);
    expect(values.textContent).toContain('59 of 60');
    await press('Show more', values);
    expect(values.querySelectorAll('.rows li').length).toBe(60);
    expect(values.textContent).not.toContain('Show more');
    expect(values.textContent).toContain('100 events without');
  });
});
