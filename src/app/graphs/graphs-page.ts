// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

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
import { Router } from '@angular/router';
import { formatRange } from '../charts/format';
import { ChartData, TimeChart, TimeRange } from '../charts/time-chart';
import { seriesToken, seriesVar } from '../charts/palette';
import { DataService } from '../core/data';
import { LiveService } from '../core/live';
import { LiveScope } from '../ui/live-scope';
import { SegPill } from '../ui/seg-pill';
import { CategoryPanel } from './category-panel';
import { RowDrawer } from './row-drawer';
import { RowsTable } from './rows-table';
import {
  activeTab,
  categoryParam,
  collectWorkflowIds,
  DAILY_FROM,
  DAY,
  dailyChart,
  dateParam,
  histogramChart,
  isoParam,
  latestWindow,
  listTerminals,
  mergeHistograms,
  parseCategory,
  parseWorkflows,
  PRESETS,
  resolveRange,
  TABS,
  toggleWorkflow,
  widthLabel,
} from './view';

interface Ranked {
  label: string;
  total: number;
  share: number;
  color: string;
}

const numberFormat = new Intl.NumberFormat();

/**
 * The drill-down. Everything on screen follows the URL (workflow, terminal, time range, open row),
 * so the browser's back button steps back up a level and every view can be shared as a link.
 *
 * Long ranges come from the summaries (one number per terminal and day); shorter ones from the row
 * histogram (a few hundred buckets). Neither ever sends the rows themselves to the chart.
 */
