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
  linkedSignal,
  resource,
  signal,
  untracked,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api } from '../api/generated/api';
import {
  createWork,
  listAgents,
  listRuns,
  listWork,
  listWorkflows,
} from '../api/generated/functions';
import { WorkItemDto } from '../api/generated/models';
import { LiveService } from '../core/live';
import { relativeTime } from '../settings/format';
import { LiveScope } from '../ui/live-scope';
import { SegPill } from '../ui/seg-pill';
import { pageCount } from '../settings/admin-model';
import { rowsPerSecond, runDurationMs } from './run-stats';
import { duration, WorkStatus } from './status';

/** Runs shown at first, and added by each "Show more". */
const RUNS_STEP = 200;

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
  // Closing or reloading the page while a run is being started would drop the request.
  host: { '(window:beforeunload)': 'holdWhileStarting($event)' },
  imports: [RouterLink, WorkStatus, SegPill, LiveScope],
  template: `
    <div class="head">
      <div>
        <h2>Runs</h2>
        <p class="muted sub">
          Work for the agents. The list follows changes live.
          <span class="scope-wrap"><app-live-scope /></span>
        </p>
      </div>
      @if (!formOpen()) {
        <button class="btn primary" (click)="openForm()">New run</button>
      }
    </div>

    @if (formOpen()) {
      <section class="panel form fade-in">
        <div class="panel-head">
          <h2>New run</h2>
          <button class="btn ghost small" (click)="formOpen.set(false)">Close</button>
        </div>
        <form (submit)="start($event)" class="fields">
          <label>
            <span>Workflow</span>
            <select
              class="input"
              [class.data]="wfChoice()"
              required
              [value]="wfChoice()"
              (change)="wfChoice.set($any($event.target).value)"
            >
              <option value="" disabled>Pick a workflow</option>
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
            <span>Agent</span>
            <select class="input" #agent>
              <option value="">Any agent that runs this workflow</option>
              @for (a of agents.value() ?? []; track a.id) {
                <option [value]="a.id" [disabled]="a.disabled">
                  {{ a.displayName ?? a.id
                  }}{{ a.disabled ? ' (disabled)' : a.online ? '' : ' (offline)' }}
                </option>
              }
            </select>
          </label>
          <label class="wide">
            <span>Archives <em class="faint">one path per line, as the agent sees it</em></span>
            <textarea
              class="input mono"
              rows="4"
              #archives
              required
              placeholder="D:\\in\\T-012_20261130.zip"
            ></textarea>
          </label>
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
          <div class="error-box" style="margin: 16px">The run history could not be loaded.</div>
        } @else if (past.hasValue()) {
          <table class="table">
            <thead>
              <tr>
                <th>Run</th>
                <th>Workflow</th>
                <th>Agent</th>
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
                  <td data-label="Run" class="mono">{{ r.runId.slice(-8) }}</td>
                  <td data-label="Workflow" class="mono">{{ r.workflowId }}</td>
                  <td data-label="Agent" class="mono muted">{{ r.agentId }}</td>
                  <td data-label="Status">{{ r.status }}</td>
                  <td data-label="Rows" class="mono">{{ r.rowCount }}</td>
                  <td data-label="Rows/s" class="mono faint">{{ perSecond(r.rowCount, ms) }}</td>
                  <td data-label="Started" class="mono faint">{{ ago(r.firstEventAt) }}</td>
                  <td data-label="Took" class="mono faint">{{ ms === null ? '—' : tookMs(ms) }}</td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="8" class="muted none">No runs yet.</td>
                </tr>
              }
            </tbody>
          </table>
          <div class="pager">
            <span class="faint">{{ past.value().total }} runs</span>
            <span class="grow"></span>
            <button class="btn small" [disabled]="page() <= 1" (click)="page.set(page() - 1)">
              Newer
            </button>
            <span class="faint">{{ page() }} / {{ pages() }}</span>
            <button class="btn small" [disabled]="page() >= pages()" (click)="page.set(page() + 1)">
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
                <th>Run</th>
                <th>Workflow</th>
                <th>Archives</th>
                <th>Agent</th>
                <th>State</th>
                <th>By</th>
                <th>Started</th>
                <th>Took</th>
              </tr>
            </thead>
            <tbody>
              @for (w of items(); track w.workId) {
                <tr
                  class="clickable"
                  [routerLink]="['/settings/runs', w.workId]"
                  tabindex="0"
                  (keydown.enter)="open(w.workId)"
                >
                  <td data-label="Run" class="mono">{{ w.workId.slice(-8) }}</td>
                  <td data-label="Workflow">
                    <span class="mono">{{ w.workflowId }}</span>&ngsp;
                    <span class="faint mono">{{
                      w.revision == null ? 'latest' : 'r' + w.revision
                    }}</span>
                  </td>
                  <td data-label="Archives" class="mono">{{ w.archives.length }}</td>
                  <td data-label="Agent" class="mono muted">
                    {{ w.claimedBy ?? w.targetAgentId ?? 'any' }}
                  </td>
                  <td data-label="State"><app-work-status [work]="w" /></td>
                  <td data-label="By" class="mono muted">{{ w.requestedBy }}</td>
                  <td data-label="Started" class="mono faint">{{ ago(w.createdAt) }}</td>
                  <td data-label="Took" class="mono faint">{{ took(w) }}</td>
                </tr>
              } @empty {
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
              <button class="btn" (click)="size.set(size() + RUNS_STEP)">
                Show more ({{ hidden() }} older)
              </button>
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
      font-size: 12.5px;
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
      font-size: 12.5px;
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
        font-size: 11px;
        color: var(--fg-3);
      }
      td.none {
        grid-column: 1 / -1;
      }
    }
  `,
})
export class RunsPage {
  readonly status = input<string>();
  /** `history`: every run the server has, paged, instead of the live work list. */
  readonly view = input<string>();

