// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api } from '../api/generated/api';
import { cancelWork, getRun, getWork, listRunEvents, retryWork } from '../api/generated/functions';
import { RunDetailDto, RunEventDto, WorkItemDto } from '../api/generated/models';
import { LiveService } from '../core/live';
import { relativeTime } from '../settings/format';
import { Sparkline } from '../ui/sparkline';
import { formatBytes, formatCount, formatPct, readRunStats } from './run-stats';
import { active, duration, WorkStatus } from './status';

const numberFormat = new Intl.NumberFormat();

/** One run: what was asked, its progress as it happens, and cancel or retry. */
@Component({
  selector: 'app-run-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, WorkStatus, Sparkline],
  template: `
    <a routerLink="/settings/runs" class="back muted">← Runs</a>
    @if (error(); as e) {
      <div class="error-box">{{ e }}</div>
    }
    @if (work(); as w) {
      <div class="head">
        <div>
          <h2>
            <span class="data">{{ w.workflowId }}</span>&ngsp;
            <span class="faint mono rev">{{
              w.revision == null ? 'latest revision' : 'r' + w.revision
            }}</span>
          </h2>
          <p class="muted sub">
            <span class="mono">{{ w.workId }}</span> · by
            <span class="mono">{{ w.requestedBy }}</span> ·
            <span class="mono">{{ ago(w.createdAt) }}</span>
          </p>
        </div>
        <div class="actions">
          <app-work-status [work]="w" />
          @if (canCancel()) {
            <button class="btn" [disabled]="busy()" (click)="cancel()">Cancel run</button>
          }
          @if (w.status === 'abandoned' || w.status === 'cancelled') {
            <button class="btn primary" [disabled]="busy()" (click)="retry()">Run again</button>
          }
          @if (w.status === 'finished') {
            <a class="btn" [routerLink]="['/explore']" [queryParams]="{ wf: w.workflowId }"
              >See events</a
            >
          }
        </div>
      </div>

      <section class="stats">
        <div class="stat">
          <span class="label">Archives</span>
          <span class="value data"
            >{{ progress().checked }}<span class="of">/ {{ w.archives.length }}</span></span
          >
        </div>
        <div class="stat">
          <span class="label">Files done</span>
          <span class="value data">{{ fmt(progress().files) }}</span>
        </div>
        <div class="stat">
          <span class="label">Matched</span>
          <span class="value data">{{ fmt(progress().matched) }}</span>
        </div>
        <div class="stat">
          <span class="label">{{ w.finishedAt ? 'Took' : 'Running for' }}</span>
          <span class="value data">{{ took() }}</span>
        </div>
      </section>
      <div class="bar" [class.moving]="w.status === 'claimed'" aria-hidden="true">
        <span [style.width.%]="progress().share * 100"></span>
      </div>

      @if (w.runId) {
        @let s = stats();
        <section class="panel stats-panel" aria-label="Run statistics">
          <div class="panel-head">
            <h2>Statistics</h2>
            <span class="faint hint">{{ w.finishedAt ? 'final' : 'so far' }}</span>
          </div>
          <dl class="metrics">
            <div>
              <dt>Log files parsed</dt>
              <dd class="data">{{ count(s.files) }}</dd>
            </div>
            <div>
              <dt>Records read</dt>
              <dd class="data">{{ count(s.records) }}</dd>
            </div>
            <div>
              <dt>Log size</dt>
              <dd class="data">{{ bytes(s.bytes) }}</dd>
            </div>
            <div>
              <dt>Rows out</dt>
              <dd class="data">
                {{ count(s.rows) }}
                @if (s.rejected) {
                  <span class="faint of">{{ count(s.rejected) }} refused</span>
                }
              </dd>
            </div>
            <div>
              <dt>Rows per second</dt>
              <dd class="data">{{ count(s.rowsPerSec) }}</dd>
            </div>
            <div>
              <dt>CPU</dt>
              <dd class="data">
                {{ pct(s.cpuAvgPct) }}<span class="faint of">peak {{ pct(s.cpuPeakPct) }}</span>
              </dd>
              @if (cpuLine().length > 1) {
                <app-sparkline class="spark" [values]="cpuLine()" />
              }
            </div>
            <div>
              <dt>Memory</dt>
              <dd class="data">{{ bytes(s.ramPeakBytes) }}<span class="faint of">peak</span></dd>
              @if (ramLine().length > 1) {
                <app-sparkline class="spark" [values]="ramLine()" />
              }
            </div>
          </dl>
          @if (s.cpuAvgPct === null && s.ramPeakBytes === null) {
            <p class="faint note">
              The agent did not report its CPU and memory for this run. A dash means “not reported”.
            </p>
          }
        </section>
      }

      <div class="grid">
        <section class="panel">
          <div class="panel-head">
            <h2>Events</h2>
            <span class="faint hint">{{
              following() ? 'following live' : events().length + ' events'
            }}</span>
          </div>
          <ol class="events">
            @for (e of events(); track e.seq) {
              <li [attr.data-type]="e.type">
                <span class="mono faint t">{{ time(e.time) }}</span>
                <span class="type">{{ label(e.type) }}</span>
                <span class="mono detail">{{ detail(e) }}</span>
              </li>
            } @empty {
              <li class="faint none">
                {{
                  w.status === 'pending' ? 'Waiting for an agent to take this run…' : 'No events.'
                }}
              </li>
            }
          </ol>
        </section>

        <section class="panel side">
          <div class="panel-head"><h2>Asked for</h2></div>
          <dl class="facts">
            <dt>Agent</dt>
            <dd class="mono">{{ w.claimedBy ?? w.targetAgentId ?? 'any' }}</dd>
            <dt>Attempts</dt>
            <dd class="mono">{{ w.attempts }} / {{ w.maxAttempts }}</dd>
            <dt>Settings</dt>
            <dd class="mono">{{ w.setNames.length ? w.setNames.join(', ') : '—' }}</dd>
            <dt>Run id</dt>
            <dd class="mono wrap">{{ w.runId ?? '—' }}</dd>
          </dl>
          <h3>Archives</h3>
          <ul class="archives mono">
            @for (a of w.archives; track a) {
              <li [class.done]="checked().has(a)">{{ a }}</li>
            }
          </ul>
        </section>
      </div>
    } @else if (!error()) {
      <div class="skeleton" style="height: 60px"></div>
      <div class="skeleton" style="height: 320px; margin-top: 16px"></div>
    }
  `,
  styles: `
    .back {
      display: inline-block;
      margin-bottom: 12px;
      text-decoration: none;
      font-size: 13px;
    }
    .head {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 16px;
      flex-wrap: wrap;
    }
    .rev {
      font-size: 14px;
    }
    .sub {
      margin: 4px 0 0;
    }
    .actions {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    a.btn {
      text-decoration: none;
    }
    .stats-panel {
      margin-top: 16px;
    }
    .metrics {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 16px 20px;
      margin: 0;
      padding: 14px 20px 18px;
    }
    .metrics dt {
      font-size: 12.5px;
      color: var(--fg-2);
    }
    .metrics dd {
      margin: 2px 0 0;
      font-size: 20px;
      font-weight: 300;
      font-variant-numeric: tabular-nums;
    }
    .spark {
      margin-top: 4px;
      color: var(--fg-2);
    }
    .note {
      margin: 0;
      padding: 0 20px 14px;
    }
    .stats {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      margin-top: 24px;
      border: 1px solid var(--line);
      border-bottom: 0;
      border-radius: var(--r-md) var(--r-md) 0 0;
      background: var(--surface);
    }
    .stat {
      display: flex;
      flex-direction: column;
      padding: 14px 20px;
    }
    .stat + .stat {
      border-left: 1px solid var(--line);
    }
    .label {
      font-size: 12.5px;
      color: var(--fg-2);
    }
    .value {
      font-size: 26px;
      font-weight: 300;
      font-variant-numeric: tabular-nums;
    }
    .of {
      margin-left: 4px;
      font-size: 15px;
      color: var(--fg-3);
    }
    .bar {
      height: 3px;
      background: var(--line);
      border-radius: 0 0 2px 2px;
      overflow: hidden;
    }
    .bar span {
      display: block;
      height: 100%;
      background: var(--accent);
      transition: width 600ms var(--ease);
    }
    .bar.moving span {
      background: linear-gradient(90deg, var(--accent) 0%, var(--fg-3) 50%, var(--accent) 100%);
      background-size: 200% 100%;
      animation: shimmer 1.4s linear infinite;
    }
    .grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 320px;
      gap: 16px;
      margin-top: 20px;
      align-items: start;
    }
    .hint {
      font-size: 12px;
    }
    .events {
      list-style: none;
      margin: 0;
      padding: 6px 0;
      max-height: 520px;
      overflow: auto;
    }
    .events li {
      display: grid;
      grid-template-columns: 76px 130px minmax(0, 1fr);
      gap: 12px;
      padding: 6px 16px;
      animation: fade-in var(--t-med) var(--ease);
    }
    .events li.none {
      display: block;
      padding: 20px 16px;
    }
    .t {
      font-size: 12px;
    }
    .detail {
      color: var(--fg-2);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    [data-type='run.result'] .type,
    [data-type='run.started'] .type {
      font-weight: 500;
    }
    .facts {
      display: grid;
      grid-template-columns: 90px minmax(0, 1fr);
      gap: 6px 12px;
      margin: 0;
      padding: 14px 16px;
    }
    dt {
      color: var(--fg-2);
    }
    dd {
      margin: 0;
    }
    .wrap {
      word-break: break-all;
    }
    h3 {
      margin: 4px 16px 6px;
      font-size: 12.5px;
      font-weight: 500;
      color: var(--fg-2);
    }
    .archives {
      list-style: none;
      margin: 0;
      padding: 0 16px 14px;
      font-size: 12px;
    }
    .archives li {
      padding: 3px 0;
      word-break: break-all;
      color: var(--fg-3);
    }
    .archives li.done {
      color: var(--fg);
    }
    .archives li.done::before {
      content: '✓ ';
      color: var(--ok);
    }
    @media (max-width: 960px) {
      .grid {
        grid-template-columns: minmax(0, 1fr);
      }
      .stats {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
  `,
})
export class RunDetail {
  readonly workId = input.required<string>();