@Component({
  selector: 'app-graphs-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TimeChart, RowsTable, RowDrawer, SegPill, LiveScope, CategoryPanel],
  template: `
    <div class="head">
      <h1>Matches</h1>
      <p class="muted sub">
        {{ rangeText() }}
        @if (followsNow()) {
          <button
            class="live"
            [class.on]="isLive()"
            [attr.data-state]="live.state()"
            (click)="toggleLive()"
            [title]="
              isLive()
                ? 'Live: refreshes when runs finish and every 30 s. Click to pause.'
                : 'Paused. Click to follow new data.'
            "
          >
            <app-live-scope [active]="isLive()" [colorToken]="liveScopeToken()" />{{
              isLive() ? 'Live' : 'Paused'
            }}
            @if (isLive() && updatedAt(); as u) {
              <span class="faint data">· {{ u }}</span>
            }
          </button>
        }
      </p>
    </div>

    <div class="filter-bar" role="search" aria-label="Filters">
      <div class="controls">
        <select
          class="input"
          [class.data]="selectedWorkflows().length === 1"
          aria-label="Workflow"
          (change)="setWorkflow($any($event.target).value)"
        >
          <option value="" [selected]="selectedWorkflows().length === 0">All workflows</option>
          @if (selectedWorkflows().length > 1) {
            <option [value]="wf()" selected>{{ selectedWorkflows().length }} workflows</option>
          }
          @for (w of allWorkflowIds(); track w) {
            <option [value]="w" [selected]="singleWorkflow() === w">{{ w }}</option>
          }
        </select>
        <input
          class="input mono terminal"
          list="terminal-list"
          placeholder="All terminals"
          aria-label="Terminal"
          [value]="t() ?? ''"
          (change)="setTerminal($any($event.target).value.trim() || undefined)"
        />
        <datalist id="terminal-list">
          @for (term of knownTerminals(); track term) {
            <option [value]="term"></option>
          }
        </datalist>
        <div class="seg" appSegPill role="group" aria-label="Time range">
          @for (p of presets; track p.id) {
            <button [class.on]="!zoomed() && preset() === p.id" (click)="setPreset(p.id)">
              {{ p.id }}
            </button>
          }
          <button
            [class.on]="zoomed()"
            [attr.aria-expanded]="datesOpen()"
            (click)="datesOpen.set(!datesOpen())"
          >
            Custom
          </button>
        </div>
        @if (datesOpen()) {
          <div class="dates fade-in" role="group" aria-label="Custom UTC date range">
            <input
              type="date"
              class="input date mono"
              aria-label="From date (UTC)"
              [value]="fromDate()"
              (change)="setDateRange($any($event.target).value, toDate())"
            />
            <span class="faint">–</span>
            <input
              type="date"
              class="input date mono"
              aria-label="To date (UTC)"
              [value]="toDate()"
              (change)="setDateRange(fromDate(), $any($event.target).value)"
            />
          </div>
        }
        <input
          class="input search"
          type="search"
          placeholder="Search rows…"
          aria-label="Search rows by text"
          [value]="q() ?? ''"
          (input)="onSearch($any($event.target).value)"
        />
        <button class="btn" [disabled]="!filtered()" (click)="reset()">Reset</button>
      </div>

      @if (selectedWorkflows().length || t() || zoomed() || category() || q()) {
        <div class="crumbs fade-in">
          @for (w of selectedWorkflows(); track w) {
            <span class="chip"
              ><span class="chip-dot" [style.background]="workflowVar(w)"></span>Workflow
              <b>{{ w }}</b><button [attr.aria-label]="'Hide ' + w" (click)="toggleWf(w)">
                ×
              </button></span
            >
          }
          @if (t(); as term) {
            <span class="chip"
              >Terminal <b>{{ term }}</b><button
                aria-label="Remove terminal filter"
                (click)="setTerminal(undefined)"
              >
                ×
              </button></span
            >
          }
          @if (category(); as c) {
            <span class="chip"
              >Category <b>{{ c.name }}</b>
              @if (c.value) {
                <span class="mono cat-value" [title]="c.value">{{ c.value }}</span>
              }
              <button aria-label="Remove category filter" (click)="setCategory(undefined)">
                ×
              </button></span
            >
          }
          @if (q(); as text) {
            <span class="chip"
              >Row search <span class="mono cat-value" [title]="text">{{ text }}</span><button
                aria-label="Remove row search"
                (click)="setSearch('')"
              >
                ×
              </button></span
            >
          }
          @if (zoomed()) {
            <span class="chip mono"
              >{{ rangeText()
              }}<button aria-label="Reset time range" (click)="setPreset(preset())">×</button></span
            >
          }
        </div>
      }
    </div>

    <section class="stats" aria-label="Headline numbers">
      <div class="stat">
        <span class="label">Matches</span>
        <span class="value">{{ fmt(total()) }}</span>
        <span class="hint">{{ rangeText() }}</span>
      </div>
      <div class="stat">
        <span class="label">Terminals</span>
        <span class="value">{{ terminalsWithMatches() ?? '—' }}</span>
        <span class="hint">with matches</span>
      </div>
      <div class="stat">
        <span class="label">Peak per {{ bucketLabel() }}</span>
        <span class="value">{{ fmt(peak().value) }}</span>
        <span class="hint mono">{{ peak().at ?? '—' }}</span>
      </div>
    </section>

    <section class="panel chart-panel">
      <div class="panel-head">
        <h2>Over time</h2>
        <div class="controls">
          <span class="faint hint drill-hint">Click a bar to drill in · drag to zoom</span>
          <div class="seg" role="group" aria-label="Zoom and move">
            <button aria-label="Move earlier" title="Move earlier" (click)="pan(-1)">‹</button>
            <button
              aria-label="Zoom out"
              title="Zoom out"
              [disabled]="!canZoomOut()"
              (click)="zoomOut()"
            >
              −
            </button>
            <button
              aria-label="Zoom in"
              title="Zoom in"
              [disabled]="!canZoomIn()"
              (click)="zoomIn()"
            >
              +
            </button>
            <button
              aria-label="Move later"
              title="Move later"
              [disabled]="followsNow()"
              (click)="pan(1)"
            >
              ›
            </button>
          </div>
          <div class="seg" appSegPill role="group" aria-label="Y-axis scale">
            <button [class.on]="!logScale()" (click)="setScale('linear')">Linear</button>
            <button [class.on]="logScale()" (click)="setScale('log')">Log</button>
          </div>
        </div>
      </div>
      <div class="chart-body">
        @if (error(); as e) {
          <div class="error-box">{{ e }}</div>
        } @else if (chart(); as c) {
          <app-time-chart
            [data]="c"
            [height]="260"
            [scale]="logScale() ? 'log' : 'linear'"
            (bucketClick)="drill($event)"
            (rangeSelect)="zoom($event)"
          />
          <div class="legend">
            @for (id of legendWorkflows(); track id) {
              <button
                class="item data"
                [class.off]="!isWorkflowActive(id)"
                (click)="toggleWf(id)"
                [title]="
                  isWorkflowActive(id)
                    ? 'Click to hide ' + id + ' from the graph'
                    : 'Click to add ' + id + ' to the graph'
                "
              >
                <span class="dot" [style.background]="workflowVar(id)"></span>{{ id }}
              </button>
            }
            @if (hasOtherSeries()) {
              <span class="item muted"
                ><span class="dot" style="background: var(--s-other)"></span>Other</span
              >
            }
          </div>
        } @else {
          <div class="skeleton" style="height: 260px"></div>
        }
      </div>
    </section>

    <div class="seg tabs" appSegPill role="tablist" aria-label="Details">
      @for (item of tabs(); track item.id) {
        <button
          role="tab"
          [class.on]="shownTab() === item.id"
          [attr.aria-selected]="shownTab() === item.id"
          (click)="setTab(item.id)"
        >
          {{ item.label }}
        </button>
      }
    </div>

    @if (shownTab() === 'terminals') {
      <section class="panel terminals">
        <div class="panel-head">
          <h2>Terminals <span class="faint hint">by matches</span></h2>
          <input
            class="input small mono"
            type="search"
            placeholder="Find a terminal…"
            aria-label="Find a terminal"
            [value]="terminalQuery()"
            (input)="terminalQuery.set($any($event.target).value)"
          />
        </div>
        <ol class="rank">
          @for (r of terminalList().items; track r.label) {
            <li>
              <button (click)="setTerminal(r.label)" [disabled]="r.label === 'Other' || !!t()">
                <span class="name">{{ r.label }}</span>
                <span class="mono num">{{ fmt(r.total) }}</span>
                <span class="bar"
                  ><span [style.width.%]="r.share * 100" [style.background]="r.color"></span
                ></span>
              </button>
            </li>
          } @empty {
            @if (terminalsLoading()) {
              @for (i of [1, 2, 3, 4, 5, 6]; track i) {
                <li class="skeleton" style="height: 34px; margin: 6px 16px"></li>
              }
            } @else {
              <li class="muted none">
                {{ terminalQuery() ? 'No listed terminal matches.' : 'No matches in this range.' }}
              </li>
            }
          }
        </ol>
        @if (terminalList().expandable || hasOtherTerminals()) {
          <div class="more">
            @if (terminalList().expandable) {
              <button class="btn small" (click)="allTerminals.set(!allTerminals())">
                @if (allTerminals()) {
                  Show top <span class="data">10</span>
                } @else {
                  Show all <span class="data">{{ ranked().length }}</span>
                }
              </button>
            }
            @if (hasOtherTerminals()) {
              <span class="faint hint">Under 3 days, only the biggest terminals are listed.</span>
            }
          </div>
        }
      </section>
    }

    <app-category-panel
      [workflows]="selectedWorkflows()"
      [range]="range()"
      [daily]="daily()"
      [category]="category()"
      [terminalFiltered]="!!t()"
      [scale]="logScale() ? 'log' : 'linear'"
      [shown]="shownTab() === 'categories'"
      (available)="hasCategories.set($event)"
      (pick)="setCategory($event.name, $event.value)"
      (drill)="drill($event)"
      (zoom)="zoom($event)"
    />

    <div [hidden]="shownTab() !== 'rows'">
      @if (selectedWorkflows().length > 1) {
        <p class="muted note">
          Rows come from all workflows: they can be filtered by only one workflow at a time.
        </p>
      }
      <app-rows-table
        [workflow]="singleWorkflow()"
        [terminal]="t()"
        [from]="range().from"
        [to]="range().to"
        [text]="q()?.trim() ?? ''"
        [selected]="row()"
        [attrs]="rowAttrs()"
        (open)="openRow($event)"
      />
    </div>

    @if (row(); as id) {
      <app-row-drawer
        [rowId]="id"
        (closed)="openRow(undefined)"
        (showTerminal)="setTerminal($event)"
      />
    }
  `,
  styles: `
    .head {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
    }
    .sub {
      margin: 0;
      font-family: var(--ub-mono);
      font-size: 12.5px;
    }
    .live {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 24px;
      margin-left: 10px;
      padding: 0 10px;
      border: 1px solid var(--line);
      border-radius: 999px;
      background: var(--surface);
      font-family: var(--ub-font);
      font-size: 12px;
      color: var(--fg-2);
      cursor: pointer;
    }
    .controls {
      display: flex;
      gap: 8px;
      align-items: center;
      flex-wrap: wrap;
    }
    .filter-bar {
      position: sticky;
      top: 56px;
      z-index: 9;
      margin: 6px -4px 0;
      padding: 8px 4px;
      background: var(--bg);
    }
    .terminal {
      width: 140px;
    }
    .search {
      flex: 1 1 180px;
    }
    .dates {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .input.date {
      width: auto;
      padding: 0 8px;
      font-size: 12px;
    }
    .crumbs {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      margin-top: 8px;
    }
    .crumbs b {
      font-weight: 500;
    }
    /* Headline numbers: one card each, like an AI number tile. */
    .stats {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 16px;
      margin: 8px 0 16px;
    }
    .stat {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
      padding: 12px 16px 14px;
      border: 1px solid var(--line);
      border-radius: var(--r-lg);
      background: var(--surface);
      box-shadow: var(--shadow-card);
    }
    .label {
      color: var(--fg-2);
      font-size: 12px;
      font-weight: 500;
    }
    .value {
      font-size: 28px;
      font-weight: 500;
      line-height: 1.2;
      letter-spacing: -0.02em;
      font-variant-numeric: tabular-nums;
    }
    .stat .hint {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .hint {
      font-size: 12px;
      font-weight: 400;
      color: var(--fg-3);
    }
    .tabs {
      margin-top: 16px;
    }
    .terminals {
      margin-top: 16px;
    }
    .terminals .rank {
      max-height: none;
    }
    .none {
      padding: 10px 16px;
    }
    .more {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
      padding: 10px 16px;
      border-top: 1px solid var(--line);
    }
    .note {
      margin: 12px 0 0;
      font-size: 12.5px;
    }
    .chip-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
    }
    .chart-body {
      padding: 12px 16px 14px;
    }
    .legend .item.off {
      text-decoration: line-through;
    }
    .cat-value {
      max-width: 280px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    @media (max-width: 640px) {
      .filter-bar {
        position: static;
      }
      .stats {
        gap: 8px;
      }
      .stat {
        padding: 10px 12px;
      }
      .stat .hint {
        display: none;
      }
      .value {
        font-size: 17px;
      }
      .drill-hint {
        display: none;
      }
    }
  `,
})
export class GraphsPage {
  // Bound from the URL's query parameters.
  readonly wf = input<string>();
  readonly t = input<string>();
  readonly from = input<string>();
  readonly to = input<string>();
  readonly range_ = input<string>(undefined, { alias: 'range' });
  readonly row = input<string>();
  readonly cat = input<string>();
  readonly scale = input<string>();
  readonly q = input<string>();
  readonly tab = input<string>();

