// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The query and compare tools, the upload dialog, the setup wizard, the chat and the core stores, with their real
// repositories and BLoCs against a fake fbmcp-c.

import { HttpClient, HttpErrorResponse, HttpEventType } from '@angular/common/http';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, UrlTree } from '@angular/router';
import { Subject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AssistService } from '../ai/assist';
import { AiChat } from '../ai/ai-chat';
import { ChatBloc, EMPTY_ANSWER } from '../ai/chat.bloc';
import { Api } from '../api/generated/api';
import * as api from '../api/generated/functions';
import type { WorkflowDto } from '../api/generated/models';
import { AuthApi } from '../auth-api/auth-api';
import { adminOnly, AuthState } from '../core/auth';
import { PORTAL_CONFIG, parseConfig } from '../core/config';
import { UsageTracker } from '../core/usage';
import { UsageRepository } from '../data/usage.repository';
import { WorkflowsRepository } from '../data/workflows.repository';
import { ComparePanelBloc } from '../graphs/compare-panel.bloc';
import { QueryWorkbench } from '../graphs/query-workbench';
import { QueryWorkbenchBloc, WorkbenchInputs } from '../graphs/query-workbench.bloc';
import { UploadDialogBloc } from '../upload/upload-dialog.bloc';
import { IngestionWizard } from './setup/ingestion-wizard';

vi.hoisted(() => {
  window.matchMedia ??= () =>
    ({ matches: false, addEventListener() {}, removeEventListener() {} }) as never;
});

@Component({ template: '' })
class Blank {}

type Answer = (params: never) => unknown;

/** A TestBed whose fbmcp-c answers from `answers`; `sent` lists the parameters each function was called with. */
function setup(answers: [unknown, Answer][] = [], providers: unknown[] = []) {
  const table = new Map(answers);
  const calls: { fn: unknown; params: Record<string, unknown> }[] = [];
  const invoke = vi.fn(async (fn: unknown, params: Record<string, unknown> = {}) => {
    calls.push({ fn, params });
    const answer = table.get(fn);
    if (!answer) throw new HttpErrorResponse({ status: 404 });
    return answer(params as never);
  });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', component: Blank }]),
      { provide: Api, useValue: { invoke, rootUrl: '' } },
      { provide: PORTAL_CONFIG, useValue: parseConfig({}) },
      { provide: AuthState, useValue: { signedIn: signal(true) } },
      ...(providers as []),
    ],
  });
  const sent = (fn: unknown) => calls.filter((c) => c.fn === fn).map((c) => c.params);
  return { sent };
}

/** Lets effects, resources and the loads they start run. */
async function settle(): Promise<void> {
  for (let i = 0; i < 4; i++) {
    TestBed.tick();
    await new Promise((done) => setTimeout(done));
  }
}

const workflow = (id: string, fields: Record<string, string>, subject = true) =>
  ({
    id,
    latestRevision: 1,
    updatedAt: '2026-01-01T00:00:00Z',
    dataset: {
      ...(subject ? { subject: { field: 'student_id', label: 'Student' } } : {}),
      fields,
    },
    thresholds: null,
  }) as unknown as WorkflowDto;

const SALES = workflow(
  'sales',
  { region: 'dimension', amount: 'measure', price: 'measure' },
  false,
);

const INPUTS: WorkbenchInputs = {
  workflow: 'sales',
  workflows: [],
  allWorkflows: [SALES],
  untimed: false,
  dated: true,
  careful: false,
  fromIso: '2026-01-01T00:00:00.000Z',
  toIso: '2026-01-02T00:00:00.000Z',
  terminal: undefined,
  sourceLabel: 'Store',
  initialMetric: undefined,
  initialDim: 'region',
  initialDim2: undefined,
  initialAgg: undefined,
  initialFilters: undefined,
};

