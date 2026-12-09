// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  resource,
  signal,
} from '@angular/core';
import { DataService } from '../core/data';
import { Dataset } from '../core/dataset';
import { dimensionOptions, distributionBars, measureOptions, measureText } from './measures';
import { Pin } from '../dashboards/pin';
import type { PinOption } from '../dashboards/spec';
import { SaveView } from './save-view';
import { Tip } from '../ui/tip';

const PAGE = 50;
const SEARCH_DELAY_MS = 250;
const numberFormat = new Intl.NumberFormat('en-US');

type Sort = 'n' | 'mean' | 'min' | 'max' | 'value';

/**
 * A dataset's measures per value of one dimension (docs/features/graphs.md): for measurements the
 * mean, spread and count of a measure ("Measures"), for records how many rows each value has and
 * its share of all rows ("Breakdown"). fbmcp-w adds them up per UTC day and per value, so every
 * value is listed, a page at a time, searchable and sortable. Picking a value shows the spread of
 * its measure. Personal fields are never offered; fbmcp-c refuses them too.
 */
@Component({
  selector: 'app-measures-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Pin, SaveView, Tip],
  template: `
    <section class="panel fade-in wrap">
      <div class="panel-head">
        <h2>{{ breakdown() ? 'Breakdown' : 'Measures' }}</h2>
        <span class="faint hint">{{ hint() }}</span>
        <span class="actions">
          <app-save-view [options]="pins()" />
          <app-pin [options]="pins()" />
        </span>
      </div>
      <div class="controls">
        @if (!breakdown() && measures().length) {
          <label>
            <span class="faint">Measure</span>
            <select
              class="input"
              aria-label="Measure"
              [value]="measure()"
              (change)="pickMeasure($any($event.target).value)"
            >
              @for (m of measures(); track m.value) {
                <option [value]="m.value">{{ m.label }}</option>
              }
            </select>
          </label>
        }
        <label>
          <span class="faint">By</span>
          <select
            class="input"
            aria-label="Group by"
            [value]="dimension()"
            (change)="pickDimension($any($event.target).value)"
          >
            @for (d of dimensions(); track d.value) {
              <option [value]="d.value">{{ d.label }}</option>
            }
          </select>
        </label>
        @if (dimension()) {
          <input
            class="input search"
            type="search"
            placeholder="Search values"
            aria-label="Search values"
            [value]="search()"
            (input)="onSearch($any($event.target).value)"
          />
        }
      </div>

      @if (list.error()) {
        <div class="error-box">The measures could not be loaded.</div>
      } @else if (list.value(); as page) {
        @if (!page.items.length) {
          <p class="muted note">
            {{
              search()
                ? 'No value contains "' + search() + '".'
                : from() || to()
                  ? 'Nothing was measured on the UTC days of this range.'
                  : 'Nothing was measured here yet.'
            }}
          </p>
        } @else {
          <div class="scroll">
            <table class="measures">
              <thead>
                <tr>
                  <th>
                    <button class="sort" (click)="sortBy('value')">
                      {{ dimensionLabel() }}{{ arrow('value') }}
                    </button>
                  </th>
                  <th class="r">
                    <button class="sort" (click)="sortBy('n')">
                      {{ breakdown() ? 'Rows' : 'Values' }}{{ arrow('n') }}
                    </button>
                  </th>
                  @if (breakdown()) {
                    <th class="c-share">Share of all rows</th>
                  } @else {
                    <th class="r">
                      <button class="sort" (click)="sortBy('mean')">Mean{{ arrow('mean') }}</button>
                    </th>
                    <th class="r">
                      <button class="sort" (click)="sortBy('min')">Min{{ arrow('min') }}</button>
                    </th>
                    <th class="r" title="Within 1% once a value has more than 64 distinct numbers">
                      Median
                    </th>
                    <th class="r" title="9 in 10 values are at most this">90th pct</th>
                    <th class="r">
                      <button class="sort" (click)="sortBy('max')">Max{{ arrow('max') }}</button>
                    </th>
                    <th class="r" title="Rows whose value is not a number">Not a number</th>
                  }
                </tr>
              </thead>
              <tbody>
                @for (v of page.items; track v.value) {
                  <tr
                    [class.on]="picked() === v.value"
                    [class.pickable]="!breakdown()"
                    (click)="pick(v.value)"
                  >
                    <td class="data">{{ v.value === '' ? emptyLabel() : v.value }}</td>
                    <td class="r data">{{ fmt(v.n) }}</td>
                    @if (breakdown()) {
                      <td class="c-share">
                        <span class="share">
                          <span class="bar"><span [style.width.%]="share(v.n) * 100"></span></span>
                          <span class="data faint pct">{{ pct(share(v.n)) }}</span>
                        </span>
                      </td>
                    } @else {
                      <td class="r data">{{ num(v.mean) }}</td>
                      <td class="r data faint">{{ num(v.min) }}</td>
                      <td class="r data">{{ num(v.p50) }}</td>
                      <td class="r data faint">{{ num(v.p90) }}</td>
                      <td class="r data faint">{{ num(v.max) }}</td>
                      <td class="r data faint">{{ +v.invalid ? fmt(v.invalid) : '' }}</td>
                    }
                  </tr>
                  @if (picked() === v.value && !breakdown()) {
                    <tr class="dist">
                      <td [attr.colspan]="8">
                        @if (spread.value(); as d) {
                          <div class="bars" role="img" [attr.aria-label]="'Spread of ' + measure()">
                            @for (b of bars(); track $index) {
                              <span class="col" [appTip]="b.label + '\\n' + fmt(b.count) + ' values'">
                                <span
                                  class="b"
                                  [style.height.%]="Math.max(b.height * 100, 2)"
                                ></span>
                              </span>
                            }
                          </div>
                          <p class="faint q">
                            {{ d.exact ? 'Exact values' : 'Values within 1%' }} · 10th
                            <span class="data">{{ num(d.p10) }}</span> · 25th
                            <span class="data">{{ num(d.p25) }}</span> · median
                            <span class="data">{{ num(d.p50) }}</span> · 75th
                            <span class="data">{{ num(d.p75) }}</span> · 90th
                            <span class="data">{{ num(d.p90) }}</span>
                          </p>
                        } @else if (spread.error()) {
                          <p class="muted">The spread could not be loaded.</p>
                        } @else {
                          <div class="skeleton" style="height: 80px"></div>
                        }
                      </td>
                    </tr>
                  }
                }
              </tbody>
            </table>
          </div>
          <div class="more faint">
            <span>
              <span class="data"
                >{{ fmt(first(page)) }}–{{ fmt(first(page) + page.items.length - 1) }}</span
              >
              of <span class="data">{{ fmt(page.total) }}</span>
              {{ +page.total === 1 ? 'value' : 'values' }}
            </span>
            <span class="pager">
              <button class="btn small" [disabled]="+page.page <= 1" (click)="go(-1)">
                Previous
              </button>
              <button
                class="btn small"
                [disabled]="first(page) + page.items.length - 1 >= +page.total"
                (click)="go(1)"
              >
                Next
              </button>
            </span>
          </div>
        }
      } @else {
        <div class="skeleton" style="height: 160px"></div>
      }
    </section>
  `,
  styles: `
    .panel-head .actions {
      display: inline-flex;
      gap: 8px;
      margin-left: auto;
    }
    .wrap {
      margin-top: 16px;
    }
    .hint {
      font-size: 12px;
    }
    .controls {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 12px;
      padding: 10px 16px;
      border-bottom: 1px solid var(--line);
      font-size: 13px;
    }
    .controls label {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .search {
      margin-left: auto;
      width: 200px;
    }
    .note {
      margin: 0;
      padding: 12px 16px;
      font-size: 13px;
    }
    .scroll {
      overflow-x: auto;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 13px;
    }
    th,
    td {
      padding: 6px 16px;
      border-bottom: 1px solid var(--line);
      text-align: left;
      white-space: nowrap;
    }
    .r {
      text-align: right;
    }
    .sort {
      font: inherit;
      color: inherit;
      background: none;
      border: 0;
      padding: 0;
      cursor: pointer;
    }
    tr.pickable {
      cursor: pointer;
    }
    tr.on td {
      background: var(--surface-2, rgba(127, 127, 127, 0.08));
    }
    .c-share {
      width: 40%;
    }
    .share {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .bar {
      flex: 1;
      height: 6px;
      border-radius: 3px;
      background: var(--line);
      overflow: hidden;
    }
    .bar > span {
      display: block;
      height: 100%;
      background: var(--accent);
    }
    .pct {
      width: 48px;
      text-align: right;
    }
    .bars {
      display: flex;
      align-items: flex-end;
      gap: 2px;
      height: 80px;
      padding-top: 6px;
    }
    .bars .col {
      flex: 1;
      min-width: 3px;
      height: 100%;
      display: flex;
      align-items: flex-end;
    }
    .bars .col:hover {
      background: var(--hover);
    }
    .bars .b {
      width: 100%;
      background: var(--accent);
      border-radius: 2px 2px 0 0;
    }
    .q {
      margin: 6px 0 0;
      font-size: 12px;
      white-space: normal;
    }
    .more {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 16px;
      font-size: 12px;
    }
    .pager {
      display: flex;
      gap: 6px;
    }
  `,
})
export class MeasuresPanel {
  private readonly data = inject(DataService);
  protected readonly Math = Math;

