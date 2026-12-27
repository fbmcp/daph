// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { Component, input, output, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import type { WorkflowDto } from '../../api/generated/models';
import { AssistService } from '../../ai/assist';
import { AnalyticsRepository } from '../../data/analytics.repository';
import { RecordsRepository } from '../../data/records.repository';
import { RulesRepository } from '../../data/rules.repository';
import { WorkflowsRepository } from '../../data/workflows.repository';
import type { AnalyticsQuery, AnalyticsResult } from '../../data/query';
import { DrillContext, DrillState, INITIAL_DRILL_STATE } from '../shared/drill-context';
import { Me } from '../../core/me';
import { resolveWorkspaces } from '../shared/workspace-resolver';

const dto = {
  id: 'stays',
  dataset: {
    dashboard: { preset: 'hotels', role: 'transactions', currency: 'USD' },
    fields: { entity_name: 'dimension', channel: 'dimension', total_amount: 'measure' },
  },
} as unknown as WorkflowDto;

const answer: AnalyticsResult = {
  rows: [
    { keys: ['North'], count: 3, values: { rev: 900, total_revenue: 900 } },
    { keys: ['South'], count: 2, values: { rev: 600, total_revenue: 600 } },
  ],
  overall: { total_revenue: 1500 },
  totalRows: 5,
  totalGroups: 0,
};

/** Stands in for the time chart: jsdom has no canvas for it to draw on. */
@Component({ selector: 'app-time-chart', template: '' })
class NoTimeChart {
  readonly data = input.required<unknown>();
  readonly bucketClick = output<unknown>();
  readonly rangeSelect = output<unknown>();
}

/** 45 channels, the largest first, as many as were asked for. All other questions get the two hotels. */
const ask = (q: AnalyticsQuery): AnalyticsResult =>
  q.groupBy?.[0]?.field !== 'channel'
    ? answer
    : {
        rows: Array.from({ length: 45 }, (_, i) => ({
          keys: [`Channel ${i}`],
          count: 1,
          values: { rev: 100 - i, min: 1, avg: 2, p50: 3, p90: 4, max: 5 },
        })).slice(0, q.pageSize),
        overall: {},
        totalRows: 45,
        totalGroups: 45,
      };

describe('HotelsDashboard', () => {
  it('draws the BLoC state and sends picks back as events', async () => {
    // uPlot, behind the time chart, asks for this as soon as it is imported.
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener() {},
      removeEventListener() {},
    }));
    // jsdom has no scrolling either; the records table scrolls to its top after a read.
    Element.prototype.scrollTo = () => {};
    const { HotelsDashboard } = await import('./hotels-dashboard');

    const { TimeChart } = await import('../../charts/time-chart');

    const url = signal<DrillState>(INITIAL_DRILL_STATE);
    const setEntity = vi.fn((entity?: string) => url.set({ ...url(), entity }));
    const drill = {
      state: url,
      bounds: () => ({ range: 'all', seconds: 0, custom: false }),
      setEntity,
    };
    const page = { items: [], total: 0, page: 1, pageSize: 50 };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: AssistService, useValue: { available: signal(true) } },
        { provide: DrillContext, useValue: drill },
        { provide: Me, useValue: { canChangeWorkflows: signal(false) } },
        { provide: AnalyticsRepository, useValue: { query: async (q: AnalyticsQuery) => ask(q) } },
        { provide: RecordsRepository, useValue: { rows: async () => page } },
        { provide: RulesRepository, useValue: { rules: async () => [] } },
        { provide: WorkflowsRepository, useValue: { workflows: async () => [dto] } },
      ],
    });
    TestBed.overrideComponent(HotelsDashboard, {
      remove: { imports: [TimeChart] },
      add: { imports: [NoTimeChart] },
    });
    const fixture = TestBed.createComponent(HotelsDashboard);
    const uploadSpy = vi.fn();
    fixture.componentRef.setInput('workspace', resolveWorkspaces([dto])[0]);
    fixture.componentRef.setInput('canUpload', true);
    fixture.componentInstance.uploadRequested.subscribe(uploadSpy);
    await fixture.whenStable();

    const el = fixture.nativeElement as HTMLElement;
    const pill = (name: string) =>
      [...el.querySelectorAll<HTMLButtonElement>('.entity-pill')].find(
        (b) => b.textContent?.trim() === name,
      )!;
    expect(el.querySelector('app-verdict-banner')?.textContent).toContain('$1.5k');
    expect(el.querySelector('app-kpi-ribbon')?.textContent).toContain('$1.5k');
    expect(el.textContent).toContain('All entities (2)');
    expect(el.querySelectorAll('.entity-table-panel tbody tr')).toHaveLength(2);
    expect(el.querySelectorAll('.report-card').length).toBeGreaterThanOrEqual(3);
    expect(el.querySelector('app-rows-table')).toBeNull();
    expect(el.textContent).not.toContain('could not be loaded');

    const uploadBtn = [...el.querySelectorAll<HTMLButtonElement>('button')].find((b) =>
      b.textContent?.includes('Upload PMS / P&L data'),
    )!;
    uploadBtn.click();
    expect(uploadSpy).toHaveBeenCalledTimes(1);

    const mix = el.querySelector<HTMLElement>('app-facet-panel')!;
    const press = async (label: string) => {
      [...mix.querySelectorAll('button')].find((b) => b.textContent!.includes(label))!.click();
      await fixture.whenStable();
    };
    await press('Show 20 of 45');
    expect(mix.textContent).toContain('20 of 45');
    await press('Show more');
    await press('Show more');
    expect(mix.querySelectorAll('.rows li').length).toBe(45);
    expect(mix.textContent).not.toContain('Show more');

    pill('North').click();
    await fixture.whenStable();
    expect(setEntity).toHaveBeenLastCalledWith('North');
    expect(pill('North').classList).toContain('on');
  });
});