  /** Set by the Categories panel: the shown workflows count categories, or one is picked. */
  protected readonly hasCategories = signal(false);
  protected readonly tabs = computed(() =>
    TABS.filter((x) => x.id !== 'categories' || this.hasCategories()),
  );
  protected readonly shownTab = computed(() => activeTab(this.tab(), this.hasCategories()));

  protected readonly datesOpen = signal(false);
  protected readonly terminalQuery = signal('');
  protected readonly allTerminals = signal(false);
  private searchTimer?: ReturnType<typeof setTimeout>;

  protected readonly logScale = computed(() => this.scale() === 'log');
  /** The category filter: a name narrows the Categories panel; a value also filters the rows. */
  protected readonly category = computed(() => parseCategory(this.cat()));
  /** The rows' attribute filter for a picked category value. */
  protected readonly rowAttrs = computed(() => {
    const c = this.category();
    return c?.value ? { [c.name]: c.value } : undefined;
  });

  private readonly data = inject(DataService);
  private readonly router = inject(Router);
  protected readonly presets = PRESETS;
  protected readonly color = seriesVar;

  /** Now, fixed per navigation, so a view doesn't shift while it loads. */
  private readonly now = signal(Math.floor(Date.now() / 1000));

  protected readonly live = inject(LiveService);
  readonly liveParam = input<string>(undefined, { alias: 'live' });
  /** The view reaches the present, so new data can appear in it. */
  protected readonly followsNow = computed(() => this.range().to >= this.now() - 120);
  protected readonly isLive = computed(() => this.followsNow() && this.liveParam() !== 'off');
  protected readonly updatedAt = signal<string | null>(null);