const queryAnswer = () => ({
  groupColumns: ['region'],
  metricColumns: ['amount_avg'],
  overall: { amount_avg: 1 },
  totalRows: 1,
  totalGroups: 1,
  page: 1,
  pageSize: 50,
  engine: 'rollup',
  elapsedMs: 1,
  rows: [{ keys: ['North'], values: { amount_avg: 1 }, count: 1 }],
});

describe('query workbench', () => {
  async function workbench() {
    const t = setup([[api.queryAnalytics, queryAnswer]], [QueryWorkbenchBloc]);
    const bloc = TestBed.inject(QueryWorkbenchBloc);
    bloc.add({ type: 'inputsChanged', ...INPUTS });
    await settle();
    return { ...t, bloc };
  }

  it('keeps a pick when an unrelated input changes', async () => {
    const { bloc } = await workbench();
    bloc.add({ type: 'aggPicked', agg: 'max' });
    bloc.add({ type: 'inputsChanged', ...INPUTS, fromIso: '2026-01-01T06:00:00.000Z' });
    expect(bloc.activeAgg()).toBe('max');
    // The URL saying something else takes the pick back.
    bloc.add({ type: 'inputsChanged', ...INPUTS, initialAgg: 'min' });
    expect(bloc.activeAgg()).toBe('min');
  });

  it('asks nothing while a filter is typed, and once when it is applied', async () => {
    const { bloc, sent } = await workbench();
    const changes: unknown[] = [];
    bloc.changes.subscribe((c) => changes.push(c));
    const before = sent(api.queryAnalytics).length;
    bloc.add({ type: 'filterFormToggled', open: true });
    bloc.add({ type: 'draftChanged', field: 'draftField', value: 'region' });
    bloc.add({ type: 'draftChanged', field: 'draftValue', value: 'North' });
    bloc.add({ type: 'vizModeSet', mode: 'table' });
    await settle();
    expect(sent(api.queryAnalytics)).toHaveLength(before);
    bloc.add({ type: 'draftApplied' });
    await settle();
    expect(sent(api.queryAnalytics)).toHaveLength(before + 1);
    expect(changes).toEqual([{ flt: expect.stringContaining('North') }]);
  });

  it('reads every point of a line over time, however many pages that takes', async () => {
    const days = Array.from({ length: 1300 }, (_, i) => ({
      keys: [new Date(Date.UTC(2020, 0, 1 + i)).toISOString()],
      values: { amount_avg: i },
      count: 1,
    }));
    const { sent } = setup(
      [
        [
          api.queryAnalytics,
          ({ body }: { body: { page: number; pageSize: number } }) => ({
            ...queryAnswer(),
            groupColumns: ['@time'],
            totalGroups: days.length,
            rows: days.slice((body.page - 1) * body.pageSize, body.page * body.pageSize),
          }),
        ],
      ],
      [QueryWorkbenchBloc],
    );
    const bloc = TestBed.inject(QueryWorkbenchBloc);
    bloc.add({ type: 'inputsChanged', ...INPUTS, initialDim: '@time' });
    await settle();
    expect(bloc.result.value()?.rows.length).toBe(1300);
    expect(bloc.result.value()?.rows.at(-1)?.keys[0]).toBe(days.at(-1)!.keys[0]);
    expect(sent(api.queryAnalytics)).toHaveLength(3);
  });

  it('sends a pick made in the view out to the page', async () => {
    setup([[api.queryAnalytics, queryAnswer]]);
    const fixture = TestBed.createComponent(QueryWorkbench);
    for (const [name, value] of Object.entries(INPUTS))
      if (value !== undefined) fixture.componentRef.setInput(name, value);
    const out: unknown[] = [];
    fixture.componentInstance.stateChange.subscribe((p) => out.push(p));
    await settle();
    const el = fixture.nativeElement as HTMLElement;
    const row = [...el.querySelectorAll<HTMLElement>('button, [role="button"], tr')].find((b) =>
      b.textContent!.includes('North'),
    )!;
    row.click();
    await settle();
    expect(out).toEqual([expect.objectContaining({ flt: expect.stringContaining('North') })]);
  });
});

