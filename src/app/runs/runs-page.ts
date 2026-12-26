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
import { DetectionSettings } from '../core/detection-settings';
import type { Run, WorkItem } from '../data/models/runs';
import { relativeTime } from '../settings/format';
import { LiveScope } from '../ui/live-scope';
import { SegPill } from '../ui/seg-pill';
import { rowsPerSecond, runDurationMs } from './run-stats';
import { RUNS_STEP, RunsBloc } from './runs-page.bloc';
import { duration, runGoing, StatePill, WorkStatus } from './status';
import { cap, WORDS } from '../core/words';

const FILTERS = [
  { id: '', label: 'All' },
  { id: 'pending', label: 'Waiting' },
  { id: 'claimed', label: 'Running' },
  { id: 'finished', label: 'Finished' },
  { id: 'cancelled', label: 'Cancelled' },
  { id: 'abandoned', label: 'Abandoned' },
];

/** Work for the agents: start a run, and follow every run as it happens. */
@Component({
  selector: 'app-runs-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [RunsBloc],
  // Closing or reloading the page while a run is being started would drop the request.
  host: { '(window:beforeunload)': 'holdWhileStarting($event)' },
  imports: [RouterLink, WorkStatus, StatePill, SegPill, LiveScope],
  template: `
    <div class="head">
      <div>
        <h2>{{ cap(words.runs) }}</h2>
        <p class="muted sub">
          Every time data was read. The list follows changes live.
          <span class="scope-wrap"><app-live-scope /></span>
        </p>
      </div>
      @if (!formOpen()) {
        <button class="btn primary" (click)="openForm()">New {{ words.run }}</button>
      }
    </div>

    @if (formOpen()) {
      <section class="panel form fade-in">
        <div class="panel-head">
          <h2>New {{ words.run }}</h2>
          <button class="btn ghost small" (click)="closeForm()">Close</button>
        </div>
        <form (submit)="start($event)" class="fields">
          <label>
            <span>{{ cap(words.workflow) }}</span>
            <select
              class="input"
              [class.data]="wfChoice()"
              required
              [value]="wfChoice()"
              (change)="choose($any($event.target).value)"
            >
              <option value="" disabled>Pick a {{ words.workflow }}</option>
              @for (w of workflows.value() ?? []; track w.id) {
                <option [value]="w.id">{{ w.id }} · r{{ w.latestRevision }}</option>
              }
            </select>
          </label>
          <label>
            <span>Revision <em class="faint">empty: the latest</em></span>
            <input
              class="input mono"
              inputmode="numeric"
              pattern="[0-9]*"
              #rev
              placeholder="latest"
            />
          </label>
          <label>
            <span>{{ cap(words.agent) }}</span>
            <select class="input" #agent>
              <option value="">Any that can do it</option>
              @for (a of agents.value() ?? []; track a.id) {
                <option [value]="a.id" [disabled]="a.disabled">
                  {{ a.displayName ?? a.id
                  }}{{ a.disabled ? ' (disabled)' : a.online ? '' : ' (offline)' }}
                </option>
              }
            </select>
          </label>
          <label class="wide" [hidden]="readsSource()">
            <span>Archives <em class="faint">one path per line, as the agent sees it</em></span>
            <textarea
              class="input mono"
              rows="4"
              #archives
              required
              placeholder="D:\\in\\T-012_20261130.zip"
            ></textarea>
          </label>
          @if (readsSource()) {
            <p class="wide muted">
              This workflow reads an API or a database, so it takes no archives. It reads what is
              new since its last run.
            </p>
          }
          <label class="wide">
            <span
              >Settings for this run
              <em class="faint"
                >optional, NAME=value per line. Values go to the agent only and are never shown
                again.</em
              ></span
            >
            <textarea
              class="input mono"
              rows="2"
              #sets
              placeholder="report.reporters[0].url=https://…"
            ></textarea>
          </label>
          @if (formError(); as e) {
            <div class="error-box wide">{{ e }}</div>
          }
          <div class="wide actions">
            <button
              class="btn primary"
              [disabled]="starting()"
              (click)="submit(rev.value, agent.value, archives.value, sets.value)"
              type="button"
            >
              {{ starting() ? 'Starting…' : 'Start run' }}
            </button>
          </div>
        </form>
      </section>
    }

    <div class="views seg" appSegPill role="group" aria-label="Queue or history">
      <button [class.on]="!history()" (click)="setView('')">Queue</button>
      <button [class.on]="history()" (click)="setView('history')">History</button>
    </div>

    @if (history()) {
      <section class="panel">
        @if (past.error()) {
          <div class="error-box" style="margin: 16px">The history could not be loaded.</div>
        } @else if (past.hasValue()) {
          <table class="table">
            <thead>
              <tr>
                <th>{{ cap(words.run) }}</th>
                <th>{{ cap(words.workflow) }}</th>
                <th>{{ cap(words.agent) }}</th>
                <th>Status</th>
                <th>Rows</th>
                <th>Rows/s</th>
                <th>Started</th>
                <th>Took</th>
              </tr>
            </thead>
            <tbody>
              @for (r of past.value().items; track r.runId) {
                @let ms = runMs(r);
                <tr
                  [class.clickable]="!!r.workId"
                  [routerLink]="r.workId ? ['/settings/runs', r.workId] : null"
                >
                  <td [attr.data-label]="cap(words.run)" class="mono">{{ r.runId.slice(-8) }}</td>
                  <td [attr.data-label]="cap(words.workflow)" class="mono">{{ r.workflowId }}</td>
                  <td [attr.data-label]="cap(words.agent)" class="mono muted">{{ r.agentId }}</td>
                  <td data-label="Status">
                    @if (r.finishedAt) {
                      {{ r.status }}
                    } @else if (going(r)) {
                      <app-state-pill label="Running" tone="run" />
                    } @else {
                      <span title="The agent never reported the end of this run.">stopped</span>
                    }
                  </td>
                  <td data-label="Rows" class="mono">{{ r.rowCount }}</td>
                  <td data-label="Rows/s" class="mono faint">{{ perSecond(r.rowCount, ms) }}</td>
                  <td data-label="Started" class="mono faint">{{ ago(r.firstEventAt) }}</td>
                  <td data-label="Took" class="mono faint">{{ ms === null ? '—' : tookMs(ms) }}</td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="8" class="muted none">No {{ words.runs }} yet.</td>
                </tr>
              }
            </tbody>
          </table>
          <div class="pager">
            <span class="faint">{{ past.value().total }} {{ words.runs }}</span>
            <span class="grow"></span>
            <button class="btn small" [disabled]="page() <= 1" (click)="turn(page() - 1)">
              Newer
            </button>
            <span class="faint">{{ page() }} / {{ pages() }}</span>
            <button class="btn small" [disabled]="page() >= pages()" (click)="turn(page() + 1)">
              Older
            </button>
          </div>
        } @else {
          <div style="padding: 16px"><div class="skeleton" style="height: 200px"></div></div>
        }
      </section>
    } @else {
      <div class="filters seg" appSegPill role="group" aria-label="Filter by state">
        @for (f of filters; track f.id) {
          <button [class.on]="(status() ?? '') === f.id" (click)="setStatus(f.id)">
            {{ f.label }}
          </button>
        }
      </div>

      <section class="panel">
        @if (list.error()) {
          <div class="error-box" style="margin: 16px">The runs could not be loaded.</div>
        } @else if (list.hasValue()) {
          <table class="table">
            <thead>
              <tr>
                <th>{{ cap(words.run) }}</th>
                <th>{{ cap(words.workflow) }}</th>
                <th>Archives</th>
                <th>{{ cap(words.agent) }}</th>
                <th>State</th>
                <th>By</th>
                <th>Started</th>
                <th>Took</th>
              </tr>
            </thead>
            <tbody>
              @for (r of running(); track r.runId) {
                <tr>
                  <td [attr.data-label]="cap(words.run)" class="mono">{{ r.runId.slice(-8) }}</td>
                  <td [attr.data-label]="cap(words.workflow)">
                    <span class="mono">{{ r.workflowId }}</span>&ngsp;
                    <span class="faint mono">{{
                      r.revision == null ? 'latest' : 'r' + r.revision
                    }}</span>
                  </td>
                  <td data-label="Archives" class="faint">—</td>
                  <td [attr.data-label]="cap(words.agent)" class="mono muted">{{ r.agentId }}</td>
                  <td data-label="State">
                    <app-state-pill label="Running" tone="run" />&ngsp;
                    <span class="faint mono">{{ count(r.rowCount) }} rows</span>
                  </td>
                  <td data-label="By" class="muted">agent</td>
                  <td data-label="Started" class="mono faint">{{ ago(r.createdAt) }}</td>
                  <td data-label="Took" class="mono faint">{{ elapsed(r.createdAt) }}</td>
                </tr>
              }
              @for (w of items(); track w.workId) {
                <tr
                  class="clickable"
                  [routerLink]="['/settings/runs', w.workId]"
                  tabindex="0"
                  (keydown.enter)="open(w.workId)"
                >
                  <td [attr.data-label]="cap(words.run)" class="mono">{{ w.workId.slice(-8) }}</td>
                  <td [attr.data-label]="cap(words.workflow)">
                    <span class="mono">{{ w.workflowId }}</span>&ngsp;
                    <span class="faint mono">{{
                      w.revision == null ? 'latest' : 'r' + w.revision
                    }}</span>
                  </td>
                  <td data-label="Archives" class="mono">{{ w.archives.length || 'source' }}</td>
                  <td [attr.data-label]="cap(words.agent)" class="mono muted">
                    {{ w.claimedBy ?? w.targetAgentId ?? 'any' }}
                  </td>
                  <td data-label="State"><app-work-status [work]="w" /></td>
                  <td data-label="By" class="mono muted">{{ w.requestedBy }}</td>
                  <td data-label="Started" class="mono faint">{{ ago(w.createdAt) }}</td>
                  <td data-label="Took" class="mono faint">{{ took(w) }}</td>
                </tr>
              }
              @if (!running().length && !items().length) {
                <tr>
                  <td colspan="8" class="muted none">
                    No runs{{ status() ? ' in this state' : ' yet' }}.
                  </td>
                </tr>
              }
            </tbody>
          </table>
          @if (hidden() > 0) {
            <div style="padding: 12px 16px">
              <button class="btn" (click)="showMore()">Show more ({{ hidden() }} older)</button>
            </div>
          }
        } @else {
          <div style="padding: 16px"><div class="skeleton" style="height: 200px"></div></div>
        }
      </section>
    }
  `,
  styles: `
    .views {
      margin-bottom: 12px;
      width: fit-content;
    }
    .pager {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 10px 16px;
      border-top: 1px solid var(--line);
    }
    .grow {
      flex: 1;
    }
    .head {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      gap: 16px;
      margin-bottom: 20px;
    }
    .sub {
      margin: 4px 0 0;
    }
    .form {
      margin-bottom: 20px;
    }
    td {
      white-space: nowrap;
    }
    .fields {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 14px 16px;
      padding: 16px;
    }
    .fields label {
      display: flex;
      flex-direction: column;
      gap: 6px;
      font-size: var(--fs-sm);
      color: var(--fg-2);
    }
    .fields em {
      font-style: normal;
    }
    .wide {
      grid-column: 1 / -1;
    }
    textarea.input {
      height: auto;
      padding: 8px 10px;
      resize: vertical;
      color: var(--fg);
    }
    .actions {
      display: flex;
      justify-content: flex-end;
    }
    .small {
      height: 28px;
    }
    .filters {
      max-width: 100%;
      margin-bottom: 12px;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .seg {
      display: inline-flex;
      padding: 2px;
      border: 1px solid var(--line-strong);
      border-radius: var(--r-sm);
      background: var(--surface);
    }
    .seg button {
      height: 26px;
      padding: 0 10px;
      border: 0;
      border-radius: 4px;
      background: transparent;
      color: var(--fg-2);
      cursor: pointer;
      font-size: var(--fs-sm);
    }
    .seg button.on {
      color: var(--accent-fg);
    }
    .scope-wrap {
      display: inline-flex;
      vertical-align: middle;
      margin-left: 8px;
    }
    @media (max-width: 860px) {
      .fields {
        grid-template-columns: minmax(0, 1fr);
      }
      th:nth-child(3),
      td:nth-child(3),
      th:nth-child(6),
      td:nth-child(6) {
        display: none;
      }
    }
    /* Phones: each run is a card with every field named. */
    @media (max-width: 640px) {
      table,
      tbody {
        display: block;
      }
      thead {
        display: none;
      }
      tr {
        display: grid;
        grid-template-columns: repeat(2, minmax(0, 1fr));
        gap: 8px 12px;
        padding: 12px 16px;
        border-bottom: 1px solid var(--line);
      }
      tr:last-child {
        border-bottom: 0;
      }
      td,
      td:nth-child(3),
      td:nth-child(6) {
        display: block;
        min-width: 0;
        padding: 0;
        border: 0;
        white-space: normal;
        overflow-wrap: anywhere;
      }
      td[data-label]::before {
        content: attr(data-label);
        display: block;
        font-family: var(--ub-font);
        font-size: var(--fs-2xs);
        color: var(--fg-3);
      }
      td.none {
        grid-column: 1 / -1;
      }
    }
  `,
})
export class RunsPage implements OnChanges {
  protected readonly words = inject(WORDS);
  protected readonly cap = cap;
  readonly status = input<string>();
  /** `history`: every run the server has, paged, instead of the live work list. */
  readonly view = input<string>();

