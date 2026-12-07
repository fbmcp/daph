// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  resource,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { compact } from '../charts/format';
import { DataService } from '../core/data';
import { WorkflowPicker } from '../ui/workflow-picker';
import { DataClock, last24hName } from '../core/data-clock';
import { Kiosk } from '../core/kiosk';
import { BASELINE_DAYS, Thresholds, thresholdsOf } from '../overview/attention';
import {
  buildFleet,
  cellText,
  changeText,
  dailyByTerminal,
  FleetCell,
  FleetState,
  filterCells,
  fleetSummary,
  lastSeenByTerminal,
  sinceText,
} from './fleet-model';
import { FleetSpark } from './fleet-spark';

const DAY_MS = 86_400_000;
const STATE_NAME: Record<FleetState, string> = {
  alert: 'Unusual',
  watch: 'Watch',
  quiet: 'Gone quiet',
  normal: 'As usual',
};
const RECENT_EVENTS = 10;

/** One terminal on the page: its cell plus the days and last event that the overview shows. */
interface FleetRow extends FleetCell {
  days: number[];
  lastTs: string | null;
}

/**
 * Every terminal against its own usual day. The terminals that need a look come first as cards; all of them
 * follow as a table (or colored tiles). Clicking one opens its detail with the latest events.
 */
