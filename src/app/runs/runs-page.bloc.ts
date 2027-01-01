// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  computed,
  DestroyRef,
  effect,
  inject,
  Injectable,
  resource,
  untracked,
} from '@angular/core';
import { Router } from '@angular/router';
import type { WorkItem } from '../data/models/runs';
import { ActiveRunsService } from '../core/active-runs';
import { Bloc } from '../core/bloc/bloc';
import { LiveService } from '../core/live';
import { AgentsRepository } from '../data/agents.repository';
import { httpStatus, problemText } from '../data/problem';
import { RunsRepository } from '../data/runs.repository';
import { WorkflowsRepository } from '../data/workflows.repository';
import { pageCount } from '../settings/admin-model';

/** Runs shown at first, and added by each "Show more". */
export const RUNS_STEP = 200;
const HISTORY_PAGE = 25;

export interface RunDraft {
  revision: string;
  agent: string;
  archives: string;
  sets: string;
}

export interface RunsState {
  /** From the URL: the status filter, and `history` for every run the server has. */
  status: string | undefined;
  view: string | undefined;
  /** How many runs to load: one more step each time "Show more" is pressed, back to one step per filter. */
  size: number;
  /** The page of the history. */
  page: number;
  /** Live changes since the list was loaded, by work id. */
  changes: Map<string, WorkItem>;
  /** For the ticking "Took" column of running work. */
  now: number;
  formOpen: boolean;
  wfChoice: string;
  starting: boolean;
  formError: string | null;
  /** One id per form: pressing Start twice (or a retried request) creates the work only once. */
  requestId: string;
}

export type RunsEvent =
  | { type: 'urlRead'; status: string | undefined; view: string | undefined }
  | { type: 'moreAsked' }
  | { type: 'pageTurned'; page: number }
  | { type: 'listLoaded' }
  | { type: 'workChanged'; work: WorkItem }
  | { type: 'ticked'; now: number }
  | { type: 'viewPicked'; view: string }
  | { type: 'statusPicked'; status: string }
  | { type: 'runPicked'; workId: string }
  | { type: 'formOpened'; requestId: string }
  | { type: 'formClosed' }
  | { type: 'workflowChosen'; workflowId: string }
  | { type: 'submitted'; draft: RunDraft }
  | { type: 'refused'; error: string }
  | { type: 'sending' }
  | { type: 'sent' };

@Injectable()
export class RunsBloc extends Bloc<RunsEvent, RunsState> {
  private readonly runs = inject(RunsRepository);
  private readonly workflowsRepo = inject(WorkflowsRepository);
  private readonly agentsRepo = inject(AgentsRepository);
  private readonly router = inject(Router);
  private readonly live = inject(LiveService);
  private readonly active = inject(ActiveRunsService);

  private readonly query = computed(
    () => ({ status: this.state().status, size: this.state().size }),
    { equal: (a, b) => a.status === b.status && a.size === b.size },
  );
  readonly history = computed(() => this.state().view === 'history');
  private readonly formOpen = computed(() => this.state().formOpen);

  readonly list = resource({
    params: () => this.query(),
    loader: async ({ params }) => {
      const page = await this.runs.workPage(params.size, params.status);
      // The loaded list holds what changed before it.
      this.add({ type: 'listLoaded' });
      return page;
    },
  });
  private readonly historyPage = computed(() => (this.history() ? this.state().page : undefined));
  readonly past = resource({
    params: () => this.historyPage(),
    loader: ({ params }) => this.runs.history(params, HISTORY_PAGE),
  });
  readonly pages = computed(() =>
    this.past.hasValue() ? pageCount(this.past.value().total, HISTORY_PAGE) : 1,
  );
  readonly workflows = resource({
    params: () => (this.formOpen() ? true : undefined),
    loader: () => this.workflowsRepo.workflows(true),
  });
  readonly agents = resource({
    params: () => (this.formOpen() ? true : undefined),
    loader: () => this.agentsRepo.agents(),
  });

  /** The picked workflow reads an API or a database: its runs take no archives. */
  readonly readsSource = computed(() => this.isSource(this.state().wfChoice));

  /** The loaded list with live changes applied: changed items replace theirs, new ones go on top. */
  readonly items = computed(() => {
    const base = this.list.hasValue() ? this.list.value().items : [];
    const { changes, status } = this.state();
    const merged = base.map((w) => changes.get(w.workId) ?? w);
    const fresh = [...changes.values()].filter((w) => !base.some((b) => b.workId === w.workId));
    return [...fresh.sort((a, b) => b.createdAt.localeCompare(a.createdAt)), ...merged].filter(
      (w) => !status || w.status === status,
    );
  });

  /**
   * Running runs the work list does not have: an agent started them by itself, so there is no work item. Part of the
   * queue under "All" and "Running".
   */
  readonly running = computed(() => {
    const { status } = this.state();
    if (status && status !== 'claimed') return [];
    return this.active.runs().filter((r) => !r.workId);
  });