  private readonly api = inject(Api);
  private readonly live = inject(LiveService);
  private readonly router = inject(Router);
  protected readonly ago = relativeTime;

  protected readonly work = signal<WorkItemDto | null>(null);
  protected readonly events = signal<RunEventDto[]>([]);
  protected readonly following = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  private readonly now = signal(Date.now());
  private abort?: AbortController;
  private followedRun: string | null = null;

  protected readonly canCancel = computed(() => {
    const w = this.work();
    return !!w && active(w) && !w.cancelRequested;
  });

  protected readonly checked = computed(() => checkedArchives(this.events()));

  /** The run and its result as the server has them: where the agent's own numbers come from. */
  private readonly runDetail = signal<RunDetailDto | null>(null);
  protected readonly stats = computed(() =>
    readRunStats(this.runDetail()?.run ?? null, this.runDetail()?.result ?? null, this.events()),
  );
  protected readonly cpuLine = computed(() =>
    this.stats()
      .samples.map((s) => s.cpuPct)
      .filter((v): v is number => v !== null),
  );
  protected readonly ramLine = computed(() =>
    this.stats()
      .samples.map((s) => s.ramBytes)
      .filter((v): v is number => v !== null),
  );
  protected readonly count = formatCount;
  protected readonly bytes = formatBytes;
  protected readonly pct = formatPct;
  /** Whether the run has reported its result: the numbers are final from then on. */
  private readonly resulted = computed(() => this.events().some((e) => e.type === 'run.result'));