describe('compare panel', () => {
  it('compares once, however the rows are toggled', async () => {
    const t = setup([[api.joinMeasures, () => ({ total: 0, items: [] })]], [ComparePanelBloc]);
    const bloc = TestBed.inject(ComparePanelBloc);
    bloc.add({
      type: 'inputsChanged',
      field: 'student_id',
      workflows: [
        workflow('students', { student_id: 'id', score: 'measure' }),
        workflow('incidents', { student_id: 'id', kind: 'dimension' }),
      ],
    });
    await settle();
    const joins = t.sent(api.joinMeasures).length;
    expect(joins).toBeGreaterThan(0);
    bloc.add({ type: 'groupToggled', label: 'a' });
    expect(bloc.open()).toBe('a');
    bloc.add({ type: 'onlyRelatedSet', onlyRelated: false });
    await settle();
    expect(t.sent(api.joinMeasures)).toHaveLength(joins);
  });
});

describe('upload dialog', () => {
  afterEach(() => vi.useRealTimers());

  function dialog(run: () => { status: string; rowCount: number }) {
    const events = new Subject<unknown>();
    const read = vi.fn(async () => ({ run: run() }));
    setup(
      [[api.getRun, read]],
      [UploadDialogBloc, { provide: HttpClient, useValue: { post: () => events } }],
    );
    const bloc = TestBed.inject(UploadDialogBloc);
    const finished: unknown[] = [];
    bloc.finished.subscribe((f) => finished.push(f));
    bloc.add({ type: 'inputsChanged', workflows: [SALES], status: null });
    bloc.add({ type: 'opened', workflow: undefined });
    bloc.add({ type: 'filesAdded', files: [new File(['a'], 'a.csv')] });
    const send = () => {
      bloc.add({ type: 'submitted' });
      events.next({ type: HttpEventType.UploadProgress, loaded: 1, total: 2 });
      expect(bloc.state().uploadPct).toBe(50);
      events.next({ type: HttpEventType.Response, body: { runId: 'r1' } });
    };
    return { bloc, read, finished, send };
  }

  it('follows the run until it ends, and says so once', async () => {
    vi.useFakeTimers();
    let status = 'Running';
    const { bloc, finished, send } = dialog(() => ({ status, rowCount: 3 }));
    send();
    await vi.advanceTimersByTimeAsync(0);
    expect(bloc.state().tracking).toBe(true);
    status = 'Succeeded';
    await vi.advanceTimersByTimeAsync(5000);
    expect(bloc.state().tracking).toBe(false);
    expect(finished).toEqual([{ workflowId: 'sales', runId: 'r1' }]);
  });

  it('stops asking when closed and starts empty when opened again', async () => {
    vi.useFakeTimers();
    const { bloc, read, send } = dialog(() => ({ status: 'Running', rowCount: 0 }));
    send();
    await vi.advanceTimersByTimeAsync(0);
    bloc.add({ type: 'closed' });
    const asked = read.mock.calls.length;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(read.mock.calls.length).toBe(asked);
    bloc.add({ type: 'opened', workflow: undefined });
    expect(bloc.state()).toMatchObject({ files: [], tracking: false, runId: null });
  });
});

describe('setup wizard', () => {
  it('starts with the type in the link and saves only a new workflow', async () => {
    const t = setup([
      [api.listWorkflows, () => ({ items: [] })],
      [api.getPortalUploadStatus, () => ({ available: false })],
      [api.storeWorkflowConfig, () => ({ revision: 1 })],
    ]);
    const fixture = TestBed.createComponent(IngestionWizard);
    fixture.componentRef.setInput('preset', 'hotels');
    await settle();
    const el = fixture.nativeElement as HTMLElement;
    const click = async (label: string, whole = false) => {
      const b = [...el.querySelectorAll('button')].find((x) =>
        whole ? x.textContent!.trim() === label : x.textContent!.includes(label),
      )!;
      b.click();
      await settle();
    };
    for (let i = 0; i < 4; i++) await click('Continue');
    await click('Save', true);
    expect(t.sent(api.storeWorkflowConfig)).toEqual([
      expect.objectContaining({ workflowId: 'hotel-pnl-monthly', 'If-None-Match': '*' }),
    ]);
  });
});