  private readonly api = inject(Api);
  private readonly router = inject(Router);
  private readonly live = inject(LiveService);
  protected readonly filters = FILTERS;
  protected readonly RUNS_STEP = RUNS_STEP;
  protected readonly ago = relativeTime;

  /** How many runs to load: one more step each time "Show more" is pressed, back to one step per filter. */
  protected readonly size = linkedSignal<string | undefined, number>({
    source: () => this.status(),
    computation: () => RUNS_STEP,
  });

  protected readonly list = resource({
    params: () => ({ status: this.status(), size: this.size() }),
    loader: ({ params }) =>
      this.api.invoke(listWork, { Status: params.status, PageSize: params.size }),
  });

  protected readonly history = computed(() => this.view() === 'history');
  protected readonly page = signal(1);
  protected readonly past = resource({
    params: () => (this.history() ? { page: this.page() } : undefined),
    loader: ({ params }) => this.api.invoke(listRuns, { Page: params.page, PageSize: 25 }),
  });
  protected readonly pages = computed(() =>
    this.past.hasValue() ? pageCount(this.past.value().total, 25) : 1,
  );
  protected readonly runMs = runDurationMs;

  protected perSecond(rows: number | string, ms: number | null): string {
    const v = rowsPerSecond(Number(rows), ms);
    return v === null ? '—' : Math.round(v).toLocaleString();
  }

  protected tookMs(ms: number): string {
    const from = new Date(0).toISOString();
    return duration(from, new Date(ms).toISOString());
  }

  /** Runs the server has that are not shown yet. */
  protected readonly hidden = computed(() =>
    this.list.hasValue() ? Math.max(0, Number(this.list.value().total) - this.size()) : 0,
  );

  /** The loaded list with live changes applied: changed items replace theirs, new ones go on top. */
  private readonly changes = signal(new Map<string, WorkItemDto>());
  protected readonly items = computed(() => {
    const base = this.list.hasValue() ? this.list.value().items : [];
    const changed = this.changes();
    const status = this.status();
    const merged = base.map((w) => changed.get(w.workId) ?? w);
    const fresh = [...changed.values()].filter((w) => !base.some((b) => b.workId === w.workId));
    return [...fresh.sort((a, b) => b.createdAt.localeCompare(a.createdAt)), ...merged].filter(
      (w) => !status || w.status === status,
    );
  });