  readonly workflow = input.required<string>();
  readonly dataset = input.required<Dataset>();
  /** breakdown: row counts per value (records); measures: a measure's numbers per value. */
  readonly kind = input<'measures' | 'breakdown'>('measures');
  /** First UTC day ("yyyy-MM-dd"); with from or to, rows without a time are left out. */
  readonly from = input<string | undefined>(undefined);
  /** The UTC day after the last. */
  readonly to = input<string | undefined>(undefined);
  readonly sourceLabel = input('Source');

  protected readonly breakdown = computed(() => this.kind() === 'breakdown');
  protected readonly dimensions = computed(() =>
    dimensionOptions(this.dataset(), this.sourceLabel()),
  );
  protected readonly measures = computed(() => measureOptions(this.dataset()));

  /** The first dimension field when there is one, else the source. */
  protected readonly dimension = linkedSignal(() => {
    const d = this.dimensions();
    return (d.find((o) => o.value && !o.value.startsWith('@')) ?? d[d.length - 1]).value;
  });
  protected readonly measure = linkedSignal(() =>
    this.breakdown() ? '' : (this.measures()[0]?.value ?? ''),
  );
  protected readonly search = signal('');
  protected readonly sort = signal<Sort>('n');
  protected readonly desc = signal(true);
  protected readonly page = signal(1);
  protected readonly picked = signal<string | null>(null);
  private searchTimer: ReturnType<typeof setTimeout> | undefined;

