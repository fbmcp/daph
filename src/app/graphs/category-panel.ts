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
  output,
  resource,
  signal,
} from '@angular/core';
import { formatShare } from '../charts/format';
import { TimeChart, TimeRange } from '../charts/time-chart';
import { seriesVar } from '../charts/palette';
import { DataService } from '../core/data';
import {
  CategoryChart,
  categoryChart,
  CategoryPick,
  CategoryRank,
  groupCategories,
  isoParam,
  mergeCategoryTops,
  Range,
} from './view';

/**
 * Category values per page of the ranking, and the most series on the chart. A category keeps every
 * value (no cap, no "Other"): the ranking loads more pages on demand, and the chart draws the top
 * values plus the picked one.
 */
const CATEGORY_PAGE = 50;
const CATEGORY_SERIES = 8;
const SEARCH_DELAY_MS = 250;

const numberFormat = new Intl.NumberFormat();
const dateFormat = new Intl.DateTimeFormat(undefined, {
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});
const clockFormat = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'UTC',
});

/**
 * The workflows' categories of findings (docs/features/graphs.md): matches per value and UTC day as
 * stacked bars, and every value ranked in one card per category name, with their runs and first
 * and last match, a page at a time and searchable. Picking a value filters the rows by it. Workflows without
 * categories show nothing here: the panel renders only once there are counts, or a category is picked.
 *
 * Categories are counted per UTC day and not per source, so a terminal filter does not narrow them.
 */
