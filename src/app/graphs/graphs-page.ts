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
import { ValueChart } from '../charts/value-chart';
import { seriesToken, seriesVar } from '../charts/palette';
import { DataService } from '../core/data';
import { LiveService } from '../core/live';
import { NavHistory } from '../core/nav-history';
import { DrillStrata, StrataLayer } from '../ui/drill-strata';
import { LiveScope } from '../ui/live-scope';
import { SegPill } from '../ui/seg-pill';
import { TiltSheen } from '../ui/tilt-sheen';
import { CategoryPanel } from './category-panel';
import { RowDrawer } from './row-drawer';
import { RowsTable } from './rows-table';
import {
  categoryParam,
  collectWorkflowIds,
  DAILY_FROM,
  DAY,
  dailyChart,
  dateParam,
  histogramChart,
  isoParam,
  latestWindow,
  mergeHistograms,
  mergeSeries,
  parseCategory,
  parseWorkflows,
  PRESETS,
  resolveRange,
  toggleWorkflow,
  widthLabel,
} from './view';

interface Ranked {
  label: string;
  total: number;
  share: number;
  color: string;
}

/** A chartable numeric attribute of the shown workflows, with the workflows that have it (empty: all). */
interface AttrOption {
  name: string;
  count: number;
  min: number;
  max: number;
  workflows: string[];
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
  imports: [
    TimeChart,
    ValueChart,
    RowsTable,
    RowDrawer,
    SegPill,
    TiltSheen,
    DrillStrata,
    LiveScope,
    CategoryPanel,
  ],
  template: `
    <div class="head">
      <div>
        <div class="title-row">
          <h1>Matches</h1>
          <app-drill-strata [layers]="strataLayers()" (selectLayer)="jumpStrata($event)" />
        </div>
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
                <span class="faint">· {{ u }}</span>
              }
            </button>
          }
        </p>
      </div>
      <div class="controls">
        <div class="seg nav" role="group" aria-label="View history">
          <button
            [disabled]="!history.canBack()"
            (click)="history.back()"
            title="Back"
            aria-label="Back"
          >
            <svg
              viewBox="0 0 24 24"
              width="15"
              height="15"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
            >
              <path d="M15 18l-6-6 6-6" />
            </svg>
          </button>
          <button
            [disabled]="!history.canForward()"
            (click)="history.forward()"
            title="Forward"
            aria-label="Forward"
          >
            <svg
              viewBox="0 0 24 24"
              width="15"
              height="15"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
            >
              <path d="M9 6l6 6-6 6" />
            </svg>
          </button>
          <button
            [disabled]="!filtered()"
            (click)="reset()"
            title="Reset: all workflows, 30 days"
            aria-label="Reset"
          >
            <svg
              class="reset-icon"
              [style.transform]="'rotate(' + resetDeg() + 'deg)'"
              viewBox="0 0 24 24"
              width="15"
              height="15"
              fill="none"
              stroke="currentColor"
              stroke-width="1.8"
            >
              <path d="M3 12a9 9 0 1 0 3-6.7" />
              <path d="M3 4v5h5" />
            </svg>
          </button>
        </div>
        <select
          class="input"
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
        <div class="seg" appSegPill role="group" aria-label="Time range">
          @for (p of presets; track p.id) {
            <button [class.on]="!zoomed() && preset() === p.id" (click)="setPreset(p.id)">
              {{ p.id }}
            </button>
          }
        </div>
        <div class="dates" role="group" aria-label="Custom UTC date range">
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
      </div>
    </div>

    @if (selectedWorkflows().length || t() || zoomed() || category()) {
      <div class="crumbs fade-in">
        @for (w of selectedWorkflows(); track w) {
          <span class="chip"
            ><span class="chip-dot" [style.background]="workflowVar(w)"></span>Workflow
            <b>{{ w }}</b><button [attr.aria-label]="'Hide ' + w" (click)="toggleWf(w)">
              ×
            </button></span
          >
        }
        @if (selectedWorkflows().length > 0) {
          <button class="btn ghost small" (click)="setWorkflow('')">All workflows</button>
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
        @if (zoomed()) {
          <span class="chip mono"
            >{{ rangeText()
            }}<button aria-label="Reset time range" (click)="setPreset(preset())">×</button></span
          >
          <button class="btn ghost small" (click)="zoomOut()">Zoom out</button>
        }
      </div>
    }

    <section class="kpis">
      <div class="kpi" appTiltSheen>
        <span class="label">Matches</span>
        <span class="value">{{ fmt(total()) }}</span>
      </div>
      <div class="kpi" appTiltSheen>
        <span class="label">Terminals with matches</span>
        <span class="value">{{ terminalsWithMatches() ?? '—' }}</span>
      </div>
      <div class="kpi" appTiltSheen>
        <span class="label">Peak per {{ bucketLabel() }}</span>
        <span class="value">{{ fmt(peak().value) }}</span>
        @if (peak().at; as at) {
          <span class="hint mono">{{ at }}</span>
        }
      </div>
      <div class="kpi" appTiltSheen>
        <span class="label">Source</span>
        <span class="value small">{{ daily() ? 'Summaries' : 'Row histogram' }}</span>
        <span class="hint">{{
          daily() ? 'per workflow and day' : bucketLabel() + ' buckets'
        }}</span>
      </div>
    </section>

    <div class="grid">
      <section class="panel chart-panel">
        <div class="panel-head">
          <h2>Over time</h2>
          <div class="controls">
            <span class="faint hint">Click a bar to drill in · drag to zoom</span>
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
              [height]="300"
              [scale]="logScale() ? 'log' : 'linear'"
              (bucketClick)="drill($event)"
              (rangeSelect)="zoom($event)"
            />
            <div class="legend">
              @for (id of legendWorkflows(); track id) {
                <button
                  class="item"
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
            <div class="skeleton" style="height: 300px"></div>
          }
        </div>
      </section>

      <section class="panel side">
        <div class="panel-head">
          <h2>Terminals</h2>
          <span class="faint hint">{{ ranked().length ? 'by matches' : '' }}</span>
        </div>
        <ol class="rank">
          @for (r of ranked(); track r.label) {
            <li>
              <button (click)="setTerminal(r.label)" [disabled]="r.label === 'Other' || !!t()">
                <span class="name">{{ r.label }}</span>
                <span class="mono">{{ fmt(r.total) }}</span>
                <span class="bar"
                  ><span [style.width.%]="r.share * 100" [style.background]="r.color"></span
                ></span>
              </button>
            </li>
          } @empty {
            @for (i of [1, 2, 3, 4, 5, 6]; track i) {
              <li class="skeleton" style="height: 34px; margin: 6px 16px"></li>
            }
          }
        </ol>
      </section>
    </div>

    <app-category-panel
      [workflows]="selectedWorkflows()"
      [range]="range()"
      [daily]="daily()"
      [category]="category()"
      [terminalFiltered]="!!t()"
      [scale]="logScale() ? 'log' : 'linear'"
      (pick)="setCategory($event.name, $event.value)"
      (drill)="drill($event)"
      (zoom)="zoom($event)"
    />

    <section class="panel values">
      <div class="panel-head">
        @if (attr(); as a) {
          <h2>
            <span class="mono">{{ a }}</span>
          </h2>
          <div class="value-legend">
            <span><span class="swatch line"></span>Average</span>
            <span><span class="swatch band"></span>Min – max</span>
            <button class="btn ghost small" (click)="setAttr(undefined)">Clear</button>
          </div>
        } @else {
          <div class="values-title">
            <h2>Values</h2>
            <span class="faint hint">Average and min – max over time</span>
          </div>
          @if (discoveredAttrs().length > 0 && !showCustomAttr()) {
            <button type="button" class="btn ghost small" (click)="showCustomAttr.set(true)">
              Custom attribute…
            </button>
          } @else if (attrLists.hasValue() || showCustomAttr()) {
            <form class="pick" (submit)="pickAttr($event, attrInput.value)">
              <input
                #attrInput
                class="input small mono"
                placeholder="e.g. duration_ms"
                aria-label="Numeric attribute to chart"
                pattern="[A-Za-z0-9_.-]{1,128}"
                list="attr-suggestions"
              />
              <datalist id="attr-suggestions">
                @for (opt of discoveredAttrs(); track opt.name) {
                  <option [attr.value]="opt.name"></option>
                }
              </datalist>
              <button class="btn small primary">Chart</button>
              @if (discoveredAttrs().length > 0) {
                <button type="button" class="btn ghost small" (click)="showCustomAttr.set(false)">
                  Cancel
                </button>
              }
            </form>
          }
        }
      </div>

      @if (discoveredAttrs().length > 0) {
        <div class="field-strip" role="group" aria-label="Numeric attributes found in rows">
          @for (opt of discoveredAttrs(); track opt.name) {
            <button
              type="button"
              class="field-pill"
              [class.on]="attr() === opt.name"
              (click)="toggleAttr(opt)"
              [title]="attrTitle(opt)"
            >
              <span class="mono">{{ opt.name }}</span>
              <span class="pill-range mono">{{ formatAttrRange(opt) }}</span>
            </button>
          }
        </div>
      }

      @if (attr()) {
        <div class="chart-body">
          @if (values.error()) {
            <div class="error-box">The values could not be loaded.</div>
          } @else if (values.hasValue()) {
            @if (values.value().total === 0) {
              <p class="muted empty">No numeric values of this attribute in this view.</p>
            } @else {
              <app-value-chart
                [data]="values.value()"
                [label]="attr()!"
                (bucketClick)="drill($event)"
                (rangeSelect)="zoom($event)"
              />
            }
          } @else {
            <div class="skeleton" style="height: 220px"></div>
          }
        </div>
      } @else if (attrLists.hasValue() && discoveredAttrs().length === 0) {
        <p class="muted empty">
          These workflows report no numeric attributes in this range. You can still enter an
          attribute name above.
        </p>
      }
    </section>

    <app-rows-table
      [workflow]="singleWorkflow()"
      [terminal]="t()"
      [from]="range().from"
      [to]="range().to"
      [selected]="row()"
      [workflows]="legendWorkflows()"
      [terminals]="knownTerminals()"
      [attrs]="rowAttrs()"
      (open)="openRow($event)"
    />

    @if (row(); as id) {
      <app-row-drawer
        [rowId]="id"
        (closed)="openRow(undefined)"
        (showTerminal)="setTerminal($event)"
        (chartAttr)="setAttr($event)"
      />
    }
  `,
  styles: `
    .head {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
    }
    .title-row {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
    }
    .sub {
      margin: 4px 0 0;
      font-family: var(--ub-mono);
      font-size: 12.5px;
    }
    .reset-icon {
      transition: transform 500ms cubic-bezier(0.34, 1.45, 0.64, 1);
    }
    .live {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      margin-left: 10px;
      padding: 1px 8px;
      border: 1px solid var(--line-strong);
      border-radius: 999px;
      background: transparent;
      font-family: var(--ub-font);
      font-size: 11.5px;
      color: var(--fg-2);
      cursor: pointer;
    }
    .controls {
      display: flex;
      gap: 8px;
      align-items: center;
      flex-wrap: wrap;
    }
    .dates {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .input.date {
      width: auto;
      height: 32px;
      padding: 0 8px;
      font-size: 12px;
    }
    .seg.nav button {
      display: grid;
      place-items: center;
      width: 30px;
      padding: 0;
    }
    .crumbs {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      margin-top: 16px;
    }
    .crumbs b {
      font-weight: 500;
    }
    .kpis {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 12px;
      margin: 24px 0;
    }
    .kpi {
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: 16px 20px;
      min-width: 0;
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      background: var(--surface);
    }
    .label {
      color: var(--fg-2);
      font-size: 12.5px;
    }
    .value {
      font-size: 30px;
      font-weight: 300;
      letter-spacing: -0.02em;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .value.small {
      font-size: 20px;
      font-weight: 400;
      line-height: 45px;
    }
    .hint {
      font-size: 12px;
      color: var(--fg-3);
    }
    .grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 300px;
      gap: 16px;
      align-items: start;
    }
    .values {
      margin-top: 16px;
    }
    .values h2 {
      display: flex;
      align-items: baseline;
      gap: 8px;
    }
    .value-legend {
      display: flex;
      align-items: center;
      gap: 14px;
      font-size: 12.5px;
      color: var(--fg-2);
    }
    .value-legend > span {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .swatch {
      display: inline-block;
      width: 14px;
    }
    .swatch.line {
      height: 2px;
      background: var(--fg);
    }
    .swatch.band {
      height: 10px;
      border-radius: 2px;
      background: color-mix(in srgb, var(--s1) 22%, transparent);
    }
    .values-title {
      display: flex;
      align-items: baseline;
      gap: 10px;
      flex-wrap: wrap;
    }
    .pick {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-wrap: wrap;
    }
    .pick .input {
      height: 28px;
    }
    .pick input {
      width: 220px;
    }
    .field-strip {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
      padding: 12px 16px;
    }
    .field-strip + .chart-body {
      border-top: 1px solid var(--line);
    }
    .field-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      height: 28px;
      padding: 0 10px;
      border: 1px solid var(--line-strong);
      border-radius: 999px;
      background: var(--surface);
      font-size: 12.5px;
      cursor: pointer;
      transition:
        background var(--t-fast) var(--ease),
        border-color var(--t-fast) var(--ease);
    }
    .field-pill:hover:not(.on) {
      background: var(--hover);
      border-color: var(--fg-3);
    }
    .field-pill.on {
      background: var(--fg);
      border-color: var(--fg);
      color: var(--bg);
    }
    .pill-range {
      font-size: 11px;
      color: var(--fg-3);
    }
    .field-pill.on .pill-range {
      color: color-mix(in srgb, var(--bg) 72%, transparent);
    }
    .empty {
      margin: 0;
      padding: 16px;
    }
    .chip-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
    }
    .chart-body {
      padding: 12px 16px 16px;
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
    @media (max-width: 1080px) {
      .grid {
        grid-template-columns: minmax(0, 1fr);
      }
      .kpis {
        grid-template-columns: repeat(2, minmax(0, 1fr));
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
  readonly attr = input<string>();
  readonly cat = input<string>();
  readonly scale = input<string>();

  protected readonly logScale = computed(() => this.scale() === 'log');
  /** The category filter: a name narrows the Categories panel; a value also filters the rows. */
  protected readonly category = computed(() => parseCategory(this.cat()));
  /** The rows' attribute filter for a picked category value. */
  protected readonly rowAttrs = computed(() => {
    const c = this.category();
    return c?.value ? { [c.name]: c.value } : undefined;
  });

  private readonly data = inject(DataService);
  protected readonly history = inject(NavHistory);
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
  /** The numeric attribute's average and min – max per bucket, about one bucket per 2 pixels. */
  protected readonly values = resource({
    params: () => {
      const attr = this.attr();
      return attr
        ? {
            wfs: this.selectedWorkflows(),
            t: this.t(),
            attr,
            v: this.data.version(),
            ...this.range(),
          }
        : undefined;
    },
    loader: async ({ params }) => {
      const base = {
        Terminal: params.t,
        From: isoParam(params.from),
        To: isoParam(params.to),
        Attr: params.attr,
        Buckets: Math.max(100, Math.min(2000, Math.round((window.innerWidth - 120) / 2))),
      };
      if (params.wfs.length <= 1) {
        return this.data.series({ ...base, Workflow: params.wfs[0] });
      }
      const parts = await Promise.all(
        params.wfs.map((wf) => this.data.series({ ...base, Workflow: wf })),
      );
      return mergeSeries(parts);
    },
  });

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
    inject(DestroyRef).onDestroy(() => clearInterval(timer));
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
    () => !!(this.wf() || this.t() || this.zoomed() || this.row() || this.range_() || this.cat()),
  );

  protected readonly resetDeg = signal(0);

  /** Workflow series token of the latest SSE event, used to tint the live oscilloscope ripple. */
  protected readonly liveScopeToken = computed(() => {
    const wf = this.live.work()?.workflowId;
    return wf ? this.workflowToken(wf) : null;
  });

  /** Isometric 3D strata layers reflecting the current URL drill-down depth. */
  protected readonly strataLayers = computed<readonly StrataLayer[]>(() => {
    const layers: StrataLayer[] = [
      { id: 'overview', label: `${this.preset()} overview`, dot: 'var(--fg)' },
    ];
    if (this.zoomed()) {
      const span = this.range().to - this.range().from;
      if (this.daily()) {
        layers.push({ id: 'range', label: 'Custom range', dot: 'var(--s1)' });
      } else if (span <= 3 * 3600) {
        layers.push({ id: 'day', label: 'Day view', dot: 'var(--s1)' });
        layers.push({ id: 'window', label: `${this.bucketLabel()} buckets`, dot: 'var(--s3)' });
      } else {
        layers.push({ id: 'range', label: `${this.bucketLabel()} buckets`, dot: 'var(--s1)' });
      }
    }
    if (this.row()) {
      layers.push({ id: 'row', label: 'Row detail', dot: 'var(--s2)' });
    }
    return layers;
  });

  protected jumpStrata(id: string): void {
    if (id === 'overview') {
      this.setPreset(this.preset());
    } else if (id === 'day') {
      this.zoomOut();
    } else if (id === 'range' || id === 'window') {
      this.openRow(undefined);
    }
  }

  /** Back to the default view: all workflows, the last 30 days. Kept in history, so Back undoes it. */
  protected reset(): void {
    this.resetDeg.update((d) => d - 360);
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
    this.navigate({ t: t ?? null, row: null });
  }

  protected setPreset(id: string): void {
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
    this.navigate({ cat: name ? categoryParam(name, value) : null, row: null });
  }

  /** The numeric attributes of the shown workflows in this range, from the server's per-minute rollups. */
  private readonly attrLists = resource({
    params: () => ({
      wfs: this.selectedWorkflows(),
      t: this.t(),
      v: this.data.version(),
      ...this.range(),
    }),
    loader: async ({ params }) => {
      const base = { Terminal: params.t, From: isoParam(params.from), To: isoParam(params.to) };
      if (params.wfs.length === 0) {
        return [{ wf: undefined as string | undefined, attrs: await this.data.attrs(base) }];
      }
      return Promise.all(
        params.wfs.map(async (wf) => ({
          wf,
          attrs: await this.data.attrs({ ...base, Workflow: wf }),
        })),
      );
    },
  });

  /** One pill per attribute: counts add up across the shown workflows, the range spans them all. */
  protected readonly discoveredAttrs = computed<AttrOption[]>(() => {
    if (!this.attrLists.hasValue()) return [];
    const found = new Map<string, AttrOption>();
    for (const { wf, attrs } of this.attrLists.value()) {
      for (const a of attrs) {
        const prev = found.get(a.attr);
        if (prev) {
          prev.count += a.count;
          prev.min = Math.min(prev.min, a.min);
          prev.max = Math.max(prev.max, a.max);
          if (wf) prev.workflows.push(wf);
        } else {
          found.set(a.attr, {
            name: a.attr,
            count: a.count,
            min: a.min,
            max: a.max,
            workflows: wf ? [wf] : [],
          });
        }
      }
    }
    return Array.from(found.values()).sort(
      (a, b) => b.count - a.count || a.name.localeCompare(b.name),
    );
  });

  protected readonly showCustomAttr = signal(false);

  protected toggleAttr(opt: AttrOption): void {
    if (this.attr() === opt.name) {
      this.setAttr(undefined);
    } else {
      this.showCustomAttr.set(false);
      this.setAttr(opt.name);
    }
  }

  protected formatAttrRange(opt: AttrOption): string {
    const f = (n: number) =>
      Number.isInteger(n) ? numberFormat.format(n) : numberFormat.format(Number(n.toFixed(2)));
    return opt.min === opt.max ? f(opt.min) : `${f(opt.min)}–${f(opt.max)}`;
  }

  protected attrTitle(opt: AttrOption): string {
    const where = opt.workflows.length ? opt.workflows.join(', ') : 'all workflows';
    return `Chart ${opt.name}: ${numberFormat.format(opt.count)} values in ${where}`;
  }

  protected setAttr(name: string | undefined): void {
    this.navigate({ attr: name ?? null });
  }

  protected pickAttr(e: Event, name: string): void {
    e.preventDefault();
    const n = name.trim();
    if (/^[A-Za-z0-9_.-]{1,128}$/.test(n)) {
      this.showCustomAttr.set(false);
      this.setAttr(n);
    }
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