describe('chat', () => {
  async function chatSetup(answer: () => AsyncGenerator<unknown>) {
    sessionStorage.clear();
    const ids: string[] = [];
    setup(
      [],
      [
        { provide: UsageTracker, useValue: { action() {} } },
        {
          provide: AssistService,
          useValue: {
            info: async () => ({ provider: 'openai', model: 'm', cloud: false }),
            chat: (_m: unknown, _d: unknown, id: string) => {
              ids.push(id);
              return answer();
            },
          },
        },
      ],
    );
    return { ids, chat: TestBed.inject(ChatBloc) };
  }

  it('keeps the conversation when the chat column is drawn again', async () => {
    const { chat, ids } = await chatSetup(async function* () {
      yield { type: 'text', delta: 'Four.' };
    });
    const first = TestBed.createComponent(AiChat);
    await settle();
    chat.add({ type: 'asked', question: 'Two and two?', dashboard: null });
    await settle();
    first.destroy();
    const second = TestBed.createComponent(AiChat);
    await settle();
    expect((second.nativeElement as HTMLElement).textContent).toContain('Four.');
    chat.add({ type: 'cleared', conversationId: 'next' });
    chat.add({ type: 'asked', question: 'Again?', dashboard: null });
    await settle();
    expect(ids).toEqual([expect.any(String), 'next']);
    expect(chat.turns()).toHaveLength(1);
  });

  it('drops an answer that arrives after the chat was cleared, and reports an empty one', async () => {
    let release!: () => void;
    const { chat } = await chatSetup(async function* () {
      await new Promise<void>((done) => (release = done));
      yield { type: 'step', text: 'late' };
    });
    chat.add({ type: 'asked', question: 'Slow?', dashboard: null });
    await settle();
    chat.add({ type: 'cleared', conversationId: 'next' });
    release();
    await settle();
    expect(chat.turns()).toEqual([]);
    expect(chat.busy()).toBe(false);

    chat.add({ type: 'asked', question: 'Silent?', dashboard: null });
    await settle();
    release();
    await settle();
    expect(chat.turns()[0]!.error).toBe(EMPTY_ANSWER);
  });
});

describe('core stores', () => {
  it('applies a config change again when someone saved in between', async () => {
    let saves = 0;
    const t = setup([
      [api.getWorkflow, () => ({ eTag: `e${saves}`, config: { n: saves } })],
      [
        api.storeWorkflowConfig,
        () => {
          if (++saves === 1) throw new HttpErrorResponse({ status: 412 });
          return { revision: 2 };
        },
      ],
    ]);
    await TestBed.inject(WorkflowsRepository).editConfig('a', (c) => ({ ...c, mine: true }));
    expect(t.sent(api.storeWorkflowConfig).map((p) => [p['If-Match'], p['body']])).toEqual([
      ['e0', { config: { n: 0, mine: true } }],
      ['e1', { config: { n: 1, mine: true } }],
    ]);
  });

  it('sends a non-admin back to the workspaces', async () => {
    setup([], [{ provide: AuthApi, useValue: { invoke: async () => ({ roles: ['viewer'] }) } }]);
    const answer = await TestBed.runInInjectionContext(
      () => adminOnly(null as never, null as never) as Promise<boolean | UrlTree>,
    );
    expect(TestBed.inject(Router).serializeUrl(answer as UrlTree)).toBe('/home');
  });

  it('keeps the last usage report alive while the page goes away', () => {
    const post = vi.fn(() => new Subject());
    setup([], [{ provide: HttpClient, useValue: { post } }]);
    TestBed.inject(UsageRepository).record('s', [], true);
    expect(post).toHaveBeenCalledWith(expect.any(String), expect.anything(), { keepalive: true });
  });
});