@Component({
  selector: 'app-fleet-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, FleetSpark, WorkflowPicker],
  host: { '(document:keydown.escape)': 'picked.set(null)' },
  template: `
    <header class="head">
      <div>
        <h1>Fleet</h1>
        @if (!kiosk.active()) {
          <p class="muted sub">
            Each terminal against its own usual day: {{ windowName() }}, compared with the average
            of the {{ baselineDays }} days before.
          </p>
        }
      </div>
      @if (!kiosk.active()) {
        <div class="controls">
          <label class="pick">
            <span class="faint">Find</span>
            <input
              class="input"
              type="search"
              placeholder="Terminal or workflow"
              aria-label="Find a terminal or workflow"
              [value]="query()"
              (input)="query.set($any($event.target).value)"
            />
          </label>
          <div class="pick">
            <span class="faint">Workflows</span>
            <app-workflow-picker
              [workflows]="workflowIds()"
              [selected]="pickedWfs()"
              (selectedChange)="pickedWfs.set($event)"
            />
          </div>
        </div>
      }
    </header>

    @if (fleet.error()) {
      <div class="error-box">The fleet could not be loaded.</div>
    } @else if (!fleet.hasValue()) {
      <div class="skeleton" style="height: 120px; margin-bottom: 14px"></div>
      <div class="skeleton" style="height: 320px"></div>
    } @else {
      <section class="stats" aria-label="Summary">
        @for (s of states; track s) {
          <button
            class="stat"
            [attr.data-state]="s"
            [class.on]="stateFilter() === s"
            [class.zero]="!summary()[s]"
            [attr.aria-pressed]="stateFilter() === s"
            [disabled]="kiosk.active()"
            (click)="toggleState(s)"
          >
            <span class="stat-label"
              ><i class="swatch" [attr.data-state]="s"></i>{{ names[s] }}</span
            >
            <b class="data stat-value">{{ summary()[s] }}</b>
            <span class="faint stat-sub">{{ share(summary()[s]) }} of {{ summary().total }}</span>
          </button>
        }
        <div class="stat events">
          <span class="stat-label">Events, latest 24 h</span>
          <b class="data stat-value">{{ fmt(totals().count) }}</b>
          <span class="faint stat-sub"
            >usual {{ fmt(totals().usual) }} · {{ change(totals()) }}</span
          >
        </div>
      </section>

      @if (stateFilter() || query()) {
        <p class="filtering muted">
          Showing {{ shown().length }} of {{ rows().length }} terminals
          <button class="btn small ghost" (click)="clearFilters()">Show all</button>
        </p>
      }

      @if (attention().length) {
        <section class="attention" aria-label="Needs a look">
          <div class="section-head">
            <h2>Needs a look</h2>
            <span class="faint hint">{{ terminals(attention().length) }}, worst first</span>
          </div>
          <div class="cards">
            @for (c of attention(); track c.terminal) {
              <button
                class="card"
                [attr.data-state]="c.state"
                [class.on]="picked()?.terminal === c.terminal"
                (click)="pick(c)"
              >
                <span class="card-top">
                  <b class="mono term">{{ c.terminal }}</b>
                  <span class="badge" [attr.data-state]="c.state">{{ names[c.state] }}</span>
                </span>
                <span class="reason">{{ reason(c) }}</span>
                <span class="nums">
                  <span
                    ><b class="data">{{ fmt(c.count) }}</b> <span class="faint">24 h</span></span
                  >
                  <span
                    ><b class="data">{{ fmt(c.usual) }}</b> <span class="faint">usual</span></span
                  >
                  <span class="delta" [attr.data-state]="c.state">{{ change(c) }}</span>
                </span>
                <app-fleet-spark
                  [days]="c.days"
                  [now]="c.count"
                  [usual]="c.usual"
                  [state]="c.state"
                />
                <span class="card-foot faint">
                  <span>Last event {{ since(c.lastTs) }}</span>
                  @if (c.workflow) {
                    <span class="mono">{{ c.workflow }}</span>
                  }
                </span>
              </button>
            }
          </div>
        </section>
      } @else if (!stateFilter() && !query() && rows().length) {
        <section class="panel all-good">
          <i class="swatch big" data-state="normal"></i>
          Every terminal is within its usual day. Nothing needs a look.
        </section>
      }

      <section class="panel all">
        <div class="panel-head">
          <h2>{{ stateFilter() ? names[stateFilter()!] : 'All terminals' }}</h2>
          <span class="faint hint">{{ terminals(shown().length) }}</span>
          @if (!kiosk.active()) {
            <div class="seg layout" role="group" aria-label="Layout">
              <button [class.on]="!tiles()" (click)="tiles.set(false)">Table</button>
              <button [class.on]="tiles()" (click)="tiles.set(true)">Tiles</button>
            </div>
          }
        </div>
        @if (!shown().length) {
          <p class="muted empty">
            {{ rows().length ? 'No terminals match.' : 'No terminals have sent data yet.' }}
          </p>
        } @else if (tiles() || kiosk.active()) {
          <div class="tiles">
            @for (c of shown(); track c.terminal) {
              <button
                class="tile"
                [attr.data-state]="c.state"
                [class.on]="picked()?.terminal === c.terminal"
                [title]="text(c)"
                [attr.aria-label]="text(c)"
                (click)="pick(c)"
              >
                <span class="mono tile-id">{{ c.terminal }}</span>
                <span class="data tile-n">{{ fmt(c.count) }}</span>
              </button>
            }
          </div>
        } @else {
          <table class="table">
            <thead>
              <tr>
                <th>Terminal</th>
                <th>Status</th>
                <th class="num">Events, 24 h</th>
                <th class="num">Usual day</th>
                <th class="num">Change</th>
                <th class="spark-col">Last {{ baselineDays }} days</th>
                <th>Last event</th>
                <th>Workflow</th>
              </tr>
            </thead>
            <tbody>
              @for (c of shown(); track c.terminal) {
                <tr
                  class="clickable"
                  [attr.data-state]="c.state"
                  [class.on]="picked()?.terminal === c.terminal"
                  (click)="pick(c)"
                >
                  <td class="mono term">{{ c.terminal }}</td>
                  <td>
                    <span class="badge" [attr.data-state]="c.state">{{ names[c.state] }}</span>
                  </td>
                  <td class="num data">{{ fmt(c.count) }}</td>
                  <td class="num data faint">{{ fmt(c.usual) }}</td>
                  <td class="num delta" [attr.data-state]="c.state">{{ change(c) }}</td>
                  <td class="spark-col">
                    <app-fleet-spark
                      [days]="c.days"
                      [now]="c.count"
                      [usual]="c.usual"
                      [state]="c.state"
                    />
                  </td>
                  <td class="faint nowrap">{{ since(c.lastTs) }}</td>
                  <td class="mono faint">{{ c.workflow ?? '' }}</td>
                </tr>
              }
            </tbody>
          </table>
        }
      </section>
    }

    @if (picked(); as c) {
      <div class="scrim fade-in" (click)="picked.set(null)"></div>
      <aside class="drawer" role="dialog" aria-modal="true" [attr.aria-label]="c.terminal">
        <div class="drawer-head">
          <span class="swatch big" [attr.data-state]="c.state"></span>
          <h2 class="mono">{{ c.terminal }}</h2>
          <span class="badge" [attr.data-state]="c.state">{{ names[c.state] }}</span>
          <button class="btn small ghost close" (click)="picked.set(null)" aria-label="Close">
            ×
          </button>
        </div>
        <p class="drawer-reason">{{ reason(c) }}</p>
        <div class="drawer-nums">
          <div>
            <span class="faint">Events, 24 h</span><b class="data">{{ fmt(c.count) }}</b>
          </div>
          <div>
            <span class="faint">Usual day</span><b class="data">{{ fmt(c.usual) }}</b>
          </div>
          <div>
            <span class="faint">Change</span
            ><b class="data delta" [attr.data-state]="c.state">{{ change(c) }}</b>
          </div>
          <div>
            <span class="faint">Last event</span><b>{{ since(c.lastTs) }}</b>
          </div>
        </div>
        <div class="drawer-spark">
          <span class="faint">Last {{ baselineDays }} days, then {{ windowName() }}</span>
          <app-fleet-spark
            [days]="c.days"
            [now]="c.count"
            [usual]="c.usual"
            [state]="c.state"
            style="height: 56px"
          />
        </div>
        <div class="recent">
          <div class="recent-head">
            <h3>Latest events</h3>
            <a
              class="btn small"
              [routerLink]="['/explore']"
              [queryParams]="{ t: c.terminal, wf: c.workflow || workflow() || null, range: '24h' }"
              >Open in Explore</a
            >
          </div>
          @if (recent.error()) {
            <p class="muted">The events could not be loaded.</p>
          } @else if (!recent.hasValue()) {
            <div class="skeleton" style="height: 160px"></div>
          } @else if (!recent.value().length) {
            <p class="muted">No events in {{ windowName() }}.</p>
          } @else {
            <ol class="event-list">
              @for (r of recent.value(); track r.id) {
                <li>
                  <span class="ev-meta faint">
                    <span class="data">{{ time(r.ts ?? r.receivedAt) }}</span>
                    <span class="mono">{{ r.workflow }}</span>
                    @if (r.rule) {
                      <span class="mono">· {{ r.rule }}</span>
                    }
                  </span>
                  <span class="mono ev-raw">{{ r.raw }}</span>
                </li>
              }
            </ol>
          }
        </div>
      </aside>
    }
  `,
  styles: `
    .head {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
      margin-bottom: 16px;
    }
    .sub {
      margin: 4px 0 0;
      max-width: 64ch;
    }
    .controls {
      display: flex;
      align-items: flex-end;
      gap: 12px;
      flex-wrap: wrap;
    }
    .pick {
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 12.5px;
    }
    .pick input {
      width: 200px;
    }

    /* Colors per state, used by every piece below. */
    [data-state='alert'] {
      --state: var(--danger);
    }
    [data-state='watch'] {
      --state: var(--warn);
    }
    [data-state='quiet'] {
      --state: var(--fg-3);
    }
    [data-state='normal'] {
      --state: var(--ok);
    }

    .swatch {
      display: inline-block;
      width: 10px;
      height: 10px;
      border-radius: 3px;
      background: var(--state);
      flex: none;
    }
    .swatch[data-state='quiet'] {
      background: transparent;
      border: 1px dashed var(--fg-3);
    }
    .swatch.big {
      width: 14px;
      height: 14px;
    }

    .stats {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      gap: 10px;
      margin-bottom: 18px;
    }
    .stat {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 2px;
      padding: 12px 14px;
      border: 1px solid var(--line);
      border-radius: var(--r-lg);
      background: var(--surface);
      box-shadow: var(--shadow-card);
      color: var(--fg);
      font: inherit;
      text-align: left;
      transition:
        border-color var(--t-fast) var(--ease),
        box-shadow var(--t-fast) var(--ease);
    }
    button.stat {
      cursor: pointer;
    }
    button.stat:disabled {
      cursor: default;
    }
    button.stat:hover:not(:disabled),
    .stat.on {
      border-color: var(--state);
      box-shadow: 0 0 0 1px var(--state);
    }
    .stat[data-state='alert'],
    .stat[data-state='watch'] {
      background: color-mix(in srgb, var(--state) 6%, var(--surface));
    }
    .stats .stat.zero {
      background: var(--surface);
    }
    .stats .stat.zero .stat-value {
      color: var(--fg-3);
    }
    .stat-label {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12.5px;
      color: var(--fg-2);
    }
    .stat-value {
      font-size: 26px;
      line-height: 1.15;
      font-weight: 600;
    }
    .stat[data-state='alert'] .stat-value,
    .stat[data-state='watch'] .stat-value {
      color: var(--state);
    }
    .stat-sub {
      font-size: 12px;
    }

    .filtering {
      display: flex;
      align-items: center;
      gap: 10px;
      margin: -6px 0 14px;
      font-size: 13px;
    }

    .section-head {
      display: flex;
      align-items: baseline;
      gap: 10px;
      margin-bottom: 10px;
    }
    .section-head h2 {
      margin: 0;
      font-size: 15px;
    }
    .hint {
      font-size: 12.5px;
    }
    .attention {
      margin-bottom: 18px;
    }
    .cards {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
      gap: 10px;
    }
    .card {
      display: flex;
      flex-direction: column;
      gap: 8px;
      padding: 12px 14px 12px 16px;
      border: 1px solid var(--line);
      border-left: 4px solid var(--state);
      border-radius: var(--r-lg);
      background: color-mix(in srgb, var(--state) 5%, var(--surface));
      box-shadow: var(--shadow-card);
      color: var(--fg);
      font: inherit;
      text-align: left;
      cursor: pointer;
      transition:
        transform var(--t-fast) var(--ease),
        box-shadow var(--t-fast) var(--ease);
    }
    .card[data-state='quiet'] {
      border-left-style: dashed;
      background: var(--surface);
    }
    .card:hover,
    .card.on {
      box-shadow:
        0 0 0 1px var(--state),
        var(--shadow-pop);
      transform: translateY(-1px);
    }
    .card-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .term {
      font-size: 14px;
    }
    .reason {
      font-size: 12.5px;
      color: var(--fg-2);
      min-height: 2.6em;
    }
    .nums {
      display: flex;
      align-items: baseline;
      gap: 14px;
      font-size: 13px;
    }
    .nums > span {
      display: inline-flex;
      align-items: baseline;
      gap: 4px;
    }
    .nums b {
      font-size: 16px;
    }
    .nums .delta {
      margin-left: auto;
    }
    .card-foot {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      font-size: 12px;
    }

    .badge {
      display: inline-flex;
      align-items: center;
      height: 20px;
      padding: 0 8px;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 500;
      white-space: nowrap;
      color: var(--state);
      background: color-mix(in srgb, var(--state) 14%, transparent);
    }
    .badge[data-state='alert'] {
      color: #fff;
      background: var(--danger);
    }
    .badge[data-state='quiet'] {
      color: var(--fg-2);
      background: transparent;
      border: 1px dashed var(--fg-3);
    }
    .badge[data-state='normal'] {
      color: var(--fg-3);
      background: var(--hover);
    }
    .delta {
      font-weight: 600;
      font-variant-numeric: tabular-nums;
    }
    .delta[data-state='alert'],
    .delta[data-state='watch'] {
      color: var(--state);
    }
    .delta[data-state='quiet'] {
      color: var(--fg-2);
    }
    .delta[data-state='normal'] {
      color: var(--fg-2);
      font-weight: 400;
    }

    .all-good {
      display: flex;
      align-items: center;
      gap: 10px;
      padding: 14px 16px;
      margin-bottom: 18px;
      color: var(--fg-2);
    }
    .all {
      margin-bottom: 14px;
    }
    .all .panel-head {
      gap: 10px;
    }
    .layout {
      margin-left: auto;
    }
    .empty {
      padding: 14px 16px;
    }
    .num {
      text-align: right;
    }
    .nowrap {
      white-space: nowrap;
    }
    .spark-col {
      width: 150px;
      min-width: 110px;
    }
    tr[data-state='alert'] td {
      background: color-mix(in srgb, var(--danger) 6%, transparent);
    }
    tr[data-state='watch'] td {
      background: color-mix(in srgb, var(--warn) 6%, transparent);
    }
    tr[data-state] td:first-child {
      box-shadow: inset 3px 0 0 var(--state);
    }
    tr[data-state='normal'] td:first-child {
      box-shadow: none;
    }
    tr.on td {
      background: var(--hover);
    }

    .tiles {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(84px, 1fr));
      gap: 6px;
      padding: 14px 16px 16px;
    }
    .tile {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 1px;
      height: 52px;
      padding: 0 6px;
      border: 1px solid var(--line-strong);
      border-radius: var(--r-sm);
      background: var(--surface);
      color: var(--fg-2);
      font: inherit;
      cursor: pointer;
      transition: box-shadow var(--t-fast) var(--ease);
    }
    .tile-id {
      font-size: 11.5px;
    }
    .tile-n {
      font-size: 12px;
      opacity: 0.8;
    }
    .tile:hover,
    .tile.on {
      box-shadow: 0 0 0 2px var(--fg);
      color: var(--fg);
    }
    .tile[data-state='alert'] {
      background: color-mix(in srgb, var(--danger) 82%, var(--bg));
      border-color: var(--danger);
      color: #fff;
    }
    .tile[data-state='watch'] {
      background: color-mix(in srgb, var(--warn) 45%, var(--bg));
      border-color: var(--warn);
      color: var(--fg);
    }
    .tile[data-state='quiet'] {
      border-style: dashed;
      background: transparent;
      color: var(--fg-3);
    }

    .scrim {
      position: fixed;
      inset: 0;
      z-index: 40;
      background: rgb(0 0 0 / 0.25);
    }
    .drawer {
      position: fixed;
      top: 0;
      right: 0;
      bottom: 0;
      z-index: 41;
      display: flex;
      flex-direction: column;
      gap: 14px;
      width: min(460px, 100vw);
      padding: 18px 20px;
      overflow-y: auto;
      background: var(--surface);
      border-left: 1px solid var(--line);
      box-shadow: var(--shadow-pop);
      animation: slide-in var(--t-med) var(--ease);
    }
    @keyframes slide-in {
      from {
        transform: translateX(24px);
        opacity: 0;
      }
    }
    .drawer-head {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .drawer-head h2 {
      margin: 0;
      font-size: 18px;
    }
    .close {
      margin-left: auto;
      font-size: 18px;
    }
    .drawer-reason {
      margin: 0;
      color: var(--fg-2);
      font-size: 13.5px;
    }
    .drawer-nums {
      display: grid;
      grid-template-columns: repeat(2, 1fr);
      gap: 10px;
    }
    .drawer-nums div {
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: 10px 12px;
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      font-size: 12px;
    }
    .drawer-nums b {
      font-size: 18px;
    }
    .drawer-spark {
      display: flex;
      flex-direction: column;
      gap: 6px;
      font-size: 12px;
    }
    .recent-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 8px;
    }
    .recent-head h3 {
      margin: 0;
      font-size: 14px;
    }
    .event-list {
      list-style: none;
      margin: 0;
      padding: 0;
      border-top: 1px solid var(--line);
    }
    .event-list li {
      display: flex;
      flex-direction: column;
      gap: 3px;
      padding: 8px 0;
      border-bottom: 1px solid var(--line);
    }
    .ev-meta {
      display: flex;
      gap: 8px;
      font-size: 11.5px;
    }
    .ev-raw {
      font-size: 12px;
      color: var(--fg-2);
      overflow: hidden;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow-wrap: anywhere;
    }

    @media (max-width: 640px) {
      .pick input {
        width: 100%;
      }
      .controls,
      .pick {
        width: 100%;
      }
      .stat-value {
        font-size: 22px;
      }
    }
  `,
})
export class FleetPage {
  private readonly data = inject(DataService);
  private readonly clock = inject(DataClock);
  protected readonly kiosk = inject(Kiosk);