  private readonly bloc = inject(RunsBloc);
  private readonly detection = inject(DetectionSettings);
  protected readonly filters = FILTERS;
  protected readonly RUNS_STEP = RUNS_STEP;
  protected readonly ago = relativeTime;
  protected readonly runMs = runDurationMs;

  protected readonly list = this.bloc.list;
  protected readonly history = this.bloc.history;
  protected readonly past = this.bloc.past;
  protected readonly pages = this.bloc.pages;
  protected readonly items = this.bloc.items;
  protected readonly hidden = this.bloc.hidden;
  protected readonly running = this.bloc.running;
  protected readonly count = (rows: number | string) => Number(rows).toLocaleString('en-US');
  protected readonly workflows = this.bloc.workflows;
  protected readonly agents = this.bloc.agents;
  protected readonly size = computed(() => this.bloc.state().size);
  protected readonly page = computed(() => this.bloc.state().page);
  protected readonly formOpen = computed(() => this.bloc.state().formOpen);
  protected readonly readsSource = this.bloc.readsSource;
  protected readonly wfChoice = computed(() => this.bloc.state().wfChoice);
  protected readonly starting = computed(() => this.bloc.state().starting);
  protected readonly formError = computed(() => this.bloc.state().formError);

  ngOnChanges(): void {
    this.bloc.add({ type: 'urlRead', status: this.status(), view: this.view() });
  }