  /** Runs the server has that are not shown yet. */
  readonly hidden = computed(() =>
    this.list.hasValue() ? Math.max(0, Number(this.list.value().total) - this.state().size) : 0,
  );

  constructor() {
    super({
      status: undefined,
      view: undefined,
      size: RUNS_STEP,
      page: 1,
      changes: new Map(),
      now: Date.now(),
      formOpen: false,
      wfChoice: '',
      starting: false,
      formError: null,
      requestId: '',
    });
    effect(() => {
      const work = this.live.work();
      if (work) untracked(() => this.add({ type: 'workChanged', work }));
    });
    // A run started or ended: the history on screen is out of date.
    const ids = computed(() =>
      this.active
        .runs()
        .map((r) => r.runId)
        .sort()
        .join(),
    );
    let seen: string | undefined;
    effect(() => {
      const now = ids();
      if (seen !== undefined && now !== seen) untracked(() => this.past.reload());
      seen = now;
    });
    const timer = setInterval(() => this.add({ type: 'ticked', now: Date.now() }), 1000);
    const ref = inject(DestroyRef);
    ref.onDestroy(() => clearInterval(timer));
    this.live.watch(ref);
    this.active.watch(ref);
  }

  protected reduce(state: RunsState, event: RunsEvent): RunsState {
    switch (event.type) {
      case 'urlRead':
        if (event.status === state.status && event.view === state.view) return state;
        return {
          ...state,
          status: event.status,
          view: event.view,
          size: event.status === state.status ? state.size : RUNS_STEP,
        };
      case 'moreAsked':
        return { ...state, size: state.size + RUNS_STEP };
      case 'pageTurned':
        return { ...state, page: event.page };
      case 'listLoaded':
        return state.changes.size ? { ...state, changes: new Map() } : state;
      case 'workChanged':
        return { ...state, changes: new Map(state.changes).set(event.work.workId, event.work) };
      case 'ticked':
        return { ...state, now: event.now };
      case 'viewPicked':
        return { ...state, page: 1 };
      case 'statusPicked':
      case 'runPicked':
        return state;
      case 'formOpened':
        return { ...state, formOpen: true, formError: null, requestId: event.requestId };
      case 'formClosed':
        return { ...state, formOpen: false };
      case 'workflowChosen':
        return { ...state, wfChoice: event.workflowId };
      case 'submitted':
        return state;
      case 'refused':
        return { ...state, starting: false, formError: event.error };
      case 'sending':
        return { ...state, starting: true, formError: null };
      case 'sent':
        return { ...state, starting: false };
    }
  }

  protected override handle(event: RunsEvent, state: RunsState): void {
    switch (event.type) {
      case 'viewPicked':
        void this.router.navigate([], {
          queryParams: { view: event.view || null },
          queryParamsHandling: 'merge',
        });
        break;
      case 'statusPicked':
        void this.router.navigate([], { queryParams: { status: event.status || null } });
        break;
      case 'runPicked':
        void this.router.navigate(['/runs', event.workId]);
        break;
      case 'submitted':
        if (!state.starting) void this.start(event.draft, state);
        break;
    }
  }

  private isSource(workflowId: string): boolean {
    const list = this.workflows.hasValue() ? this.workflows.value() : [];
    return !!list.find((w) => w.id === workflowId)?.source;
  }

  private async start(draft: RunDraft, { wfChoice, requestId }: RunsState): Promise<void> {
    const source = this.isSource(wfChoice);
    const archives = source ? null : lines(draft.archives);
    const sets = lines(draft.sets);
    const refuse = (error: string) => this.add({ type: 'refused', error });
    if (!wfChoice) return refuse('Pick a workflow.');
    if (archives?.length === 0) return refuse('Give at least one archive.');
    if (draft.revision && !/^\d+$/.test(draft.revision))
      return refuse('The revision is a number, or empty for the latest.');
    const bad = sets.find((s) => !/^[A-Za-z0-9_.[\]-]+=/.test(s));
    if (bad) return refuse(`"${bad.split('=')[0]}" is not NAME=value.`);
    this.add({ type: 'sending' });
    try {
      const work = await this.runs.start({
        workflowId: wfChoice,
        revision: draft.revision ? Number(draft.revision) : null,
        archives,
        sets: sets.length ? sets : null,
        targetAgentId: draft.agent || null,
        requestId,
      });
      this.add({ type: 'sent' });
      this.add({ type: 'runPicked', workId: work.workId });
    } catch (e) {
      const status = httpStatus(e);
      refuse(
        status === 403
          ? 'Starting runs needs the operator role.'
          : status === 400
            ? 'The run was refused: ' + problemText(e)
            : 'The run could not be started.',
      );
    }
  }
}

function lines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}