  protected readonly baselineDays = BASELINE_DAYS;
  /** "the last 24 hours", or "the 24 hours up to 31 Dec 2025" for older data. */
  protected readonly windowName = computed(() => {
    const now = Math.floor(Date.now() / 1000);
    return last24hName(this.clock.at(now), now);
  });
  protected readonly states: FleetState[] = ['alert', 'watch', 'quiet', 'normal'];
  protected readonly names = STATE_NAME;
  protected readonly text = cellText;
  protected readonly change = changeText;
  protected readonly since = (ts: string | null) => sinceText(ts);

  /** The picked workflows; empty for all. */
  protected readonly pickedWfs = signal<string[]>([]);
  /** The same as a URL value: comma-separated, empty for all. */
  protected readonly workflow = computed(() => this.pickedWfs().join(','));
  protected readonly query = signal('');
  protected readonly stateFilter = signal<FleetState | null>(null);
  protected readonly tiles = signal(false);
  protected readonly picked = signal<FleetRow | null>(null);

  protected readonly workflows = resource({ loader: () => this.data.workflows() });
  protected readonly workflowIds = computed(() =>
    (this.workflows.value() ?? []).map((w) => w.id).sort((a, b) => a.localeCompare(b)),
  );

  protected readonly fleet = resource({
    // Counted back from the newest data: the real time while data comes in, else where the data ends.
    params: () => ({ wfs: this.pickedWfs(), v: this.data.version(), at: this.clock.at() }),
    loader: async ({ params }) => {
      const now = Math.floor((params.at * 1000) / 60_000) * 60_000;
      const today = Math.floor(now / DAY_MS) * DAY_MS;
      const firstDay = today - BASELINE_DAYS * DAY_MS;
      const wfs = params.wfs;
      const [now24, baseline, overview, known] = await Promise.all([
        this.data.totalsOf(
          {
            By: 'workflow,terminal',
            From: new Date(now - DAY_MS).toISOString(),
            To: new Date(now).toISOString(),
          },
          wfs,
        ),
        // By day as well, for the sparklines; buildFleet adds the days up.
        this.data.totalsOf(
          {
            By: 'workflow,terminal,day',
            From: new Date(firstDay).toISOString(),
            To: new Date(today).toISOString(),
          },
          wfs,
        ),
        // Only the thresholds are read from it, per workflow: one workflow's, or everyone's.
        this.data.overview({ workflow: wfs.length === 1 ? wfs[0] : undefined }),
        this.data.totalsOf({ By: 'terminal' }, wfs),
      ]);
      const thresholds: Record<string, Thresholds> = Object.fromEntries(
        overview.workflows.map((w) => [w.workflow, thresholdsOf(w.thresholds)]),
      );
      const daily = dailyByTerminal(baseline, firstDay, BASELINE_DAYS);
      const lastSeen = lastSeenByTerminal([...known, ...now24]);
      return buildFleet(now24, baseline, BASELINE_DAYS, thresholds, known).map((c): FleetRow => ({
        ...c,
        days: daily.get(c.terminal) ?? new Array<number>(BASELINE_DAYS).fill(0),
        lastTs: lastSeen.get(c.terminal) ?? null,
      }));
    },
  });