  protected readonly dimensionLabel = computed(
    () => this.dimensions().find((d) => d.value === this.dimension())?.label ?? 'Value',
  );
  protected readonly emptyLabel = computed(() => (this.dimension() ? '(no value)' : 'All rows'));

  protected readonly list = resource({
    params: () => ({
      Workflow: this.workflow(),
      Dimension: this.dimension(),
      Measure: this.measure(),
      From: this.from(),
      To: this.to(),
      Search: this.search() || undefined,
      Sort: this.sort(),
      Desc: this.desc(),
      Page: this.page(),
      PageSize: PAGE,
    }),
    loader: ({ params }) => this.data.measures(params),
  });

  /** Every row, for the breakdown's shares. */
  private readonly allRows = resource({
    params: () =>
      this.breakdown()
        ? {
            Workflow: this.workflow(),
            Dimension: '',
            Measure: '',
            From: this.from(),
            To: this.to(),
          }
        : undefined,
    loader: ({ params }) => this.data.measures(params),
  });

  protected readonly spread = resource({
    params: () => {
      const v = this.picked();
      return v === null || this.breakdown() || !this.measure()
        ? undefined
        : {
            Workflow: this.workflow(),
            Dimension: this.dimension(),
            Measure: this.measure(),
            Value: v,
            From: this.from(),
            To: this.to(),
          };
    },
    loader: ({ params }) => this.data.measureDistribution(params),
  });