@Component({
  selector: 'app-category-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TimeChart],
  template: `
    @if (shown() && visible()) {
      <section class="panel fade-in wrap">
        <div class="panel-head">
          <h2>
            Categories
            @if (category(); as c) {
              <span class="mono faint">{{ c.value ? c.name + ': ' + c.value : c.name }}</span>
            }
          </h2>
          <span class="faint hint">{{ summary() }}</span>
          <input
            class="search"
            type="search"
            placeholder="Search values"
            aria-label="Search category values"
            [value]="search()"
            (input)="onSearch($any($event.target).value)"
          />
        </div>

        @if (daily()) {
          <div class="body">
            @if (chart(); as c) {
              @if (c.series.length === 0) {
                <p class="muted note">No category events in this range.</p>
              } @else {
                <app-time-chart
                  [data]="c"
                  [height]="220"
                  [scale]="scale()"
                  (bucketClick)="drill.emit($event)"
                  (rangeSelect)="zoom.emit($event)"
                />
                <div class="legend">
                  @for (s of c.series; track s.label; let i = $index) {
                    <button
                      class="item"
                      [class.off]="!!category()?.value && category()?.value !== c.keys[i].value"
                      (click)="toggle(c.keys[i])"
                      [title]="'Show the rows of ' + s.label"
                    >
                      <span class="dot" [style.background]="colorOf(c, i)"></span
                      ><span class="label data">{{ s.label }}</span>
                    </button>
                  }
                </div>
              }
            } @else if (series.error()) {
              <div class="error-box">The category counts could not be loaded.</div>
            } @else {
              <div class="skeleton" style="height: 220px"></div>
            }
          </div>
        } @else {
          <p class="muted note bordered">
            Daily trends show for ranges of 3 days or more. The counts below cover every UTC day
            this range touches.
          </p>
        }

        @if (groups().length) {
          <div class="scroll">
            <table class="cats">
              <thead>
                <tr>
                  <th class="c-name">Category</th>
                  <th>Value</th>
                  <th class="r">Events</th>
                  <th class="c-share" title="Share of the values shown so far">Share of shown</th>
                  <th class="r c-runs">Runs</th>
                  <th class="c-time">First seen (UTC)</th>
                  <th class="c-time">Last seen (UTC)</th>
                </tr>
              </thead>
              @for (g of groups(); track g.name) {
                <tbody>
                  @for (v of g.values; track v.value; let first = $first) {
                    <tr
                      [class.on]="category()?.name === v.name && category()?.value === v.value"
                      (click)="toggle(v)"
                    >
                      @if (first) {
                        <th class="c-name" scope="rowgroup" [attr.rowspan]="g.values.length">
                          <button
                            class="gname"
                            [class.on]="category()?.name === g.name && !category()?.value"
                            (click)="$event.stopPropagation(); pickName(g.name)"
                            [title]="
                              category()?.name === g.name && !category()?.value
                                ? 'Show every category again'
                                : 'Show only ' + g.name
                            "
                          >
                            <span class="data">{{ g.name }}</span>
                            <span class="faint gmeta"
                              ><span class="data">{{ fmt(g.matched) }}</span> events ·
                              {{ g.values.length }}
                              {{ g.values.length === 1 ? 'value' : 'values' }}</span
                            >
                          </button>
                        </th>
                      }
                      <td class="c-val">
                        <button
                          class="val"
                          (click)="$event.stopPropagation(); toggle(v)"
                          [title]="'Show the rows where ' + v.name + ' is ' + v.value"
                        >
                          <span class="dot" [style.background]="colorFor(v)"></span>
                          <span class="data">{{ v.value }}</span>
                        </button>
                      </td>
                      <td class="r data">{{ fmt(v.matched) }}</td>
                      <td class="c-share">
                        <span class="share">
                          <span class="bar"
                            ><span
                              [style.width.%]="v.share * 100"
                              [style.background]="colorFor(v)"
                            ></span
                          ></span>
                          <span class="data faint pct">{{ pct(v.share) }}</span>
                        </span>
                      </td>
                      <td class="r data faint c-runs">{{ fmt(v.runs) }}</td>
                      <td class="data faint c-time">{{ when(v.firstTs) }}</td>
                      <td class="data faint c-time">{{ when(v.lastTs) }}</td>
                    </tr>
                  }
                </tbody>
              }
            </table>
          </div>
          <div class="more faint">
            <span
              >Showing <span class="data">{{ fmt(topList().length) }}</span> of
              <span class="data">{{ fmt(total()) }}</span>
              {{ total() === 1 ? 'value' : 'values' }}</span
            >
            @if (topList().length < total()) {
              <button class="btn" (click)="more()" [disabled]="tops.isLoading()">
                {{ tops.isLoading() ? 'Loading…' : 'Show ' + fmt(nextPage()) + ' more' }}
              </button>
            }
          </div>
        } @else if (search()) {
          <p class="muted note">No values contain “{{ search() }}” in this range.</p>
        } @else {
          <p class="muted note">No category events in this range.</p>
        }
      </section>
    }
  `,
  styles: `
    .wrap {
      margin-top: 16px;
    }
    h2 {
      display: flex;
      align-items: baseline;
      gap: 8px;
    }
    .hint {
      font-size: 12px;
    }
    .search {
      margin-left: auto;
      width: 200px;
      font-size: 13px;
    }
    .more {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 16px;
      border-top: 1px solid var(--line);
      font-size: 12px;
    }
    .body {
      padding: 12px 16px 14px;
      border-bottom: 1px solid var(--line);
    }
    .note {
      margin: 0;
      padding: 12px 16px;
      font-size: 13px;
    }
    .note.bordered {
      border-bottom: 1px solid var(--line);
    }
    .scroll {
      overflow-x: auto;
    }
    /* One table: a group of rows per category name, every value in the same columns. */
    .cats {
      width: 100%;
      border-collapse: collapse;
      font-size: 13px;
    }
    .cats thead th {
      padding: 10px 12px;
      font-size: 12px;
      font-weight: 500;
      color: var(--fg-3);
      text-align: left;
      white-space: nowrap;
      border-bottom: 1px solid var(--line);
    }
    .cats td,
    .cats tbody th {
      padding: 7px 12px;
      vertical-align: middle;
      text-align: left;
      font-weight: 400;
    }
    .cats tbody + tbody tr:first-child > * {
      border-top: 1px solid var(--line);
    }
    .cats th:first-child,
    .cats td:first-child {
      padding-left: 16px;
    }
    .cats th:last-child,
    .cats td:last-child {
      padding-right: 16px;
    }
    .cats .r {
      text-align: right;
    }
    .cats tbody tr {
      cursor: pointer;
    }
    .cats tbody tr:hover td,
    .cats tbody tr.on td {
      background: var(--hover);
    }
    .c-name {
      width: 200px;
      vertical-align: top !important;
    }
    .c-share {
      width: 22%;
      min-width: 160px;
    }
    .c-runs {
      width: 64px;
    }
    .c-time {
      width: 130px;
      white-space: nowrap;
    }
    .cats button {
      border: 0;
      background: transparent;
      padding: 0;
      text-align: left;
      cursor: pointer;
      color: inherit;
      font: inherit;
    }
    .gname {
      display: flex;
      flex-direction: column;
      gap: 2px;
      padding: 4px 8px !important;
      margin: -4px -8px !important;
      border-radius: var(--r-sm);
    }
    .gname .data {
      font-weight: 600;
    }
    .gname:hover,
    .gname.on {
      background: var(--hover) !important;
    }
    .gmeta {
      font-size: 12px;
    }
    .val {
      display: flex;
      align-items: center;
      gap: 8px;
      overflow-wrap: anywhere;
    }
    .dot {
      flex: none;
      width: 8px;
      height: 8px;
      border-radius: 50%;
    }
    .share {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .bar {
      flex: 1;
      height: 6px;
      border-radius: 3px;
      background: var(--hover);
      overflow: hidden;
    }
    .cats tbody tr:hover .bar,
    .cats tbody tr.on .bar {
      background: var(--line);
    }
    .bar span {
      display: block;
      height: 100%;
      border-radius: 3px;
    }
    .pct {
      width: 36px;
      text-align: right;
      font-size: 12px;
    }
    @media (max-width: 900px) {
      .c-runs,
      .c-time {
        display: none;
      }
    }
  `,
})
export class CategoryPanel {
  /** The picked workflows; empty means all. */
  readonly workflows = input.required<readonly string[]>();
  readonly range = input.required<Range>();
  /** The range is long enough for daily bars (the page's summaries threshold). */
  readonly daily = input.required<boolean>();
  readonly category = input<CategoryPick>();
  readonly terminalFiltered = input(false);
  readonly scale = input<'linear' | 'log'>('linear');
  /** Its tab is the open one. */
  readonly shown = input(false);
  /** There is something to show here; null until the first answer, so the page does not say "none" too early. */
  readonly available = output<boolean | null>();

