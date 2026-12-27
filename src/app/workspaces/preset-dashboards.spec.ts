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

@Component({ selector: 'app-candlestick-chart', template: '' })
class NoCandleChart {
  readonly candles = input<{ ts: number }[]>([]);
  readonly sma7 = input<unknown>();
  readonly sma25 = input<unknown>();
  readonly showSma7 = input<unknown>();
  readonly showSma25 = input<unknown>();
  readonly showVolume = input<unknown>();
  readonly rangeSelect = output<unknown>();
  readonly candleClick = output<unknown>();
}

const workflow = (preset: string, role: string, fields: Record<string, string>) =>
  ({
    id: `${preset}-data`,
    thresholds: null,
    description: null,
    dataset: { dashboard: { preset, role, slots: {} }, fields, order: {} },
  }) as unknown as WorkflowDto;

type Group = { keys: string[]; count: number; values: Record<string, number> };

/** Answers as fbmcp-c does: sorted as asked, the first groups only, at most 500 on a page, and how many there are. */
const service = (groups: (q: AnalyticsQuery) => Group[]) => (q: AnalyticsQuery) => {
  const by = (g: Group) => (q.sortBy === 'group0' ? g.keys[0]! : (g.values[q.sortBy ?? 'n'] ?? 0));
  const all = groups(q).sort((a, b) => (by(a) < by(b) ? -1 : 1) * (q.desc ? -1 : 1));
  return {
    rows: all.slice(0, q.pageSize ?? 50),
    overall: {},
    totalRows: all.length,
    totalGroups: all.length,
  };
};

const ALPHA: Group[] = [{ keys: ['Alpha', 'Beta'], count: 3, values: { n: 3, o: 1, c: 2, m: 4 } }];