  protected readonly progress = computed(() => {
    const ev = this.events();
    const w = this.work();
    const files = ev.filter((e) => e.type === 'file.finished');
    const matched = files.reduce((s, e) => s + Number(data(e)['recordsMatched'] ?? 0), 0);
    const done = ev.some((e) => e.type === 'run.result') || (w && !active(w));
    const archives = w?.archives.length || 1;
    // Archive checks are the first tenth; files the rest (their total is unknown until the run ends).
    const share = done
      ? 1
      : Math.min(
          0.95,
          (this.checked().size / archives) * 0.1 + (files.length / (archives * 4)) * 0.85,
        );
    return { checked: this.checked().size, files: files.length, matched, share };
  });

  protected readonly took = computed(() => {
    const w = this.work();
    this.now();
    return w ? duration(w.claimedAt, w.finishedAt) : '—';
  });

  constructor() {
    effect(() => {
      const id = this.workId();
      untracked(() => void this.load(id));
    });
    // The work stream keeps the state (claimed, finished, cancelled) current.
    effect(() => {
      const w = this.live.work();
      if (w && w.workId === untracked(() => this.workId())) untracked(() => this.setWork(w));
    });
    // Read the run again when it starts and when its result arrives: the result holds the final numbers.
    effect(() => {
      const runId = this.work()?.runId;
      this.resulted();
      if (runId) untracked(() => void this.loadDetail(runId));
    });
    const t = setInterval(() => this.now.set(Date.now()), 1000);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(t);
      this.abort?.abort();
    });
  }

  private async load(workId: string): Promise<void> {
    this.abort?.abort();
    this.followedRun = null;
    this.work.set(null);
    this.runDetail.set(null);
    this.events.set([]);
    this.error.set(null);
    try {
      this.setWork(await this.api.invoke(getWork, { workId }));
    } catch (e) {
      this.error.set(
        (e as HttpErrorResponse).status === 404
          ? 'There is no such run.'
          : 'The run could not be loaded.',
      );
    }
  }

  private async loadDetail(runId: string): Promise<void> {
    try {
      const d = await this.api.invoke(getRun, { runId });
      if (this.work()?.runId === runId) this.runDetail.set(d);
    } catch {
      // The run may not have reported yet; the numbers then come from its events alone.
    }
  }

  private setWork(w: WorkItemDto): void {
    this.work.set(w);
    if (w.runId && w.runId !== this.followedRun) void this.follow(w.runId);
  }

  /** The events so far, then the live stream from the last one on, until the run's result. */
  private async follow(runId: string): Promise<void> {
    this.followedRun = runId;
    this.abort?.abort();
    const abort = (this.abort = new AbortController());
    try {
      const past = await this.api.invoke(listRunEvents, { runId, limit: 5000 });
      if (abort.signal.aborted) return;
      this.events.set(past);
      if (past.some((e) => e.type === 'run.result') || !active(this.work()!)) return;
      this.following.set(true);
      const after = past.length ? Number(past[past.length - 1].seq) : 0;
      await this.live.runEvents(runId, after, abort.signal, (e) =>
        this.events.update((list) => (list.some((x) => x.seq === e.seq) ? list : [...list, e])),
      );
    } catch {
      // The run may not have reported yet; the work stream brings it back here when it does.
      this.followedRun = null;
    } finally {
      if (this.abort === abort) this.following.set(false);
    }
  }

  protected async cancel(): Promise<void> {
    const w = this.work();
    if (!w || !confirm('Cancel this run? A running agent stops at its next check.')) return;
    this.busy.set(true);
    try {
      this.setWork(await this.api.invoke(cancelWork, { workId: w.workId }));
    } catch (e) {
      this.error.set(
        (e as HttpErrorResponse).status === 403
          ? 'Cancelling needs the operator role.'
          : 'The run could not be cancelled.',
      );
    } finally {
      this.busy.set(false);
    }
  }

  protected async retry(): Promise<void> {
    const w = this.work();
    if (!w) return;
    this.busy.set(true);
    try {
      const next = await this.api.invoke(retryWork, { workId: w.workId });
      void this.router.navigate(['/settings/runs', next.workId]);
    } catch (e) {
      this.error.set(
        (e as HttpErrorResponse).status === 403
          ? 'Starting runs needs the operator role.'
          : 'The run could not be started again.',
      );
    } finally {
      this.busy.set(false);
    }
  }

  protected fmt(n: number): string {
    return numberFormat.format(n);
  }

  protected time(iso: string): string {
    return new Date(iso).toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
      timeZone: 'UTC',
    });
  }

  protected label(type: string): string {
    return (
      {
        'run.started': 'Started',
        'archive.checked': 'Archive checked',
        'terminal.resolved': 'Source found',
        'stage.started': 'Stage started',
        'stage.finished': 'Stage finished',
        'file.finished': 'File done',
        'run.finished': 'Finished',
        'snapshot.ended': 'Snapshot',
        'run.result': 'Result',
        'run.resources': 'Resources',
      }[type] ?? type
    );
  }

  protected detail(e: RunEventDto): string {
    return eventDetail(e);
  }
}