  /** A value (or, picking the picked value again, the name alone) to filter by. */
  readonly pick = output<CategoryPick | undefined>();
  readonly drill = output<TimeRange>();
  readonly zoom = output<TimeRange>();

  private readonly data = inject(DataService);

  /** The search text as typed, and as sent (after a short pause in typing). */
  protected readonly search = signal('');
  private readonly searchSent = signal('');
  private searchTimer: ReturnType<typeof setTimeout> | undefined;

  /** The ranking's query; a new one starts again at the first page. */
  private readonly query = computed(() => ({
    wfs: this.workflows(),
    name: this.category()?.name,
    search: this.searchSent(),
    v: this.data.version(),
    ...this.range(),
  }));

  /** How many pages of the ranking are shown. */
  private readonly pages = linkedSignal<unknown, number>({
    source: () => this.query(),
    computation: () => 1,
  });

  /** Every value, a page at a time (categories have no terminal filter, so the terminal is not sent). */
  protected readonly tops = resource({
    params: () => ({ ...this.query(), pages: this.pages() }),
    loader: async ({ params }) => {
      const base = {
        Workflow: params.wfs.join(',') || undefined,
        Name: params.name,
        Search: params.search || undefined,
        From: isoParam(params.from),
        To: isoParam(params.to),
        PageSize: CATEGORY_PAGE,
      };
      // One request per page for the picked workflows (fbmcp-c ranks them together), or for all.
      const pages = await Promise.all(
        Array.from({ length: params.pages }, (_, i) =>
          this.data.categories({ ...base, Page: i + 1 }),
        ),
      );
      return {
        list: mergeCategoryTops(pages.map((p) => p.items)),
        total: Number(pages[0]?.total ?? 0),
      };
    },
  });

  /** The ranking of the view, kept while the next one loads so the tab does not come and go. */
  private readonly ranking = linkedSignal<
    { list: CategoryRank[]; total: number } | undefined,
    { list: CategoryRank[]; total: number }
  >({
    source: () =>
      this.tops.hasValue()
        ? this.tops.value()
        : this.tops.error()
          ? { list: [], total: 0 }
          : undefined,
    computation: (next, prev) => next ?? prev?.value ?? { list: [], total: 0 },
  });

  protected readonly topList = computed(() => this.ranking().list);

  /** How many values match in all, loaded or not. */
  protected readonly total = computed(() => this.ranking().total);

  protected readonly nextPage = computed(() =>
    Math.min(CATEGORY_PAGE, this.total() - this.topList().length),
  );

