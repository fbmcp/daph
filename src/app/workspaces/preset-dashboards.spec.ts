// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { Component, input, output, signal, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { WorkflowDto } from '../api/generated/models';
import { AnalyticsRepository } from '../data/analytics.repository';
import { AnalyticsQuery, toQueryRequest } from '../data/query';
import { RecordsRepository } from '../data/records.repository';
import { DrillContext, DrillState, INITIAL_DRILL_STATE } from './shared/drill-context';
import { Me } from '../core/me';
import { RulesRepository } from '../data/rules.repository';
import { resolveWorkspaces } from './shared/workspace-resolver';

// The charts read the colour scheme as they load, which jsdom does not have.
vi.hoisted(() => {
  window.matchMedia ??= () =>
    ({ matches: false, addEventListener() {}, removeEventListener() {} }) as never;
});

/** Stand-ins for the charts: jsdom has no canvas for them to draw on. */
@Component({ selector: 'app-time-chart', template: '' })
class NoTimeChart {
  readonly data = input<unknown>();
  readonly bucketClick = output<unknown>();
  readonly rangeSelect = output<unknown>();
}

const workflow = (preset: string, role: string, fields: Record<string, string>) =>
  ({
    id: `${preset}-data`,
    thresholds: null,
    description: null,
    dataset: { dashboard: { preset, role, slots: {} }, fields, order: {} },
  }) as unknown as WorkflowDto;

async function open<T>(component: Type<T>, dto: WorkflowDto) {
  const url = signal<DrillState>(INITIAL_DRILL_STATE);
  const drill = {
    state: url,
    bounds: () => ({ range: 'all', seconds: 0, custom: false }),
    setEntity: vi.fn((entity?: string) => url.set({ ...url(), entity })),
    toggleDim: vi.fn(),
    setSearch: vi.fn(),
    openRow: vi.fn(),
    closeRow: vi.fn(),
  };
  const queries: AnalyticsQuery[] = [];
  const analytics = {
    query: async (q: AnalyticsQuery) => {
      queries.push(q);
      return {
        rows: [{ keys: ['Alpha', 'Beta'], count: 3, values: { n: 3, o: 1, c: 2, m: 4 } }],
        overall: {},
        totalRows: 3,
      };
    },
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: DrillContext, useValue: drill },
      { provide: Me, useValue: { canChangeWorkflows: signal(false) } },
      { provide: AnalyticsRepository, useValue: analytics },
      { provide: RulesRepository, useValue: { rules: async () => [] } },
      { provide: RecordsRepository, useValue: { rows: async () => ({ items: [], total: 0 }) } },
    ],
  });
  const { TimeChart } = await import('../charts/time-chart');
  TestBed.overrideComponent(component, {
    remove: { imports: [TimeChart] },
    add: { imports: [NoTimeChart] },
  });
  const fixture = TestBed.createComponent(component);
  fixture.componentRef.setInput('workspace', resolveWorkspaces([dto])[0]);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const button = (label: string) =>
    [...el.querySelectorAll('button')].find((b) => b.textContent?.trim().startsWith(label))!;
  return { fixture, el, button, drill, queries };
}

describe('preset dashboards', () => {
  beforeAll(() => {
    Element.prototype.scrollTo = () => {};
  });

  it('Series draws the watchlist and sends picks back', async () => {
    const { FinancialDashboard } = await import('./financial/financial-dashboard');
    const { fixture, el, button, queries } = await open(
      FinancialDashboard,
      workflow('financial', 'ohlcv', { symbol: 'dimension', close: 'measure' }),
    );

    expect(el.querySelector('.tape')?.textContent).toContain('Alpha');
    expect(el.textContent).not.toContain('could not be loaded');
    expect(queries.find((q) => q.timeBucket)?.filters).toEqual([
      { field: 'symbol', op: 'eq', value: 'Alpha' },
    ]);

    button('1d').click();
    await fixture.whenStable();
    expect(button('1d').classList).toContain('on');
    expect(queries.at(-1)?.groupBy).toEqual([{ field: '@time', bucket: 'day' }]);
  });

  it('Transactions draws the breakdowns and sends picks back', async () => {
    const { RealEstateDashboard } = await import('./real-estate/real-estate-dashboard');
    const { fixture, el, button, queries } = await open(
      RealEstateDashboard,
      workflow('real-estate', 'sales', { county: 'dimension', price: 'measure' }),
    );

    expect(el.querySelector('app-facet-panel')?.textContent).toContain('Alpha');
    expect(el.textContent).not.toContain('could not be loaded');
    const monthly = queries.find((q) => q.timeBucket === 'month')!;
    expect(toQueryRequest({ ...monthly, from: 'a', to: 'b' }).time).toEqual({
      from: 'a',
      to: 'b',
      bucket: 'month',
    });

    button('Middle price').click();
    await fixture.whenStable();
    expect(queries.at(-1)?.sortBy).toBe('p50');
  });

  it('Subjects draws the directory and opens a dossier', async () => {
    const { SchoolsDashboard } = await import('./schools/schools-dashboard');
    const { fixture, el } = await open(
      SchoolsDashboard,
      workflow('schools', 'directory', { student_id: 'id', campus: 'dimension' }),
    );

    expect(el.querySelector('.dir-panel')?.textContent).toContain('Alpha');
    expect(el.textContent).not.toContain('could not be loaded');

    el.querySelector<HTMLElement>('.dir-panel tr.clickable')!.click();
    await fixture.whenStable();
    expect(el.querySelector('app-schools-dossier')?.textContent).toContain('Alpha');
  });
});
