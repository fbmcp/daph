// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  resource,
} from '@angular/core';
import { TimeChart, TimeRange } from '../charts/time-chart';
import { seriesVar } from '../charts/palette';
import { DataService } from '../core/data';
import {
  CategoryChart,
  categoryChart,
  CategoryPick,
  CategoryRank,
  isoParam,
  mergeCategoryTops,
  Range,
} from './view';

/** The most category values in the ranking, and the most series on the chart. */
const CATEGORY_TOP = 20;
const CATEGORY_SERIES = 8;

const numberFormat = new Intl.NumberFormat();

/**
 * The workflows' categories of findings (docs/features/graphs.md): matches per value and UTC day as
 * stacked bars, and the top values ranked. Picking a value filters the rows by it. Workflows without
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
      <div class="grid fade-in">
        <section class="panel">
          <div class="panel-head">
            <h2>
              Categories
              @if (category(); as c) {
                <span class="mono faint">{{ c.name }}</span>
              }
            </h2>
            <span class="faint hint">{{
              terminalFiltered()
                ? 'All sources · per UTC day'
                : 'Per UTC day · click a bar to drill in'
            }}</span>
          </div>
          <div class="body">
            @if (!daily()) {
              <p class="muted empty">
                Categories are counted per UTC day. Widen the range to 3 days or more to see them
                over time; the ranking covers the days this view touches.
              </p>
            } @else if (chart(); as c) {
              @if (c.series.length === 0) {
                <p class="muted empty">No category events in this range.</p>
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
                      [class.off]="!!category()?.value && category()?.value !== c.keys[i]?.value"
                      [disabled]="!c.keys[i]"
                      (click)="toggle(c.keys[i])"
                      [title]="
                        c.keys[i] ? 'Show the rows of ' + s.label : 'Values past the top series'
                      "
                    >
                      <span class="dot" [style.background]="colorOf(c, i)"></span
                      ><span class="label" [class.data]="c.keys[i]">{{ s.label }}</span>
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
        </section>

        <section class="panel">
          <div class="panel-head">
            <h2>Top values</h2>
            <span class="faint hint">by events</span>
          </div>
          <ol class="rank">
            @for (r of ranked(); track r.name + ':' + r.value) {
              <li>
                <button
                  (click)="toggle(r)"
                  [class.on]="category()?.name === r.name && category()?.value === r.value"
                  [title]="'Show the rows where ' + r.name + ' is ' + r.value"
                >
                  <span class="name"
                    ><span class="dot" [style.background]="r.color"></span
                    ><span class="label mono">{{ r.label }}</span></span
                  >
                  <span class="mono num">{{ fmt(r.matched) }}</span>
                  <span class="bar"
                    ><span [style.width.%]="r.share * 100" [style.background]="r.color"></span
                  ></span>
                </button>
              </li>
            } @empty {
              <li class="muted empty">No category events in this range.</li>
            }
          </ol>
        </section>
      </div>
    }
  `,
  styles: `
    .grid {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 300px;
      gap: 16px;
      align-items: start;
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
    .body {
      padding: 12px 16px 14px;
    }
    /* A narrow side card: the label and number share a line, the bar runs below them. */
    .rank button {
      grid-template-columns: minmax(0, 1fr) auto;
      grid-template-areas: 'name num' 'bar bar';
      row-gap: 6px;
      padding: 7px 16px;
    }
    .rank .bar {
      height: 4px;
    }
    .empty {
      margin: 0;
      padding: 16px;
    }
    .label {
      max-width: 260px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    @media (max-width: 1080px) {
      .grid {
        grid-template-columns: minmax(0, 1fr);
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
  readonly pick = output<CategoryPick>();
  readonly drill = output<TimeRange>();
  readonly zoom = output<TimeRange>();

  private readonly data = inject(DataService);

  /** The top values (categories have no terminal filter, so the terminal is not sent). */
  private readonly tops = resource({
    params: () => ({
      wfs: this.workflows(),
      name: this.category()?.name,
      v: this.data.version(),
      ...this.range(),
    }),
    loader: async ({ params }) => {
      const base = {
        Name: params.name,
        From: isoParam(params.from),
        To: isoParam(params.to),
        Max: CATEGORY_TOP,
      };
      const lists =
        params.wfs.length === 0
          ? [await this.data.categories(base)]
          : await Promise.all(
              params.wfs.map((wf) => this.data.categories({ ...base, Workflow: wf })),
            );
      return mergeCategoryTops(lists, CATEGORY_TOP);
    },
  });

  /** The ranking of the view, kept while the next one loads so the tab does not come and go. */
  private readonly topList = linkedSignal<CategoryRank[] | undefined, CategoryRank[]>({
    source: () => (this.tops.hasValue() ? this.tops.value() : this.tops.error() ? [] : undefined),
    computation: (next, prev) => next ?? prev?.value ?? [],
  });

  /** The first answer came (values or an error); stays true while later views load. */
  private readonly answered = linkedSignal<boolean, boolean>({
    source: () => this.tops.hasValue() || !!this.tops.error(),
    computation: (next, prev) => next || (prev?.value ?? false),
  });

  /** Whether the shown workflows have category counts in this range (false while loading). */
  private readonly hasData = computed(() => this.topList().length > 0);

  protected readonly visible = computed(() => this.hasData() || !!this.category());

  /** Matches per value and UTC day: long ranges only, and only for workflows that have categories. */
  protected readonly series = resource({
    params: () =>
      this.shown() && this.daily() && this.hasData()
        ? {
            wfs: this.workflows(),
            name: this.category()?.name,
            v: this.data.version(),
            ...this.range(),
          }
        : undefined,
    loader: async ({ params }) => {
      const base = {
        Name: params.name,
        From: isoParam(params.from),
        To: isoParam(params.to),
        By: 'day',
        MaxSeries: CATEGORY_SERIES,
      };
      const parts =
        params.wfs.length === 0
          ? [await this.data.categoryTotals(base)]
          : await Promise.all(
              params.wfs.map((wf) => this.data.categoryTotals({ ...base, Workflow: wf })),
            );
      return categoryChart(parts, { from: params.from, to: params.to }, CATEGORY_SERIES);
    },
  });

  /** Kept while the next view loads, like the main chart. */
  protected readonly chart = linkedSignal<CategoryChart | undefined, CategoryChart | undefined>({
    source: () => (this.series.hasValue() ? this.series.value() : undefined),
    computation: (next, prev) => next ?? prev?.value,
  });

  constructor() {
    effect(() => this.available.emit(this.answered() || this.category() ? this.visible() : null));
  }

  protected colorOf(c: CategoryChart, i: number): string {
    const named = c.keys.filter((k) => k !== null).length;
    return c.keys[i] ? seriesVar(i, Math.max(2, named)) : 'var(--s-other)';
  }

  /** The ranking, colored like the chart's series where the value has one. */
  protected readonly ranked = computed(() => {
    const list = this.topList();
    const chart = this.chart();
    const names = new Set(list.map((r) => r.name));
    const max = Math.max(1, ...list.map((r) => r.matched));
    return list.map((r) => {
      const i = chart?.keys.findIndex((k) => k?.name === r.name && k.value === r.value) ?? -1;
      return {
        ...r,
        label: names.size > 1 ? `${r.name}: ${r.value}` : r.value,
        share: r.matched / max,
        color: chart && i >= 0 ? this.colorOf(chart, i) : 'var(--fg)',
      };
    });
  });

  /** Picking the picked value again keeps the category name and drops the value. */
  protected toggle(c: CategoryPick | null): void {
    if (!c) return;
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
}