  protected readonly preset = computed(() => this.range_() ?? '30d');
  protected readonly zoomed = computed(() => !!this.from() && !!this.to());
  protected readonly range = computed(() =>
    resolveRange(this.from(), this.to(), this.preset(), this.now()),
  );
  protected readonly daily = computed(() => this.range().to - this.range().from >= DAILY_FROM);
  protected readonly rangeText = computed(() => formatRange(this.range().from, this.range().to));
  protected readonly fromDate = computed(() => dateParam(this.range().from));
  protected readonly toDate = computed(() =>
    dateParam(Math.max(this.range().from, this.range().to - 1)),
  );

  protected readonly workflows = resource({ loader: () => this.data.workflows() });
  protected readonly allWorkflowIds = computed(() =>
    (this.workflows.value() ?? []).map((w) => w.id).sort((a, b) => a.localeCompare(b)),
  );
  protected readonly selectedWorkflows = computed(() => parseWorkflows(this.wf()));
  protected readonly singleWorkflow = computed(() =>
    this.selectedWorkflows().length === 1 ? this.selectedWorkflows()[0] : undefined,
  );

  /** The workflows on the chart: the picked subset, or all of them, one colored series each. */
  private readonly shownWorkflows = computed(() => {
    const sel = this.selectedWorkflows();
    if (sel.length) return sel;
    return this.workflows.hasValue() ? this.allWorkflowIds() : undefined;
  });