export function checkedArchives(events: readonly RunEventDto[]): Set<string> {
  const out = new Set<string>();
  for (const e of events) {
    if (e.type !== 'archive.checked') continue;
    const d = data(e);
    const path = d['path'];
    if (typeof path === 'string' && path.length > 0) out.add(path);
  }
  return out;
}

export function eventDetail(e: RunEventDto): string {
  const d = data(e);
  switch (e.type) {
    case 'run.started': {
      const archives = Array.isArray(d['archives']) ? d['archives'].length : 0;
      const agent = d['instanceId'] ?? 'agent';
      return `${archives} archives on ${agent}`;
    }
    case 'archive.checked':
      return String(d['path'] ?? '');
    case 'terminal.resolved':
      return `${d['terminal'] || '—'} · ${base(String(d['archive'] ?? ''))}`;
    case 'stage.started':
    case 'stage.finished':
      return [
        d['stage'],
        d['rowsOut'] !== undefined ? `${numberFormat.format(Number(d['rowsOut']))} rows` : '',
      ]
        .filter(Boolean)
        .join(' · ');
    case 'file.finished':
      return `${d['path'] ?? ''} · ${numberFormat.format(Number(d['recordsMatched'] ?? 0))} matched`;
    case 'run.resources':
      return `CPU ${Math.round(Number(d['cpuPct'] ?? 0))}% · memory ${formatBytes(Number(d['ramBytes'] ?? 0))}`;
    case 'snapshot.ended': {
      const commit = d['outcome'] === 'commit';
      if (d['error']) return `${commit ? 'commit' : 'abort'} failed · ${String(d['error'])}`;
      return commit ? 'replaced the earlier runs' : 'aborted; the last snapshot stays';
    }
    case 'run.finished':
    case 'run.result':
      return String(d['status'] ?? '');
    default:
      return JSON.stringify(d).slice(0, 160);
  }
}

function data(e: RunEventDto): Record<string, unknown> {
  return (e.data ?? {}) as Record<string, unknown>;
}

function base(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}