async function open<T>(
  component: Type<T>,
  dto: WorkflowDto,
  answer = service(() => [...ALPHA]),
  rows: (p: { Page?: unknown; PageSize?: unknown }) => {
    items: unknown[];
    total: number;
  } = () => ({
    items: [],
    total: 0,
  }),
) {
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
      return answer(q);
    },
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: DrillContext, useValue: drill },
      { provide: Me, useValue: { canChangeWorkflows: signal(false) } },
      { provide: AnalyticsRepository, useValue: analytics },
      { provide: RulesRepository, useValue: { rules: async () => [] } },
      { provide: RecordsRepository, useValue: { rows: async (p: object) => rows(p) } },
    ],
  });
  const { TimeChart } = await import('../charts/time-chart');
  const { CandlestickChart } = await import('../charts/candlestick-chart');
  TestBed.overrideComponent(component, {
    remove: { imports: [TimeChart, CandlestickChart] },
    add: { imports: [NoTimeChart, NoCandleChart] },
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

  const chart = (el: HTMLElement, name: string) => el.querySelector(name)!;
  const press = async (
    fixture: { whenStable(): Promise<unknown> },
    el: HTMLElement,
    label: string,
  ) => {
    const b = [...el.querySelectorAll('button')].find((x) => x.textContent!.includes(label))!;
    b.click();
    await fixture.whenStable();
  };

  it('Transactions shows the latest months first and says how many places there are', async () => {
    const { RealEstateDashboard } = await import('./real-estate/real-estate-dashboard');
    const month = (i: number) => new Date(Date.UTC(2000, i, 1)).toISOString();
    const places = Array.from({ length: 412 }, (_, i) => `Place ${String(i).padStart(3, '0')}`);
    const { fixture, el, queries } = await open(
      RealEstateDashboard,
      workflow('real-estate', 'sales', { county: 'dimension', price: 'measure' }),
      service((q) =>
        q.timeBucket === 'month'
          ? Array.from({ length: 300 }, (_, i) => ({
              keys: [month(i)],
              count: 1,
              values: { n: i, p50: i },
            }))
          : places.map((p, i) => ({ keys: [p, 'x'], count: 1, values: { n: i, p50: i } })),
      ),
    );
    const trend = () =>
      fixture.debugElement.query((d) => d.name === 'app-time-chart').componentInstance.data();
    // 300 months from January 2000: the latest is December 2024.
    expect(trend().x.length).toBe(120);
    expect(trend().x.at(-1)).toBe(Date.UTC(2024, 11, 1) / 1000);
    expect(el.querySelector('.trend-panel')!.textContent).toContain('The latest 120 of 300 months');
    await press(fixture, chart(el, '.trend-panel') as HTMLElement, 'Show older months');
    await press(fixture, chart(el, '.trend-panel') as HTMLElement, 'Show older months');
    expect(trend().x.length).toBe(300);
    expect(trend().x[0]).toBe(Date.UTC(2000, 0, 1) / 1000);
    expect(el.querySelector('.trend-panel')!.textContent).not.toContain('of 300');

    // Every place can be picked; the list says that it has only the first ones.
    expect(el.querySelectorAll('.entity-pick option').length).toBe(413);
    const geo = el.querySelector<HTMLElement>('.geo-panel')!;
    await press(fixture, geo, 'Show 30 of 412');
    expect(geo.textContent).toContain('30 of 412');
    await press(fixture, geo, 'Show more');
    expect(geo.querySelectorAll('.rows li').length).toBe(60);

    // A search finds a place that was not read.
    const search = geo.querySelector<HTMLInputElement>('input[type="search"]')!;
    search.value = 'Place 007';
    search.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(geo.querySelector('.rows')!.textContent).toContain('Place 007');
    expect(queries.some((q) => (q.pageSize ?? 0) > 1000)).toBe(true);
  });

  it('Series shows the latest candles and finds a symbol that was not read', async () => {
    const { FinancialDashboard } = await import('./financial/financial-dashboard');
    const { fixture, el } = await open(
      FinancialDashboard,
      workflow('financial', 'ohlcv', { symbol: 'dimension', close: 'measure' }),
      service((q) =>
        q.timeBucket
          ? Array.from({ length: 1200 }, (_, i) => ({
              keys: [new Date(Date.UTC(2020, 0, 1 + i)).toISOString()],
              count: 1,
              values: { o: i + 1, h: i + 2, l: i, c: i + 1 },
            }))
          : Array.from({ length: 412 }, (_, i) => ({
              keys: [`S${String(i).padStart(3, '0')}`],
              count: 1,
              values: { qv: i, o: 1, c: 1 },
            })),
      ),
    );
    const candles = () =>
      fixture.debugElement.query((d) => d.name === 'app-candlestick-chart').componentInstance;
    expect(candles().candles().length).toBe(500);
    expect(candles().candles().at(-1).ts).toBe(Date.UTC(2020, 0, 1200) / 1000);
    expect(el.textContent).toMatch(/latest 500 of 1.?200 candles/);
    await press(fixture, el, 'Add older candles');
    expect(candles().candles().length).toBe(1000);

    expect(el.querySelector('.entity-pick option')!.textContent).toContain('200 of 412');
    expect(el.querySelector('.screener-panel')!.textContent).toContain('200 of 412 symbols');
    const search = el.querySelector<HTMLInputElement>('.scr-search')!;
    search.value = 'S003';
    search.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(el.querySelector('.screener-panel tbody')!.textContent).toContain('S003');
    // All symbols are read now: the one line of the search is not "1 of 412".
    expect(el.querySelector('.screener-panel')!.textContent).not.toContain('of 412');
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

  it('Subjects finds a student that was not read and shows all records of one', async () => {
    const { SchoolsDashboard } = await import('./schools/schools-dashboard');
    const { fixture, el } = await open(
      SchoolsDashboard,
      workflow('schools', 'directory', { student_id: 'id', campus: 'dimension' }),
      service((q) =>
        Array.from({ length: 1300 }, (_, i) => ({
          keys: [`${q.groupBy?.[0]?.field === 'campus' ? 'C' : 'S'}${String(i).padStart(4, '0')}`],
          count: 1,
          values: { n: i },
        })),
      ),
      (p) => ({
        items: Array.from({ length: Math.min(Number(p.PageSize), 85) }, (_, id) => ({
          id,
          attrs: {},
        })),
        total: 85,
      }),
    );
    const directory = el.querySelector<HTMLElement>('.dir-table-wrap')!;
    expect(directory.querySelectorAll('tr.clickable').length).toBe(60);
    expect(directory.textContent).toContain('60 of 1,300');
    await press(fixture, directory, 'Show more');
    expect(directory.querySelectorAll('tr.clickable').length).toBe(120);

    const search = el.querySelector<HTMLInputElement>('.dir-panel input[type="search"]')!;
    search.value = 'S1299';
    search.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(directory.querySelectorAll('tr.clickable').length).toBe(1);

    // Every campus can be picked in the bar.
    expect(el.querySelectorAll('.entity-pick option').length).toBe(1301);

    directory.querySelector<HTMLElement>('tr.clickable')!.click();
    await fixture.whenStable();
    expect(el.querySelector('app-schools-dossier .sec-head')!.textContent).toContain('85 records');
  });

  it('Subjects opens the older records of a student', async () => {
    const { SchoolsDossier } = await import('./schools/schools-dossier');
    const records = vi.fn(async (p: { PageSize?: unknown }) => ({
      items: Array.from({ length: Math.min(Number(p.PageSize), 85) }, (_, id) => ({
        id,
        attrs: {},
      })),
      total: 85,
    }));
    TestBed.configureTestingModule({
      providers: [{ provide: RecordsRepository, useValue: { rows: records } }],
    });
    const fixture = TestBed.createComponent(SchoolsDossier);
    const marks = workflow('schools', 'incidents', { student_id: 'id' });
    fixture.componentRef.setInput('workspace', resolveWorkspaces([marks])[0]);
    fixture.componentRef.setInput('entityId', 'S1');
    fixture.componentRef.setInput('subjectField', 'student_id');
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('.mini-row').length).toBe(20);
    expect(el.textContent).toContain('20 of 85 records');
    for (let i = 0; i < 3; i++) await press(fixture, el, 'Show more');
    expect(el.querySelectorAll('.mini-row').length).toBe(85);
    expect(el.textContent).not.toContain('Show more');
  });
});