  /** All known workflows (configured, selected, or seen in the histogram), in stable sorted order. */
  private readonly knownWorkflowIds = computed(() =>
    collectWorkflowIds(
      this.allWorkflowIds(),
      this.selectedWorkflows(),
      !this.daily() && this.histogram.hasValue()
        ? this.histogram
            .value()
            .series.map((s) => s.key)
            .filter((k): k is string => !!k)
        : [],
    ),
  );

  /** Stable color token per workflow so hiding/adding a workflow never shifts other workflows' colors. */
  private workflowToken(id: string): string {
    const all = this.knownWorkflowIds();
    const idx = all.indexOf(id);
    return seriesToken(idx >= 0 ? idx : 0, Math.max(2, all.length));
  }

  protected workflowVar(id: string): string {
    return `var(${this.workflowToken(id)})`;
  }

  protected isWorkflowActive(id: string): boolean {
    const sel = this.selectedWorkflows();
    return sel.length === 0 || sel.includes(id);
  }

  protected readonly legendWorkflows = computed(() => this.knownWorkflowIds());

  protected readonly hasOtherSeries = computed(
    () => this.chart()?.series.some((s) => s.other) ?? false,
  );

  /** Per workflow and day, from the summaries (long ranges). */
  private readonly totals = resource({
    params: () => {
      const wfs = this.shownWorkflows();
      return this.daily() && wfs
        ? { wfs, t: this.t(), v: this.data.version(), ...this.range() }
        : undefined;
    },
    loader: ({ params }) =>
      Promise.all(
        params.wfs.map(async (wf) => ({
          label: wf,
          totals: await this.data.totals({
            Workflow: wf,
            Terminal: params.t,
            From: isoParam(params.from),
            To: isoParam(params.to),
            By: 'day',
          }),
        })),
      ),
  });

  /** Per terminal, from the summaries (long ranges), for the side list. */
  private readonly terminalTotals = resource({
    params: () =>
      this.daily()
        ? { wfs: this.selectedWorkflows(), t: this.t(), v: this.data.version(), ...this.range() }
        : undefined,
    loader: async ({ params }) => {
      if (params.wfs.length <= 1) {
        return this.data.totals({
          Workflow: params.wfs[0],
          Terminal: params.t,
          From: isoParam(params.from),
          To: isoParam(params.to),
          By: 'terminal',
        });
      }
      const lists = await Promise.all(
        params.wfs.map((wf) =>
          this.data.totals({
            Workflow: wf,
            Terminal: params.t,
            From: isoParam(params.from),
            To: isoParam(params.to),
            By: 'terminal',
          }),
        ),
      );
      const byTerminal = new Map<string, number>();
      for (const list of lists) {
        for (const r of list) {
          const key = r.terminal ?? '';
          byTerminal.set(key, (byTerminal.get(key) ?? 0) + Number(r.matched));
        }
      }
      return Array.from(byTerminal, ([terminal, matched]) => ({ terminal, matched, runs: 0 }));
    },
  });

  /** Per bucket and workflow, from the rows (short ranges). */
  private readonly histogram = resource({
    params: () =>
      this.daily()
        ? undefined
        : { wfs: this.selectedWorkflows(), t: this.t(), v: this.data.version(), ...this.range() },
    loader: async ({ params }) => {
      const base = {
        Terminal: params.t,
        From: isoParam(params.from),
        To: isoParam(params.to),
        Buckets: bucketsFor(window.innerWidth),
      };
      if (params.wfs.length === 0) {
        return this.data.histogram({ ...base, By: 'workflow', MaxSeries: 8 });
      }
      const parts = await Promise.all(
        params.wfs.map(async (wf) => ({
          label: wf,
          histogram: await this.data.histogram({ ...base, Workflow: wf, By: '', MaxSeries: 1 }),
        })),
      );
      return mergeHistograms(parts);
    },
  });