  protected perSecond(rows: number | string, ms: number | null): string {
    const v = rowsPerSecond(Number(rows), ms);
    return v === null ? '—' : Math.round(v).toLocaleString();
  }

  protected tookMs(ms: number): string {
    const from = new Date(0).toISOString();
    return duration(from, new Date(ms).toISOString());
  }

  /** Asks the browser to confirm leaving while a run is still being sent to the server. */
  protected holdWhileStarting(e: BeforeUnloadEvent): void {
    if (this.starting()) e.preventDefault();
  }

  protected took(w: WorkItem): string {
    // Running work counts up: the tick makes this read again each second.
    this.bloc.state().now;
    return w.claimedAt ? duration(w.claimedAt, w.finishedAt) : '—';
  }

  protected going(r: Run): boolean {
    return runGoing(r, this.bloc.state().now, this.detection.values().runSilenceMinutes * 60_000);
  }

  protected elapsed(fromIso: string): string {
    return duration(fromIso, null, this.bloc.state().now);
  }

  protected setView(view: string): void {
    this.bloc.add({ type: 'viewPicked', view });
  }

  protected setStatus(status: string): void {
    this.bloc.add({ type: 'statusPicked', status });
  }

  protected showMore(): void {
    this.bloc.add({ type: 'moreAsked' });
  }

  protected turn(page: number): void {
    this.bloc.add({ type: 'pageTurned', page });
  }

  protected open(workId: string): void {
    this.bloc.add({ type: 'runPicked', workId });
  }

  protected openForm(): void {
    this.bloc.add({ type: 'formOpened', requestId: crypto.randomUUID() });
  }

  protected closeForm(): void {
    this.bloc.add({ type: 'formClosed' });
  }

  protected choose(workflowId: string): void {
    this.bloc.add({ type: 'workflowChosen', workflowId });
  }

  protected start(e: Event): void {
    e.preventDefault();
  }

  protected submit(revision: string, agent: string, archives: string, sets: string): void {
    this.bloc.add({ type: 'submitted', draft: { revision, agent, archives, sets } });
  }
}