  protected readonly bars = computed(() => distributionBars(this.spread.value()?.points ?? []));

  /** What the panel shows as tiles: the ranking, and the spread of the measure (of the picked value). */
  protected readonly pins = computed<PinOption[]>(() => {
    const workflow = this.workflow();
    const dim = this.dimension();
    const by = dim ? ` per ${this.dimensionLabel()}` : '';
    const m = this.measure();
    const scope = dim ? { dimension: dim } : {};
    const title = (t: string) => (t.length > 80 ? t.slice(0, 79) + '…' : t);
    if (this.breakdown() || !m) {
      const t = title(`Rows${by}`);
      return [{ label: t, spec: { kind: 'measures', title: t, workflow, ...scope } }];
    }
    const out: PinOption[] = [
      {
        label: title(`Average ${m}${by}`),
        spec: {
          kind: 'measures',
          title: title(`Average ${m}${by}`),
          workflow,
          measure: m,
          ...scope,
        },
      },
    ];
    const v = this.picked();
    const one = dim && v !== null;
    const spreadTitle = title(`Spread of ${m}${one ? ` for ${v || '(no value)'}` : ''}`);
    out.push({
      label: spreadTitle,
      spec: {
        kind: 'measureSpread',
        title: spreadTitle,
        workflow,
        measure: m,
        ...(one ? { dimension: dim, value: v } : {}),
      },
    });
    return out;
  });

  protected readonly hint = computed(() => {
    const days = this.from() || this.to();
    if (this.breakdown())
      return days ? 'Rows per value, over the UTC days of this range' : 'Rows per value of a field';
    return days ? 'Per value, over the UTC days of this range' : 'Per value, over every row';
  });

  protected pickMeasure(m: string): void {
    this.measure.set(m);
    this.reset();
  }

  protected pickDimension(d: string): void {
    this.dimension.set(d);
    this.search.set('');
    this.reset();
  }

  protected onSearch(text: string): void {
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => {
      this.search.set(text.trim());
      this.reset();
    }, SEARCH_DELAY_MS);
  }

  protected sortBy(s: Sort): void {
    if (this.sort() === s) this.desc.update((d) => !d);
    else {
      this.sort.set(s);
      this.desc.set(s !== 'value');
    }
    this.reset();
  }

  protected arrow(s: Sort): string {
    return this.sort() === s ? (this.desc() ? ' ↓' : ' ↑') : '';
  }

  protected go(step: number): void {
    this.page.update((p) => Math.max(1, p + step));
    this.picked.set(null);
  }

  protected pick(value: string): void {
    if (this.breakdown()) return;
    this.picked.update((p) => (p === value ? null : value));
  }

  private reset(): void {
    this.page.set(1);
    this.picked.set(null);
  }

  protected share(n: number | string): number {
    const all = Number(this.allRows.value()?.items[0]?.n ?? 0);
    return all > 0 ? Math.min(1, Number(n) / all) : 0;
  }

  protected first(page: { page: number | string; pageSize: number | string }): number {
    return (Number(page.page) - 1) * Number(page.pageSize) + 1;
  }

  protected fmt(n: number | string): string {
    return numberFormat.format(Number(n));
  }

  protected pct(share: number): string {
    return `${(share * 100).toFixed(share >= 0.1 ? 0 : 1)}%`;
  }

  protected num(v: number | string | null | undefined): string {
    return measureText(v);
  }
}