  /** Every terminal's total for the side list (short ranges): the histogram can only hold a few series. */
  private readonly ranking = resource({
    params: () =>
      this.daily()
        ? undefined
        : { wfs: this.selectedWorkflows(), t: this.t(), v: this.data.version(), ...this.range() },
    loader: async ({ params }) => {
      const base = {
        Terminal: params.t,
        From: isoParam(params.from),
        To: isoParam(params.to),
        Buckets: 1,
        By: 'terminal' as const,
        MaxSeries: 20,
      };
      if (params.wfs.length <= 1) {
        return this.data.histogram({ ...base, Workflow: params.wfs[0] });
      }
      const parts = await Promise.all(
        params.wfs.map((wf) => this.data.histogram({ ...base, Workflow: wf })),
      );
      const totals = new Map<string | null, number>();
      for (const h of parts) {
        for (const s of h.series) {
          totals.set(s.key, (totals.get(s.key) ?? 0) + s.total);
        }
      }
      const series = Array.from(totals, ([key, total]) => ({
        key,
        total,
        counts: new Float64Array([total]),
      }));
      return {
        x: parts[0].x,
        bucketSeconds: parts[0].bucketSeconds,
        total: series.reduce((a, s) => a + s.total, 0),
        series,
      };
    },
  });

  protected readonly error = computed(() => {
    const e = this.daily() ? this.totals.error() : this.histogram.error();
    return e
      ? 'The data could not be loaded. ' + ((e as { message?: string }).message ?? '')
      : null;
  });

  private readonly freshChart = computed<ChartData | undefined>(() => {
    let c: ChartData | undefined;
    if (this.daily()) {
      c = this.totals.hasValue() ? dailyChart(this.totals.value(), this.range()) : undefined;
    } else {
      c = this.histogram.hasValue() ? histogramChart(this.histogram.value()) : undefined;
    }
    if (!c) return undefined;
    return {
      ...c,
      series: c.series.map((s) =>
        s.other ? s : { ...s, colorToken: this.workflowToken(s.label) },
      ),
    };
  });

  /** Keep the previous chart visible while the next view loads so toggling workflows never flashes a skeleton or unmounts the legend. */
  protected readonly chart = linkedSignal<ChartData | undefined, ChartData | undefined>({
    source: this.freshChart,
    computation: (next, prev) => next ?? prev?.value,
  });

  protected readonly total = computed(() => {
    const c = this.chart();
    return c ? c.series.reduce((sum, s) => sum + s.counts.reduce((a, b) => a + b, 0), 0) : null;
  });

  protected readonly ranked = computed<Ranked[]>(() => {
    let list: { label: string; total: number }[] = [];
    if (this.daily() && this.terminalTotals.hasValue()) {
      list = this.terminalTotals
        .value()
        .map((r) => ({ label: r.terminal ?? '', total: Number(r.matched) }));
    } else if (!this.daily() && this.ranking.hasValue()) {
      list = this.ranking.value().series.map((s) => ({ label: s.key ?? 'Other', total: s.total }));
    }
    // Biggest first; "Other" (terminals past the histogram's series limit) always last.
    list = list
      .filter((x) => x.total > 0)
      .sort(
        (a, b) =>
          Number(a.label === 'Other') - Number(b.label === 'Other') ||
          b.total - a.total ||
          a.label.localeCompare(b.label),
      );
    const max = Math.max(1, ...list.map((x) => x.total));
    return list.map((x) => ({
      ...x,
      share: x.total / max,
      color: x.label === 'Other' ? 'var(--s-other)' : 'var(--fg)',
    }));
  });

  protected readonly terminalList = computed(() =>
    listTerminals(this.ranked(), this.terminalQuery(), this.allTerminals()),
  );
  protected readonly hasOtherTerminals = computed(() =>
    this.ranked().some((r) => r.label === 'Other'),
  );
  protected readonly terminalsLoading = computed(() =>
    this.daily() ? this.terminalTotals.isLoading() : this.ranking.isLoading(),
  );

  protected readonly knownTerminals = computed(() =>
    this.ranked()
      .map((r) => r.label)
      .filter((l) => l && l !== 'Other'),
  );

  /** With "Other" in the list (the histogram's series limit), the count is a lower bound. */
  protected readonly terminalsWithMatches = computed(() => {
    const list = this.ranked();
    if (!list.length) return null;
    const named = list.filter((r) => r.label !== 'Other').length;
    return named === list.length ? numberFormat.format(named) : `${named}+`;
  });

