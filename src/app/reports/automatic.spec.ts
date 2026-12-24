// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, signal, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AssistService } from '../ai/assist';
import { PORTAL_CONFIG, parseConfig } from '../core/config';
import { DataClock } from '../core/data-clock';
import { Me } from '../core/me';
import { TileLoader } from '../dashboards/tile-loader';
import { AssistRepository } from '../data/assist.repository';
import type {
  AutomaticReport,
  ReportDocument,
  ReportSchedule,
  ReportSummary,
} from '../data/models/reports';
import { ReportDocumentsRepository } from '../data/report-documents.repository';
import { ReportSchedulesRepository } from '../data/report-schedules.repository';
import { ReportSchedulesSettings } from '../settings/report-schedules';
import { aiLine, automaticGroups, copyOf, latestAutomatic } from './automatic';
import { exportDoc } from './export-model';
import { WorkspaceStore } from '../workspaces/shared/workspace-store';
import { resolveWorkspaces } from '../workspaces/shared/workspace-resolver';
import { ReportEditor } from './report-editor';
import { ReportEditorBloc } from './report-editor.bloc';
import { ReportsPage } from './reports-page';

vi.hoisted(() => {
  window.matchMedia ??= () =>
    ({ matches: false, addEventListener() {}, removeEventListener() {} }) as never;
});

@Component({ template: '' })
class Blank {}

const automatic = (over: Partial<AutomaticReport> = {}): AutomaticReport => ({
  workspace: 'ATM fleet',
  cadence: 'weekly',
  producedAt: '2025-05-12T12:00:00Z',
  noData: false,
  newerData: false,
  ai: 'off',
  aiNote: 'AI mode is off.',
  ...over,
});

const summary = (id: string, to: string, over: Partial<ReportSummary> = {}): ReportSummary => ({
  id,
  title: `Report ${id}`,
  preset: 'monitoring',
  status: 'final',
  visibility: 'everyone',
  mine: false,
  ownerName: 'Automatic',
  blocks: 3,
  updatedAt: '2025-05-12T12:00:00Z',
  from: '2025-05-05T00:00:00Z',
  to,
  automatic: automatic(),
  ...over,
});

/** A report as fbmcp-c writes it: a chart with numbers and no spec, and text with bold and a list. */
const doc = (over: Partial<ReportDocument> = {}): ReportDocument => ({
  id: 'a1',
  title: 'ATM fleet, weekly report',
  preset: 'monitoring',
  range: null,
  from: '2025-05-05T00:00:00Z',
  to: '2025-05-12T00:00:00Z',
  blocks: [
    { id: 's1', type: 'text', text: 'There were **347 outages**.\n- The first\n- The second' },
    {
      id: 'c1',
      type: 'chart',
      title: 'Most common faults',
      snapshot: {
        shape: 'bars',
        labels: ['Jam', 'Paper'],
        series: [{ name: 'Faults', values: [12, 5] }],
        at: '2025-05-12T12:00:00Z',
      },
    } as never,
    {
      id: 't1',
      type: 'table',
      title: 'Terminals',
      columns: ['Terminal', 'Hours'],
      rows: [['T1', '4']],
    },
  ],
  status: 'final',
  finalizedAt: '2025-05-12T12:00:00Z',
  visibility: 'everyone',
  mine: false,
  ownerName: 'Automatic',
  eTag: '"a1"',
  createdAt: '',
  updatedAt: '',
  automatic: automatic(),
  ...over,
});

const schedule = (over: Partial<ReportSchedule> = {}): ReportSchedule => ({
  preset: 'monitoring',
  workspace: 'ATM fleet',
  cadence: 'weekly',
  enabled: true,
  useAi: true,
  updatedBy: '',
  updatedAt: null,
  newestData: '2025-05-15T10:00:00Z',
  ...over,
});

function setup(operator: boolean, report = doc(), list: ReportSummary[] = []) {
  const docs = {
    list: vi.fn(async () => list),
    get: vi.fn(async () => report),
    create: vi.fn(async (c: object) => ({ ...report, ...c, id: 'copy', mine: true })),
    update: vi.fn(),
    delete: vi.fn(async () => undefined),
  };
  const schedules = {
    list: vi.fn(async () => [schedule({ cadence: 'daily', enabled: false }), schedule()]),
    store: vi.fn(async (k: ReportSchedule, s: object) => ({ ...k, ...s, updatedBy: 'ann' })),
    produce: vi.fn(async () => doc({ automatic: automatic({ ai: 'never', aiNote: null }) })),
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', component: Blank }]),
      ReportEditorBloc,
      { provide: ReportDocumentsRepository, useValue: docs },
      { provide: ReportSchedulesRepository, useValue: schedules },
      { provide: AssistRepository, useValue: { info: async () => null } },
      { provide: AssistService, useValue: { available: signal(false), configured: false } },
      { provide: TileLoader, useValue: { load: vi.fn() } },
      { provide: DataClock, useValue: { at: () => 1747303200, anchored: () => true } },
      { provide: WorkspaceStore, useValue: { workspaces: signal([]), refresh: () => undefined } },
      { provide: PORTAL_CONFIG, useValue: parseConfig({}) },
      {
        provide: Me,
        useValue: { canChangeWorkflows: computed(() => operator), isAdmin: signal(false) },
      },
    ],
  });
  return { docs, schedules };
}

