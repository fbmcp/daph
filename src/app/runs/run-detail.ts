// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnChanges,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { RunEvent } from '../data/models/runs';
import { relativeTime } from '../settings/format';
import { Sparkline } from '../ui/sparkline';
import { formatBytes, formatCount, formatPct, readRunSource, readRunStats } from './run-stats';
import { RunDetailBloc } from './run-detail.bloc';
import { active, duration, WorkStatus } from './status';
import { cap, WORDS } from '../core/words';

const numberFormat = new Intl.NumberFormat();

/** One run: what was asked, its progress as it happens, and cancel or retry. */
@Component({
  selector: 'app-run-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [RunDetailBloc],
  imports: [RouterLink, WorkStatus, Sparkline],
  template: `
    <a routerLink="/settings/runs" class="back muted">← {{ cap(words.runs) }}</a>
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
            <button class="btn" [disabled]="busy()" (click)="cancel()">Cancel</button>
          }
          @if (w.status === 'abandoned' || w.status === 'cancelled') {
            <button class="btn primary" [disabled]="busy()" (click)="retry()">Run again</button>
          }
        </div>
      </div>

      <section class="stats">
        @if (w.archives.length) {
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
        } @else {
          <div class="stat">
            <span class="label">Records read</span>
            <span class="value data">{{ count(source()?.recordsSeen ?? stats().records) }}</span>
          </div>
          <div class="stat">
            <span class="label">Already read before</span>
            <span class="value data">{{ count(source()?.recordsOld ?? null) }}</span>
          </div>
        }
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
              <dt>Files parsed</dt>
              <dd class="data">{{ count(s.files) }}</dd>
            </div>
            <div>
              <dt>Records read</dt>
              <dd class="data">{{ count(s.records) }}</dd>
            </div>
            <div>
              <dt>Data size</dt>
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
            <dt>{{ cap(words.agent) }}</dt>
            <dd class="mono">{{ w.claimedBy ?? w.targetAgentId ?? 'any' }}</dd>
            <dt>Attempts</dt>
            <dd class="mono">{{ w.attempts }} / {{ w.maxAttempts }}</dd>
            <dt>Settings</dt>
            <dd class="mono">{{ w.setNames.length ? w.setNames.join(', ') : '—' }}</dd>
            <dt>Run id</dt>
            <dd class="mono wrap">{{ w.runId ?? '—' }}</dd>
          </dl>
          @if (w.archives.length) {
            <h3>Archives</h3>
            <ul class="archives mono">
              @for (a of w.archives; track a) {
                <li [class.done]="checked().has(a)">{{ a }}</li>
              }
            </ul>
          } @else if (source(); as src) {
            <h3>{{ sourceTitle(src.kind) }}</h3>
            <dl class="facts">
              <dt>Read from</dt>
              <dd class="mono wrap">{{ src.name }}</dd>
              @if (w.finishedAt) {
                <dt>Started at</dt>
                <dd>{{ src.resumed ? 'where the last run ended' : 'the beginning' }}</dd>
                @if (src.requests !== null && src.kind !== 'db') {
                  <dt>Requests</dt>
                  <dd class="mono">{{ fmt(src.requests) }}</dd>
                }
                @if (src.badTimes) {
                  <dt>Bad times</dt>
                  <dd>{{ fmt(src.badTimes) }} records have a time that cannot be read</dd>
                }
                @if (src.cursorSaved !== null) {
                  <dt>Next run</dt>
                  <dd>
                    {{ src.cursorSaved ? 'reads only newer records' : 'reads these records again' }}
                  </dd>
                }
              }
            </dl>
          }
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
      font-size: var(--fs-sm);
    }
    .head {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 16px;
      flex-wrap: wrap;
    }
    .rev {
      font-size: var(--fs-md);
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
      font-size: var(--fs-sm);
      color: var(--fg-2);
    }
    .metrics dd {
      margin: 2px 0 0;
      font-size: var(--fs-xl);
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
      font-size: var(--fs-sm);
      color: var(--fg-2);
    }
    .value {
      font-size: 26px;
      font-weight: 300;
      font-variant-numeric: tabular-nums;
    }
    .of {
      margin-left: 4px;
      font-size: var(--fs-lg);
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
      font-size: var(--fs-xs);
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
      font-size: var(--fs-xs);
    }
    .detail {
      color: var(--fg-2);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    [data-type='run.result'] .type,
    [data-type='run.started'] .type {
      font-weight: var(--fw-medium);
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
      font-size: var(--fs-sm);
      font-weight: var(--fw-medium);
      color: var(--fg-2);
    }
    .archives {
      list-style: none;
      margin: 0;
      padding: 0 16px 14px;
      font-size: var(--fs-xs);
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
export class RunDetail implements OnChanges {
  protected readonly words = inject(WORDS);
  protected readonly cap = cap;
  readonly workId = input.required<string>();

  private readonly bloc = inject(RunDetailBloc);
  protected readonly ago = relativeTime;

  protected readonly work = computed(() => this.bloc.state().work);
  protected readonly events = computed(() => this.bloc.state().events);
  protected readonly following = computed(() => this.bloc.state().following);
  protected readonly busy = computed(() => this.bloc.state().busy);
  protected readonly error = computed(() => this.bloc.state().error);
  private readonly detailRead = computed(() => this.bloc.state().detail);

  protected readonly canCancel = computed(() => {
    const w = this.work();
    return !!w && active(w) && !w.cancelRequested;
  });

  protected readonly checked = computed(() => checkedArchives(this.events()));

  protected readonly stats = computed(() =>
    readRunStats(this.detailRead()?.run ?? null, this.detailRead()?.result ?? null, this.events()),
  );
  protected readonly source = computed(() =>
    readRunSource(this.detailRead()?.result ?? null, this.events()),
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
    this.bloc.state().now;
    return w ? duration(w.claimedAt, w.finishedAt) : '—';
  });

  ngOnChanges(): void {
    this.bloc.add({ type: 'opened', workId: this.workId() });
  }

  protected cancel(): void {
    if (confirm('Cancel this run? A running agent stops at its next check.'))
      this.bloc.add({ type: 'cancelConfirmed' });
  }

  protected retry(): void {
    this.bloc.add({ type: 'retryPressed' });
  }

  protected sourceTitle(kind: string): string {
    return kind === 'api' ? 'API' : kind === 'plug' ? 'Plug' : 'Database';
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
        'run.result': 'Result',
        'run.resources': 'Resources',
      }[type] ?? type
    );
  }

  protected detail(e: RunEvent): string {
    return eventDetail(e);
  }
}

export function checkedArchives(events: readonly RunEvent[]): Set<string> {
  const out = new Set<string>();
  for (const e of events) {
    if (e.type !== 'archive.checked') continue;
    const d = data(e);
    const path = d['path'];
    if (typeof path === 'string' && path.length > 0) out.add(path);
  }
  return out;
}

export function eventDetail(e: RunEvent): string {
  const d = data(e);
  switch (e.type) {
    case 'run.started': {
      const archives = Array.isArray(d['archives']) ? d['archives'].length : 0;
      const agent = d['instanceId'] ?? 'agent';
      const source = d['source'] as { name?: unknown } | undefined;
      if (source?.name) return `${source.name} on ${agent}`;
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
    case 'run.finished':
    case 'run.result':
      return String(d['status'] ?? '');
    default:
      return JSON.stringify(d).slice(0, 160);
  }
}

function data(e: RunEvent): Record<string, unknown> {
  return (e.data ?? {}) as Record<string, unknown>;
}

function base(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}