  // The ticking "Took" column of running work.
  private readonly tick = signal(Date.now());

  protected readonly formOpen = signal(false);
  protected readonly wfChoice = signal('');
  protected readonly starting = signal(false);

  /** Asks the browser to confirm leaving while a run is still being sent to the server. */
  protected holdWhileStarting(e: BeforeUnloadEvent): void {
    if (this.starting()) e.preventDefault();
  }
  protected readonly formError = signal<string | null>(null);
  private requestId = '';

  protected readonly workflows = resource({
    params: () => (this.formOpen() ? true : undefined),
    loader: () => this.api.invoke(listWorkflows, { PageSize: 500 }).then((p) => p.items),
  });
  protected readonly agents = resource({
    params: () => (this.formOpen() ? true : undefined),
    loader: () => this.api.invoke(listAgents),
  });

  constructor() {
    effect(() => {
      const w = this.live.work();
      if (w) untracked(() => this.changes.update((m) => new Map(m).set(w.workId, w)));
    });
    effect(() => {
      this.list.value();
      untracked(() => this.changes.set(new Map()));
    });
    const t = setInterval(() => this.tick.set(Date.now()), 1000);
    inject(DestroyRef).onDestroy(() => clearInterval(t));
  }

  protected took(w: WorkItemDto): string {
    this.tick();
    return w.claimedAt ? duration(w.claimedAt, w.finishedAt) : '—';
  }

  protected setView(v: string): void {
    this.page.set(1);
    void this.router.navigate([], {
      queryParams: { view: v || null },
      queryParamsHandling: 'merge',
    });
  }

  protected setStatus(id: string): void {
    void this.router.navigate([], { queryParams: { status: id || null } });
  }

  protected open(workId: string): void {
    void this.router.navigate(['/settings/runs', workId]);
  }

  protected openForm(): void {
    // One id per form: pressing Start twice (or a retried request) creates the work only once.
    this.requestId = crypto.randomUUID();
    this.formError.set(null);
    this.formOpen.set(true);
  }

  protected start(e: Event): void {
    e.preventDefault();
  }

  protected async submit(
    rev: string,
    agent: string,
    archivesText: string,
    setsText: string,
  ): Promise<void> {
    const archives = lines(archivesText);
    const sets = lines(setsText);
    if (!this.wfChoice()) return this.formError.set('Pick a workflow.');
    if (archives.length === 0) return this.formError.set('Give at least one archive.');
    if (rev && !/^\d+$/.test(rev))
      return this.formError.set('The revision is a number, or empty for the latest.');
    const bad = sets.find((s) => !/^[A-Za-z0-9_.[\]-]+=/.test(s));
    if (bad) return this.formError.set(`"${bad.split('=')[0]}" is not NAME=value.`);
    this.starting.set(true);
    this.formError.set(null);
    try {
      const w = await this.api.invoke(createWork, {
        body: {
          workflowId: this.wfChoice(),
          revision: rev ? Number(rev) : null,
          archives,
          sets: sets.length ? sets : null,
          targetAgentId: agent || null,
          requestId: this.requestId,
        },
      });
      void this.router.navigate(['/settings/runs', w.workId]);
    } catch (err) {
      const status = (err as HttpErrorResponse).status;
      this.formError.set(
        status === 403
          ? 'Starting runs needs the operator role.'
          : status === 400
            ? 'The run was refused: ' + problemText((err as HttpErrorResponse).error)
            : 'The run could not be started.',
      );
    } finally {
      this.starting.set(false);
    }
  }
}

function lines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

function problemText(error: unknown): string {
  const e = error as { errors?: Record<string, string[]>; detail?: string; title?: string } | null;
  if (e?.errors)
    return Object.entries(e.errors)
      .map(([k, v]) => `${k}: ${v.join(', ')}`)
      .join('; ');
  return e?.detail ?? e?.title ?? 'invalid';
}