  /** The first answer came (values or an error); stays true while later views load. */
  private readonly answered = linkedSignal<boolean, boolean>({
    source: () => this.tops.hasValue() || !!this.tops.error(),
    computation: (next, prev) => next || (prev?.value ?? false),
  });

  /** Whether the shown workflows have category counts in this range (false while loading). */
  private readonly hasData = computed(() => this.topList().length > 0 || !!this.searchSent());

  protected readonly visible = computed(() => this.hasData() || !!this.category());

  /** Matches per value and UTC day: long ranges only, and only for workflows that have categories. */
  protected readonly series = resource({
    params: () =>
      this.shown() && this.daily() && this.hasData()
        ? {
            wfs: this.workflows(),
            name: this.category()?.name,
            value: this.category()?.value,
            v: this.data.version(),
            ...this.range(),
          }
        : undefined,
    loader: async ({ params }) => {
      const base = {
        Workflow: params.wfs.join(',') || undefined,
        Name: params.name,
        From: isoParam(params.from),
        To: isoParam(params.to),
        By: 'day',
      };
      const top = await this.data.categoryTotals({ ...base, MaxSeries: CATEGORY_SERIES });
      // A picked value is drawn too, however far down the ranking it is.
      const picked =
        params.value && !top.some((r) => r.value === params.value)
          ? await this.data.categoryTotals({ ...base, Value: [params.value] })
          : [];
      const series = CATEGORY_SERIES + (picked.length ? 1 : 0);
      return categoryChart([top, picked], { from: params.from, to: params.to }, series);
    },
  });

  /** Kept while the next view loads, like the main chart. */
  protected readonly chart = linkedSignal<CategoryChart | undefined, CategoryChart | undefined>({
    source: () => (this.series.hasValue() ? this.series.value() : undefined),
    computation: (next, prev) => next ?? prev?.value,
  });

  constructor() {
    effect(() => this.available.emit(this.answered() || this.category() ? this.visible() : null));
    inject(DestroyRef).onDestroy(() => clearTimeout(this.searchTimer));
  }

  protected colorOf(c: CategoryChart, i: number): string {
    return seriesVar(i, Math.max(2, c.keys.length));
  }

  /** Searches after a short pause in typing, so each key press does not ask the server. */
  protected onSearch(text: string): void {
    this.search.set(text);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.searchSent.set(text.trim()), SEARCH_DELAY_MS);
  }

  /** Loads the next page of the ranking. */
  protected more(): void {
    this.pages.update((n) => n + 1);
  }

  /** The ranking grouped by category name. */
  protected readonly groups = computed(() => groupCategories(this.topList()));

  /** The chart's color of each value, where it has a series. */
  private readonly colors = computed(() => {
    const chart = this.chart();
    const out = new Map<string, string>();
    chart?.keys.forEach((k, i) => {
      if (k.value) out.set(`${k.name}\u0000${k.value}`, this.colorOf(chart, i));
    });
    return out;
  });

  protected colorFor(r: CategoryRank): string {
    return this.colors().get(`${r.name}\u0000${r.value}`) ?? 'var(--fg-2)';
  }

  protected readonly summary = computed(() => {
    const g = this.groups();
    const values = this.total();
    const parts = [
      `${g.length} ${g.length === 1 ? 'category' : 'categories'}`,
      `${numberFormat.format(values)} ${values === 1 ? 'value' : 'values'}`,
    ];
    if (this.terminalFiltered()) parts.push('all sources');
    parts.push('click a value for its records');
    return parts.join(' · ');
  });

  /** Picking a name shows only its values; picking it again shows every name. */
  protected pickName(name: string): void {
    const cur = this.category();
    this.pick.emit(cur?.name === name && !cur.value ? undefined : { name });
  }

  /** Picking the picked value again keeps the category name and drops the value. */
  protected toggle(c: CategoryPick): void {
    const cur = this.category();
    this.pick.emit(
      cur?.name === c.name && cur.value === c.value
        ? { name: c.name }
        : { name: c.name, value: c.value },
    );
  }

  protected fmt(n: number): string {
    return numberFormat.format(n);
  }

  protected pct(share: number): string {
    return formatShare(share);
  }

  /** A match time in UTC: "13 May 03:37". */
  protected when(ts: string | null): string {
    if (!ts) return '—';
    const d = new Date(ts);
    if (Number.isNaN(d.getTime())) return '—';
    return `${dateFormat.format(d)} ${clockFormat.format(d)}`;
  }
}