  protected readonly peak = computed(() => {
    const c = this.chart();
    if (!c) return { value: null, at: null };
    let best = -1;
    let at = 0;
    for (let i = 0; i < c.x.length; i++) {
      let sum = 0;
      for (const s of c.series) sum += s.counts[i];
      if (sum > best) {
        best = sum;
        at = i;
      }
    }
    return { value: best, at: best > 0 ? formatRange(c.x[at], c.x[at] + c.bucketSeconds) : null };
  });

  protected readonly bucketLabel = computed(() => {
    if (this.daily()) return 'day';
    return this.histogram.hasValue() ? widthLabel(this.histogram.value().bucketSeconds) : '…';
  });

  protected fmt(n: number | null): string {
    return n === null ? '—' : numberFormat.format(n);
  }

  constructor() {
    // Refresh when a run finishes, and every 30 s for data that arrives without a work item (cycles).
    let seen = this.live.finished();
    effect(() => {
      const n = this.live.finished();
      if (n !== seen && untracked(() => this.isLive())) untracked(() => this.refresh());
      seen = n;
    });
    const timer = setInterval(() => {
      if (this.isLive() && document.visibilityState === 'visible') this.refresh();
    }, 30_000);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      clearTimeout(this.searchTimer);
    });
    effect(() => {
      if (this.isLive()) untracked(() => this.stamp());
    });
    // When a preset ending now has no data (e.g. historical logs), jump once to the latest available data.
    let jumpedKey = '';
    effect(() => {
      const zoomed = this.zoomed();
      const fresh = this.freshChart();
      const total = this.total();
      const wf = this.wf() ?? '';
      const preset = this.preset();
      // The component stays alive when the logo or Reset clears the URL, so forget the last jump once
      // the view leaves the preset. Otherwise returning to the same empty preset would never jump again.
      if (zoomed) {
        jumpedKey = '';
        return;
      }
      if (!fresh || total !== 0) return;
      const key = `${wf}|${preset}`;
      if (jumpedKey === key) return;
      jumpedKey = key;
      const presetSec = PRESETS.find((p) => p.id === preset)?.seconds ?? 30 * DAY;
      const wfs = parseWorkflows(wf);
      const req =
        wfs.length <= 1
          ? this.data.totals({ Workflow: wfs[0], By: 'day' })
          : Promise.all(wfs.map((id) => this.data.totals({ Workflow: id, By: 'day' }))).then((a) =>
              a.flat(),
            );
      void req
        .then((rows) => {
          if (this.zoomed() || (this.wf() ?? '') !== wf) return;
          const win = latestWindow(rows, presetSec);
          if (win) {
            this.navigate({ from: isoParam(win.from), to: isoParam(win.to), row: null });
          }
        })
        .catch(() => {});
    });
  }

  /** Read the view again: a preset slides to now; a fixed range is read again as it is. */
  private refresh(): void {
    if (!this.zoomed()) this.now.set(Math.floor(Date.now() / 1000));
    this.data.invalidate();
    this.stamp();
  }

  private stamp(): void {
    this.updatedAt.set(
      new Date().toLocaleTimeString(undefined, {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hourCycle: 'h23',
        timeZone: 'UTC',
      }),
    );
  }

  protected toggleLive(): void {
    this.navigate({ live: this.isLive() ? 'off' : null });
    if (!this.isLive()) this.refresh();
  }

  /** Anything picked beyond the default view. */
  protected readonly filtered = computed(
    () =>
      !!(
        this.wf() ||
        this.t() ||
        this.zoomed() ||
        this.row() ||
        this.range_() ||
        this.cat() ||
        this.q()
      ),
  );

  /** Workflow series token of the latest SSE event, used to tint the live oscilloscope ripple. */
  protected readonly liveScopeToken = computed(() => {
    const wf = this.live.work()?.workflowId;
    return wf ? this.workflowToken(wf) : null;
  });

  /** Back to the default view: all workflows, the last 30 days. Kept in history, so Back undoes it. */
  protected reset(): void {
    clearTimeout(this.searchTimer);
    this.datesOpen.set(false);
    this.terminalQuery.set('');
    this.allTerminals.set(false);
    this.now.set(Math.floor(Date.now() / 1000));
    void this.router.navigate([], { queryParams: {} });
  }

  protected setScale(s: 'linear' | 'log'): void {
    this.navigate({ scale: s === 'log' ? 'log' : null });
  }

  protected setWorkflow(wf: string): void {
    this.navigate({ wf: wf || null, from: null, to: null, row: null });
  }

  /** Toggles one workflow on or off in the graph without losing the current time range. */
  protected toggleWf(id: string): void {
    const next = toggleWorkflow(this.selectedWorkflows(), this.knownWorkflowIds(), id);
    this.navigate({ wf: next ? next.join(',') : null, row: null });
  }

  protected setTerminal(t: string | undefined): void {
    if (t === 'Other') return;
    // A picked terminal leads to its rows.
    this.navigate({ t: t ?? null, row: null, ...(t ? { tab: 'rows' } : {}) });
  }

  protected setTab(id: string): void {
    this.navigate({ tab: id === 'terminals' ? null : id });
  }

  /** Searches once typing pauses. */
  protected onSearch(text: string): void {
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.setSearch(text), 250);
  }

  /** The text only narrows the rows, so searching opens them. */
  protected setSearch(text: string): void {
    clearTimeout(this.searchTimer);
    // Not trimmed: the box shows this value, and must not lose the space before the next word.
    const q = text.trim() ? text : null;
    void this.router.navigate([], {
      queryParams: { q, row: null, ...(q ? { tab: 'rows' } : {}) },
      queryParamsHandling: 'merge',
      // A new search is one history step; further typing changes it in place.
      replaceUrl: !!this.q(),
    });
  }

  protected setPreset(id: string): void {
    this.datesOpen.set(false);
    this.now.set(Math.floor(Date.now() / 1000));
    this.navigate({ range: id === '30d' ? null : id, from: null, to: null, row: null });
  }

  protected setDateRange(fromDay: string, toDay: string): void {
    const f = Date.parse(`${fromDay}T00:00:00Z`) / 1000;
    const t = Date.parse(`${toDay}T00:00:00Z`) / 1000;
    if (Number.isNaN(f) || Number.isNaN(t)) return;
    const start = Math.min(f, t);
    const end = Math.max(f, t) + DAY;
    this.navigate({ from: isoParam(start), to: isoParam(end), row: null });
  }

  /** One level down: the clicked bucket becomes the range. A day opens its hours; an hour its minutes. */
  protected drill(r: TimeRange): void {
    if (r.to - r.from <= 1) return;
    this.zoom(r);
  }

  protected zoom(r: TimeRange): void {
    const from = Math.max(r.from, this.range().from);
    const to = Math.min(r.to, this.range().to);
    if (to - from < 1) return;
    this.navigate({ from: isoParam(from), to: isoParam(to), row: null });
  }

  /** Zooming in stops at a few minutes, the finest the chart shows in detail. */
  protected readonly canZoomIn = computed(() => this.range().to - this.range().from > 3 * 60);
  /** Zooming out stops at the widest preset. */
  protected readonly canZoomOut = computed(() => this.zoomed() || this.preset() !== '90d');

  /** Step in: the range a third as wide, around the same middle. */
  protected zoomIn(): void {
    const { from, to } = this.range();
    const third = (to - from) / 3;
    this.zoom({ from: Math.floor(from + third), to: Math.ceil(to - third) });
  }

  /** Slide the range half its width earlier (-1) or later (1), keeping its width. It stops at now. */
  protected pan(dir: -1 | 1): void {
    const { from, to } = this.range();
    const width = to - from;
    const now = Math.floor(Date.now() / 1000);
    let next = to + dir * Math.round(width / 2);
    if (next > now) next = now;
    this.navigate({ from: isoParam(next - width), to: isoParam(next), row: null });
  }

  /** Back up: the range three times as wide, around the same middle. */
  protected zoomOut(): void {
    const { from, to } = this.range();
    const width = to - from;
    const mid = (from + to) / 2;
    const now = Math.floor(Date.now() / 1000);
    let next = { from: Math.floor(mid - width * 1.5), to: Math.ceil(mid + width * 1.5) };
    if (next.to > now) next = { from: next.from - (next.to - now), to: now };
    if (next.to >= now - DAY && next.to - next.from >= 90 * DAY) {
      this.setPreset('90d');
      return;
    }
    this.navigate({ from: isoParam(next.from), to: isoParam(next.to), row: null });
  }

  protected setCategory(name: string | undefined, value?: string): void {
    this.navigate({
      cat: name ? categoryParam(name, value) : null,
      row: null,
      // A picked value leads to its rows.
      ...(value ? { tab: 'rows' } : {}),
    });
  }

  protected openRow(id: string | undefined): void {
    this.navigate({ row: id ?? null });
  }

  private navigate(queryParams: Record<string, string | null>): void {
    void this.router.navigate([], { queryParams, queryParamsHandling: 'merge' });
  }
}

/** About one bucket per 6 pixels of chart. */
function bucketsFor(viewport: number): number {
  return Math.max(48, Math.min(400, Math.round((viewport - 420) / 6)));
}
