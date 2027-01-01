// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, DestroyRef, effect, inject, Injectable, untracked } from '@angular/core';
import { Router } from '@angular/router';
import type { RunDetail, RunEvent, WorkItem } from '../data/models/runs';
import { Bloc } from '../core/bloc/bloc';
import { LiveService } from '../core/live';
import { httpStatus } from '../data/problem';
import { RunsRepository } from '../data/runs.repository';
import { active } from './status';

export interface RunDetailState {
  workId: string | null;
  work: WorkItem | null;
  events: RunEvent[];
  /** The run and its result as the server has them: where the agent's own numbers come from. */
  detail: RunDetail | null;
  following: boolean;
  busy: boolean;
  error: string | null;
  /** For the ticking duration. */
  now: number;
}

export type RunDetailEvent =
  | { type: 'opened'; workId: string }
  | { type: 'workRead'; work: WorkItem }
  | { type: 'detailRead'; runId: string; detail: RunDetail }
  | { type: 'eventsRead'; events: RunEvent[] }
  | { type: 'eventArrived'; event: RunEvent }
  | { type: 'followed'; following: boolean }
  | { type: 'ticked'; now: number }
  | { type: 'cancelConfirmed' }
  | { type: 'retryPressed' }
  | { type: 'ended' }
  | { type: 'failed'; error: string };

const EMPTY = {
  work: null,
  events: [],
  detail: null,
  following: false,
  busy: false,
  error: null,
};

@Injectable()
export class RunDetailBloc extends Bloc<RunDetailEvent, RunDetailState> {
  private readonly runs = inject(RunsRepository);
  private readonly live = inject(LiveService);
  private readonly router = inject(Router);
  private abort?: AbortController;
  private followedRun: string | null = null;

  private readonly runId = computed(() => this.state().work?.runId);
  /** Whether the run has reported its result: the numbers are final from then on. */
  private readonly resulted = computed(() =>
    this.state().events.some((e) => e.type === 'run.result'),
  );

  constructor() {
    super({ workId: null, ...EMPTY, now: Date.now() });
    // The work stream keeps the state (claimed, finished, cancelled) current.
    effect(() => {
      const work = this.live.work();
      if (work && work.workId === untracked(this.state).workId)
        untracked(() => this.add({ type: 'workRead', work }));
    });
    // Read the run again when it starts and when its result arrives: the result holds the final numbers.
    effect(() => {
      const runId = this.runId();
      this.resulted();
      if (runId) untracked(() => void this.loadDetail(runId));
    });
    const timer = setInterval(() => this.add({ type: 'ticked', now: Date.now() }), 1000);
    const ref = inject(DestroyRef);
    this.live.watch(ref);
    ref.onDestroy(() => {
      clearInterval(timer);
      this.abort?.abort();
    });
  }

  protected reduce(state: RunDetailState, event: RunDetailEvent): RunDetailState {
    switch (event.type) {
      case 'opened':
        return state.workId === event.workId ? state : { ...state, ...EMPTY, workId: event.workId };
      case 'workRead':
        // An answer for a run the page has left is dropped.
        return event.work.workId === state.workId ? { ...state, work: event.work } : state;
      case 'detailRead':
        return state.work?.runId === event.runId ? { ...state, detail: event.detail } : state;
      case 'eventsRead':
        return { ...state, events: event.events };
      case 'eventArrived':
        return state.events.some((x) => x.seq === event.event.seq)
          ? state
          : { ...state, events: [...state.events, event.event] };
      case 'followed':
        return { ...state, following: event.following };
      case 'ticked':
        return { ...state, now: event.now };
      case 'cancelConfirmed':
      case 'retryPressed':
        return { ...state, busy: true };
      case 'ended':
        return { ...state, busy: false };
      case 'failed':
        return { ...state, busy: false, error: event.error };
    }
  }

  override add(event: RunDetailEvent): void {
    if (event.type === 'opened' && event.workId === this.state().workId) return;
    super.add(event);
  }

  protected override handle(event: RunDetailEvent, state: RunDetailState): void {
    switch (event.type) {
      case 'opened':
        void this.load(event.workId);
        break;
      case 'workRead': {
        const runId = state.work?.runId;
        if (runId && runId !== this.followedRun) void this.follow(runId);
        break;
      }
      case 'cancelConfirmed':
        void this.cancel(state.work);
        break;
      case 'retryPressed':
        void this.retry(state.work);
        break;
    }
  }

  private async load(workId: string): Promise<void> {
    this.abort?.abort();
    this.followedRun = null;
    try {
      this.add({ type: 'workRead', work: await this.runs.workItem(workId) });
    } catch (e) {
      const error =
        httpStatus(e) === 404 ? 'There is no such run.' : 'The run could not be loaded.';
      if (this.state().workId === workId) this.add({ type: 'failed', error });
    }
  }

  private async loadDetail(runId: string): Promise<void> {
    try {
      this.add({ type: 'detailRead', runId, detail: await this.runs.detail(runId) });
    } catch {
      // The run may not have reported yet; the numbers then come from its events alone.
    }
  }

  /** The events so far, then the live stream from the last one on, until the run's result. */
  private async follow(runId: string): Promise<void> {
    this.followedRun = runId;
    this.abort?.abort();
    const abort = (this.abort = new AbortController());
    try {
      const events = await this.runs.events(runId, 5000);
      if (abort.signal.aborted) return;
      this.add({ type: 'eventsRead', events });
      const work = this.state().work;
      if (events.some((e) => e.type === 'run.result') || !work || !active(work)) return;
      this.add({ type: 'followed', following: true });
      const after = events.length ? Number(events[events.length - 1].seq) : 0;
      await this.live.runEvents(runId, after, abort.signal, (event) =>
        this.add({ type: 'eventArrived', event }),
      );
    } catch {
      // The run may not have reported yet; the work stream brings it back here when it does.
      this.followedRun = null;
    } finally {
      if (this.abort === abort) this.add({ type: 'followed', following: false });
    }
  }

  private async cancel(work: WorkItem | null): Promise<void> {
    if (!work) return;
    try {
      this.add({ type: 'workRead', work: await this.runs.cancel(work.workId) });
      this.add({ type: 'ended' });
    } catch (e) {
      const error =
        httpStatus(e) === 403
          ? 'Cancelling needs the operator role.'
          : 'The run could not be cancelled.';
      this.add({ type: 'failed', error });
    }
  }

  private async retry(work: WorkItem | null): Promise<void> {
    if (!work) return;
    try {
      const next = await this.runs.retry(work.workId);
      this.add({ type: 'ended' });
      void this.router.navigate(['/runs', next.workId]);
    } catch (e) {
      const error =
        httpStatus(e) === 403
          ? 'Starting runs needs the operator role.'
          : 'The run could not be started again.';
      this.add({ type: 'failed', error });
    }
  }
}