async function draw<T>(page: Type<T>, inputs: Record<string, unknown> = {}) {
  const fixture = TestBed.createComponent(page);
  for (const [k, v] of Object.entries(inputs)) fixture.componentRef.setInput(k, v);
  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      fixture.detectChanges();
      await fixture.whenStable();
    }
  };
  await settle();
  const el = fixture.nativeElement as HTMLElement;
  const button = (text: string) =>
    [...el.querySelectorAll('button')].find((b) => b.textContent?.trim() === text);
  return { el, settle, button };
}

describe('automatic reports', () => {
  it('groups by workspace, newest period first, and finds the latest', () => {
    const list = [
      summary('old', '2025-05-05T00:00:00Z'),
      summary('new', '2025-05-12T00:00:00Z'),
      summary('b', '2025-06-01T00:00:00Z', { automatic: automatic({ workspace: 'Branches' }) }),
      summary('own', '2025-06-01T00:00:00Z', { automatic: null }),
    ];
    expect(automaticGroups(list).map((g) => [g.workspace, g.reports.map((r) => r.id)])).toEqual([
      ['ATM fleet', ['new', 'old']],
      ['Branches', ['b']],
    ]);
    expect(latestAutomatic(list, 'monitoring', 'ATM fleet')?.id).toBe('new');
    expect(latestAutomatic(list, 'hotels', 'ATM fleet')).toBeNull();
  });

  it('says why there is no AI summary, and nothing when nobody asked for one', () => {
    expect(aiLine(automatic())).toBe('Made without an AI summary. AI mode is off.');
    expect(aiLine(automatic({ ai: 'pending' }))).toContain('being written');
    expect(aiLine(automatic({ ai: 'never' }))).toBeNull();
    expect(aiLine(automatic({ ai: 'added' }))).toBeNull();
  });

  it('copies a report as a private draft, with a title that still fits', () => {
    const c = copyOf(doc({ title: 'x'.repeat(120) }));
    expect(c.title).toHaveLength(120);
    expect([c.status, c.visibility, c.blocks.length]).toEqual(['draft', 'private', 3]);
    expect(c).not.toHaveProperty('automatic');
  });

  it('exports a chart that has numbers and no spec', () => {
    const drawn = exportDoc(doc(), () => ({ dataUrl: 'data:x', height: 100 }));
    expect(drawn.items.map((i) => i.kind)).toEqual(['paragraph', 'bullets', 'image', 'table']);
    expect(drawn.period).toBe('5 May 2025 – 11 May 2025');
  });

  it('lists them apart from the reports others share, and only operators can delete', async () => {
    const list = [
      summary('a1', '2025-05-12T00:00:00Z', { automatic: automatic({ newerData: true }) }),
      summary('s1', '2025-05-12T00:00:00Z', { automatic: null, title: 'Shared one' }),
    ];
    setup(false, doc(), list);
    const { el } = await draw(ReportsPage);
    expect(el.textContent).toContain('Automatic');
    expect(el.textContent).toContain('Newer data arrived since');
    expect(el.querySelectorAll('a[href="/reports/a1"]')).toHaveLength(1);
    expect(el.querySelectorAll('a[href="/reports/s1"]')).toHaveLength(1);
    expect(el.querySelector('[aria-label="Delete the report"]')).toBeNull();
  });

  it('opens read-only, with its text drawn and why the AI summary is missing', async () => {
    const { docs } = setup(false);
    const { el, button } = await draw(ReportEditor, { id: 'a1' });
    expect(el.querySelector('app-report-text strong')?.textContent).toBe('347 outages');
    expect(el.querySelectorAll('app-report-text li')).toHaveLength(2);
    expect(el.textContent).toContain('AI mode is off.');
    expect(el.textContent).not.toContain('This chart has nothing to show yet');
    expect(el.querySelector('textarea')).toBeNull();
    expect(button('Make it again')).toBeUndefined();
    expect(docs.update).not.toHaveBeenCalled();
  });

  it('makes a copy to edit', async () => {
    const { docs } = setup(false);
    const { button, settle } = await draw(ReportEditor, { id: 'a1' });
    button('Make a copy')!.click();
    await settle();
    expect(docs.create).toHaveBeenCalledWith(copyOf(doc()));
    expect(TestBed.inject(Router).url).toBe('/reports/copy');
  });

  it('lets an operator make a report again after late data', async () => {
    const late = doc({ automatic: automatic({ newerData: true }) });
    const { schedules } = setup(true, late);
    const { el, button, settle } = await draw(ReportEditor, { id: 'a1' });
    expect(el.textContent).toContain('More data of these days arrived');
    button('Make it again')!.click();
    await settle();
    expect(schedules.produce).toHaveBeenCalledWith(
      { preset: 'monitoring', workspace: 'ATM fleet', cadence: 'weekly' },
      '2025-05-05',
    );
    expect(el.textContent).not.toContain('More data of these days arrived');
  });

  it('saves a schedule, makes a report now, and shows why one was refused', async () => {
    const { schedules } = setup(true);
    const { el, settle } = await draw(ReportSchedulesSettings);
    const daily = el.querySelector<HTMLInputElement>('input[type=checkbox]')!;
    expect(daily.checked).toBe(false);
    daily.click();
    await settle();
    expect(schedules.store.mock.calls[0][1]).toMatchObject({ cadence: 'daily', enabled: true });
    expect(el.textContent).toContain('Saved.');

    schedules.produce.mockRejectedValueOnce(
      new HttpErrorResponse({ status: 409, error: { detail: 'There is no data in these days.' } }),
    );
    const make = [...el.querySelectorAll('button')].filter((b) =>
      b.textContent?.includes('Make it'),
    );
    make[1].click();
    await settle();
    expect(el.textContent).toContain('There is no data in these days.');
    make[1].click();
    await settle();
    expect(TestBed.inject(Router).url).toBe('/reports/a1');
  });

  it('puts a schedule back when it could not be saved', async () => {
    const { schedules } = setup(true);
    const { el, settle } = await draw(ReportSchedulesSettings);
    schedules.store.mockRejectedValue(new HttpErrorResponse({ status: 403 }));
    const daily = el.querySelector<HTMLInputElement>('input[type=checkbox]')!;
    daily.click();
    await settle();
    expect(daily.checked).toBe(false);
    const ai = el.querySelectorAll<HTMLSelectElement>('select')[1];
    ai.value = 'never';
    ai.dispatchEvent(new Event('change'));
    await settle();
    expect(ai.value).toBe('auto');
    expect(el.textContent).toContain('Only operators and admins');
  });

  it('names a workspace as fbmcp-c does, so its latest report is found', () => {
    const wf = (id: string, dashboard: object | null) =>
      ({
        id,
        latestRevision: 1,
        updatedAt: '',
        dataset: dashboard && { dashboard },
        thresholds: null,
      }) as never;
    const spaces = resolveWorkspaces([
      wf('errors', { title: ' ATM fleet ', preset: 'monitoring', role: 'errors' }),
      wf('crashes', { title: 'ATM fleet', preset: 'monitoring' }),
      wf('plain', { title: '', preset: 'monitoring' }),
      wf('bare', null),
      wf('unnamed', { title: 'ATM fleet' }), // No vertical: its title does not count.
    ]);
    // What fbmcp-c's ReportWorkspace.Of gives for the same datasets (its unit test uses the same five).
    const made = ['ATM fleet', 'plain', 'bare', 'unnamed'].map((workspace) =>
      summary(workspace, '2025-05-12T00:00:00Z', { automatic: automatic({ workspace }) }),
    );
    expect(spaces).toHaveLength(4);
    for (const w of spaces) expect(latestAutomatic(made, w.preset, w.title)?.id).toBe(w.title);
  });

  it('shows the schedules to everyone, and lets only operators change them', async () => {
    setup(false);
    const { el } = await draw(ReportSchedulesSettings);
    const controls = [...el.querySelectorAll<HTMLInputElement>('input, select, button')];
    expect(controls.length).toBeGreaterThan(0);
    expect(controls.every((c) => c.disabled)).toBe(true);
  });
});

describe('waiting for the AI summary', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
  afterEach(() => vi.useRealTimers());

  it('reads the report again until the summary is there', async () => {
    const { docs } = setup(false, doc({ automatic: automatic({ ai: 'pending' }) }));
    const bloc = TestBed.inject(ReportEditorBloc);
    bloc.add({ type: 'opened', id: 'a1' });
    await vi.advanceTimersByTimeAsync(100);
    docs.get.mockResolvedValue(doc({ automatic: automatic({ ai: 'added', aiNote: null }) }));
    await vi.advanceTimersByTimeAsync(10_000);
    expect(bloc.report()?.automatic?.ai).toBe('added');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(docs.get).toHaveBeenCalledTimes(2);
  });
});