  /** The latest events of the picked terminal, for its detail. */
  protected readonly recent = resource({
    params: () => {
      const c = this.picked();
      return c
        ? {
            t: c.terminal,
            wf: this.workflow() || undefined,
            v: this.data.version(),
            at: this.clock.at(),
          }
        : undefined;
    },
    loader: async ({ params }) => {
      const now = params.at * 1000;
      const page = await this.data.rows({
        Terminal: params.t,
        Workflow: params.wf,
        From: new Date(now - DAY_MS).toISOString(),
        To: new Date(now).toISOString(),
        Page: 1,
        PageSize: RECENT_EVENTS,
      });
      return page.items;
    },
  });

  protected readonly rows = computed(() => (this.fleet.hasValue() ? this.fleet.value() : []));
  protected readonly summary = computed(() => fleetSummary(this.rows()));
  protected readonly shown = computed(
    () => filterCells(this.rows(), this.stateFilter(), this.query()) as FleetRow[],
  );
  protected readonly attention = computed(() => this.shown().filter((c) => c.state !== 'normal'));
  protected readonly totals = computed(() =>
    this.rows().reduce((s, c) => ({ count: s.count + c.count, usual: s.usual + c.usual }), {
      count: 0,
      usual: 0,
    }),
  );

  constructor() {
    // A wall screen keeps itself current: read again every minute in TV mode.
    effect((onCleanup) => {
      if (!this.kiosk.active()) return;
      const timer = setInterval(() => this.data.invalidate(), 60_000);
      onCleanup(() => clearInterval(timer));
    });
  }

  protected pick(c: FleetRow): void {
    this.picked.set(this.picked()?.terminal === c.terminal ? null : c);
  }

  protected toggleState(s: FleetState): void {
    this.stateFilter.set(this.stateFilter() === s ? null : s);
  }

  protected clearFilters(): void {
    this.stateFilter.set(null);
    this.query.set('');
  }

  /** The reason without the terminal name in front, for places that already show the name. */
  protected reason(c: FleetCell): string {
    return cellText(c).slice(c.terminal.length + 2);
  }

  protected terminals(n: number): string {
    return n === 1 ? '1 terminal' : `${n} terminals`;
  }

  protected share(n: number): string {
    const total = this.summary().total;
    return total ? `${Math.round((n / total) * 100)}%` : '0%';
  }

  protected fmt(v: number): string {
    return v >= 10_000 ? compact(Math.round(v)) : Math.round(v).toLocaleString('en-US');
  }

  protected time(ts: string | null): string {
    const t = ts ? new Date(ts) : null;
    return t && Number.isFinite(t.getTime())
      ? t.toLocaleString(undefined, {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          second: '2-digit',
          hourCycle: 'h23',
        })
      : '—';
  }
}
