// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  resource,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { WorkflowDto } from '../api/generated/models';
import { formatShare } from '../charts/format';
import { Cohort } from '../filters/cohort';
import { FilterState } from '../filters/filter-state';
import { cohortSentence } from '../filters/global-filter';
import { DataService } from '../core/data';
import { datasetOf, linkedBy, plural } from '../core/dataset';
import { Tip } from '../ui/tip';
import {
  Answer,
  answer,
  chunkColumns,
  MAX_JOIN_COLUMNS,
  Column,
  columnsOf,
  formatMetric,
  Group,
  Scale,
  toRequest,
} from './compare';

const MAX_SUBJECTS = 30;
let nextCompareId = 0;

/** One candidate for "look at", already compared against the chosen grouping. */
interface Option {
  column: Column;
  answer: Answer;
}

/**
 * Asks one question across linked workflows (docs/features/subjects.md, "Comparing"): pick what to group
 * subjects by on the left and what number to look at on the right, and fbmcp-c joins them by the subject field.
 * Summarizes the finding in plain language, plots every group on a shared scale with its average and middle 50%,
 * and lets users expand any row to inspect individual subjects.
 */
@Component({
  selector: 'app-compare-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Tip],
  template: `
    <section class="panel wrap">
      <div class="panel-head">
        <h2 [id]="'compare-h-' + uid">Compare</h2>
        @if (columns().length > 1 && xCol()) {
          <span class="faint hint">{{ hint() }}</span>
        }
      </div>
      @if (cohortNote(); as n) {
        <p class="faint cohort-note">{{ n }}</p>
      }
      @if (columns().length > 1) {
        <div class="controls">
          <div class="control">
            <label class="faint" [for]="'compare-x-' + uid">Group {{ many() }} by</label>
            <select
              [id]="'compare-x-' + uid"
              class="input"
              (change)="x.set($any($event.target).value)"
            >
              @for (c of columns(); track c.name) {
                <option [value]="c.name" [selected]="c.name === xCol()?.name">{{ c.label }}</option>
              }
            </select>
          </div>
          <div class="control">
            <label class="faint" [for]="'compare-y-' + uid">and look at</label>
            <select
              [id]="'compare-y-' + uid"
              class="input"
              [value]="yCol()?.name ?? ''"
              [disabled]="screen.isLoading() || !visibleOptions().length"
              (change)="y.set($any($event.target).value)"
            >
              @if (screen.isLoading()) {
                <option value="">Checking relationships…</option>
              } @else if (!visibleOptions().length) {
                <option value="">No related fields</option>
              } @else if (!onlyRelated() && relatedOptions().length && unrelatedOptions().length) {
                <optgroup [label]="'Related (' + relatedOptions().length + ')'">
                  @for (o of relatedOptions(); track o.column.name) {
                    <option [value]="o.column.name" [selected]="o.column.name === yCol()?.name">
                      {{ optionLabel(o) }}
                    </option>
                  }
                </optgroup>
                <optgroup [label]="'No clear relationship (' + unrelatedOptions().length + ')'">
                  @for (o of unrelatedOptions(); track o.column.name) {
                    <option [value]="o.column.name" [selected]="o.column.name === yCol()?.name">
                      {{ o.column.label }}
                    </option>
                  }
                </optgroup>
              } @else {
                @for (o of visibleOptions(); track o.column.name) {
                  <option [value]="o.column.name" [selected]="o.column.name === yCol()?.name">
                    {{ optionLabel(o) }}
                  </option>
                }
              }
            </select>
          </div>
          <div class="control only-related">
            <input
              type="checkbox"
              [id]="'compare-rel-' + uid"
              [checked]="onlyRelated()"
              (change)="onlyRelated.set($any($event.target).checked)"
            />
            <label [for]="'compare-rel-' + uid">
              Only related
              @if (!screen.isLoading() && screen.hasValue()) {
                <span class="faint mono"
                  >({{ relatedOptions().length }}/{{ (screen.value() ?? []).length }})</span
                >
              }
            </label>
          </div>
        </div>
        @if (screen.error()) {
          <div class="error-box">{{ message() }}</div>
        } @else if (!screen.isLoading() && !yCol()) {
          <p class="muted note">
            No fields show a clear relationship with {{ xShort() }}.
            @if (onlyRelated()) {
              <button type="button" class="btn small" (click)="onlyRelated.set(false)">
                Show all fields
              </button>
            }
          </p>
        } @else if (currentAnswer(); as a) {
          @if (a.groups.length) {
            <div class="verdict" [class.signal]="a.verdict.tone === 'signal'">
              <p class="verdict-head">
                <strong>{{ a.verdict.headline }}</strong>
                @if (a.mode === 'bands' && a.r !== null) {
                  <span class="mono faint"> (r = {{ a.r.toFixed(2) }})</span>
                }
              </p>
              <p class="verdict-detail muted">{{ a.verdict.detail }}</p>
              @if (a.verdict.caution) {
                <p class="verdict-caution">{{ a.verdict.caution }}</p>
              }
              <p class="verdict-meta faint">
                Based on {{ a.left.used.toLocaleString() }} of {{ a.left.total.toLocaleString() }}
                {{ many() }}
                @if (a.left.noX || a.left.noY) {
                  <span>({{ missingText(a.left.noX, a.left.noY) }})</span>
                }
              </p>
            </div>

            <div
              class="table-wrap"
              tabindex="0"
              role="region"
              [attr.aria-labelledby]="'compare-h-' + uid"
            >
              <table
                class="groups"
                [style.--col-n]="cssStr(cap(many()))"
                [style.--col-avg]="cssStr('Avg ' + yShort())"
                [style.--col-iqr]="cssStr('Middle 50%')"
                [style.--col-any]="cssStr('With ≥1 ' + ySingular())"
              >
                <caption class="visually-hidden">
                  Comparison of
                  {{
                    yShort()
                  }}
                  by
                  {{
                    xShort()
                  }}
                  across
                  {{
                    a.left.used.toLocaleString()
                  }}
                  {{
                    many()
                  }}
                </caption>
                <thead>
                  <tr>
                    <th scope="col">
                      {{ a.mode === 'bands' ? 'Band of ' + xShort() : xShort() }}
                    </th>
                    <th scope="col" class="r">{{ cap(many()) }}</th>
                    <th scope="col" class="r">Avg {{ yShort() }}</th>
                    <th scope="col" class="viz-col">
                      <div class="viz-head">
                        <span>Typical range &amp; avg</span>
                        <div class="axis" aria-hidden="true">
                          <span class="data">{{ fmt(a.scale.min) }}</span>
                          @if (a.overall; as ov) {
                            <span class="axis-ref" [style.left.%]="pctPos(ov.mean, a.scale)"></span>
                          }
                          <span class="data">{{ fmt(a.scale.max) }}</span>
                        </div>
                      </div>
                    </th>
                    <th
                      scope="col"
                      class="r"
                      title="25th to 75th percentile — the middle half of values"
                    >
                      Middle 50%
                    </th>
                    @if (yCol()?.kind === 'count') {
                      <th scope="col" class="r">With ≥1 {{ ySingular() }}</th>
                    }
                  </tr>
                </thead>
                <tbody>
                  @for (g of a.groups; track g.label) {
                    <tr class="pick" [class.on]="open() === g.label" (click)="toggle(g.label)">
                      <th scope="row">
                        <button
                          type="button"
                          class="row-toggle"
                          [attr.aria-expanded]="open() === g.label"
                          [attr.aria-controls]="'compare-who-' + uid + '-' + $index"
                          (click)="toggle(g.label); $event.stopPropagation()"
                        >
                          <svg
                            class="chev"
                            [class.open]="open() === g.label"
                            aria-hidden="true"
                            viewBox="0 0 16 16"
                            fill="none"
                          >
                            <path
                              d="M6 4l4 4-4 4"
                              stroke="currentColor"
                              stroke-width="1.6"
                              stroke-linecap="round"
                              stroke-linejoin="round"
                            />
                          </svg>
                          <span class="data">{{ g.label }}</span>
                        </button>
                      </th>
                      <td class="r data col-n">
                        {{ g.n.toLocaleString() }}
                        <span class="faint pct">{{ groupShare(g, a) }}</span>
                      </td>
                      <td class="r data col-avg">{{ fmt(g.mean) }}</td>
                      <td class="viz-col col-viz" [appTip]="tip(g, a)">
                        <div class="plot" aria-hidden="true">
                          <div class="plot-inner">
                            <span class="track"></span>
                            <span
                              class="iqr"
                              [style.left.%]="pctPos(g.q1, a.scale)"
                              [style.width.%]="iqrWidth(g, a.scale)"
                            ></span>
                            @if (a.overall; as ov) {
                              <span class="ref" [style.left.%]="pctPos(ov.mean, a.scale)"></span>
                            }
                            <span class="avg-dot" [style.left.%]="pctPos(g.mean, a.scale)"></span>
                          </div>
                        </div>
                      </td>
                      <td class="r data faint col-iqr">{{ fmt(g.q1) }}–{{ fmt(g.q3) }}</td>
                      @if (yCol()?.kind === 'count') {
                        <td class="r data col-any">{{ sharePct(g.shareAbove0) }}</td>
                      }
                    </tr>
                    @if (open() === g.label) {
                      <tr class="who" [id]="'compare-who-' + uid + '-' + $index">
                        <td [attr.colspan]="yCol()?.kind === 'count' ? 6 : 5">
                          <div class="who-head faint">
                            @if (g.subjects.length > most) {
                              Showing first {{ most }} of {{ g.subjects.length.toLocaleString() }}
                              {{ many() }} in <span class="data">{{ g.label }}</span>
                            } @else {
                              {{ g.subjects.length.toLocaleString() }}
                              {{ g.subjects.length === 1 ? singular() : many() }} in
                              <span class="data">{{ g.label }}</span>
                            }
                          </div>
                          @for (s of g.subjects.slice(0, most); track s) {
                            <a
                              class="mono chip"
                              routerLink="/subject"
                              [queryParams]="{ field: field(), id: s }"
                              >{{ s }}</a
                            >
                          }
                          @if (g.subjects.length > most) {
                            <span class="faint">and {{ g.subjects.length - most }} more</span>
                          }
                        </td>
                      </tr>
                    }
                  }
                </tbody>
              </table>
            </div>

            <div class="legend-bar faint">
              <div class="legend-items">
                <span class="legend-item">
                  <span class="swatch-dot" aria-hidden="true"></span>
                  Group average
                </span>
                <span class="legend-item">
                  <span class="swatch-iqr" aria-hidden="true"></span>
                  Middle 50% (25th–75th)
                </span>
                @if (a.overall; as ov) {
                  <span class="legend-item">
                    <span class="swatch-ref" aria-hidden="true"></span>
                    Overall average ({{ fmt(ov.mean) }})
                  </span>
                }
              </div>
              <span>Click any row to inspect {{ many() }}</span>
            </div>
          } @else {
            <p class="muted note">No {{ many() }} have both values.</p>
          }
        } @else {
          <div class="skeleton" style="height: 140px"></div>
        }
      } @else {
        <p class="muted note">
          Nothing to compare: the linked workflows have no measures or dimensions.
        </p>
      }
    </section>
  `,
  styles: `
    .wrap {
      margin-bottom: 18px;
    }
    .hint {
      font-size: 12px;
    }
    .controls {
      display: flex;
      flex-wrap: wrap;
      gap: 12px 16px;
      padding: 10px 16px;
      border-bottom: 1px solid var(--line);
      font-size: 13px;
    }
    .control {
      display: flex;
      align-items: center;
      gap: 8px;
      min-width: 0;
    }
    .only-related label {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 28px;
      cursor: pointer;
    }
    .only-related input:focus-visible {
      outline: 2px solid var(--focus);
      outline-offset: 2px;
    }
    .verdict {
      margin: 12px 16px;
      padding: 10px 14px;
      border-left: 3px solid var(--line-strong);
      border-radius: 0 var(--r-sm) var(--r-sm) 0;
      background: var(--hover);
    }
    .verdict.signal {
      border-left-color: var(--accent);
    }
    .verdict-head {
      margin: 0 0 2px;
      font-size: 14px;
      line-height: 1.4;
    }
    .verdict-detail {
      margin: 0;
      font-size: 13px;
      line-height: 1.45;
    }
    .verdict-caution {
      margin: 6px 0 0;
      font-size: 12.5px;
      color: var(--warn);
      line-height: 1.4;
    }
    .verdict-meta {
      margin: 6px 0 0;
      font-size: 12px;
    }
    .note {
      margin: 0;
      padding: 10px 16px;
      font-size: 13px;
    }
    .table-wrap {
      overflow-x: auto;
      max-inline-size: 100%;
      container-type: inline-size;
      border-top: 1px solid var(--line);
    }
    .table-wrap:focus-visible {
      outline: 2px solid var(--focus);
      outline-offset: -2px;
    }
    .groups {
      width: 100%;
      border-collapse: collapse;
      font-size: 13px;
    }
    .groups th,
    .groups td {
      padding: 8px 16px;
      border-bottom: 1px solid var(--line);
      text-align: left;
      white-space: nowrap;
      vertical-align: middle;
    }
    .groups thead th {
      font-size: 12px;
      font-weight: 500;
      color: var(--fg-2);
    }
    .groups tbody th {
      font-weight: 500;
    }
    .r {
      text-align: right !important;
    }
    .pct {
      margin-left: 6px;
      font-size: 12px;
    }
    .pick {
      cursor: pointer;
    }
    .pick:hover th,
    .pick:hover td,
    .pick.on th,
    .pick.on td {
      background: var(--hover);
    }
    .row-toggle {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      min-height: 28px;
      padding: 2px 4px 2px 0;
      border: 0;
      background: transparent;
      color: inherit;
      font: inherit;
      text-align: left;
      cursor: pointer;
    }
    .row-toggle:focus-visible {
      outline: 2px solid var(--focus);
      outline-offset: 2px;
      border-radius: var(--r-sm);
    }
    .chev {
      width: 14px;
      height: 14px;
      color: var(--fg-3);
      flex: none;
      transition: transform var(--t-fast) var(--ease);
    }
    .chev.open {
      transform: rotate(90deg);
      color: var(--fg);
    }
    .viz-col {
      width: 28%;
      min-width: 160px;
    }
    .viz-head {
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .axis {
      position: relative;
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-inline: 6px;
      font-size: 11px;
      color: var(--fg-3);
      line-height: 1;
      padding-bottom: 4px;
      border-bottom: 1px solid var(--line-strong);
    }
    .axis-ref {
      position: absolute;
      bottom: -3px;
      width: 1px;
      height: 5px;
      background: var(--fg-2);
      transform: translateX(-50%);
    }
    .plot {
      padding-inline: 6px;
    }
    .plot-inner {
      position: relative;
      height: 18px;
    }
    .track {
      position: absolute;
      left: 0;
      right: 0;
      top: 50%;
      height: 2px;
      background: var(--line);
      border-radius: 1px;
      transform: translateY(-50%);
    }
    .iqr {
      position: absolute;
      top: 50%;
      height: 8px;
      min-width: 2px;
      border-radius: 4px;
      background: color-mix(in srgb, var(--fg) 18%, var(--surface));
      transform: translateY(-50%);
    }
    .ref {
      position: absolute;
      top: 1px;
      bottom: 1px;
      width: 0;
      border-left: 1.5px dashed var(--fg-3);
      transform: translateX(-50%);
    }
    .avg-dot {
      position: absolute;
      top: 50%;
      width: 10px;
      height: 10px;
      border-radius: 50%;
      background: var(--accent);
      border: 2px solid var(--surface);
      box-shadow: 0 0 0 1px color-mix(in srgb, var(--fg) 16%, transparent);
      transform: translate(-50%, -50%);
    }
    .pick:hover .avg-dot,
    .pick.on .avg-dot {
      border-color: var(--hover);
    }
    .who td {
      white-space: normal;
      padding-top: 8px;
      padding-bottom: 10px;
      background: var(--hover);
    }
    .who-head {
      font-size: 12px;
      margin-bottom: 6px;
    }
    .chip {
      display: inline-block;
      margin: 2px 8px 2px 0;
      font-size: 12px;
    }
    .legend-bar {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: 8px 16px;
      padding: 8px 16px;
      font-size: 12px;
    }
    .legend-items {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 6px 16px;
    }
    .legend-item {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .swatch-dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--accent);
      display: inline-block;
    }
    .swatch-iqr {
      width: 14px;
      height: 7px;
      border-radius: 3px;
      background: color-mix(in srgb, var(--fg) 18%, var(--surface));
      display: inline-block;
    }
    .swatch-ref {
      width: 0;
      height: 10px;
      border-left: 1.5px dashed var(--fg-3);
      display: inline-block;
    }
    .visually-hidden {
      position: absolute !important;
      clip-path: inset(50%) !important;
      overflow: hidden !important;
      width: 1px !important;
      height: 1px !important;
      margin: -1px !important;
      padding: 0 !important;
      border: 0 !important;
      white-space: nowrap !important;
    }
    @container (width < 640px) {
      .groups,
      .groups tbody,
      .groups tr,
      .groups th,
      .groups td {
        display: block;
      }
      .groups thead {
        display: none;
      }
      .groups tr.pick {
        padding: 8px 0;
        border-bottom: 1px solid var(--line);
      }
      .groups tbody th,
      .groups td {
        border-bottom: 0;
        padding: 4px 16px;
        white-space: normal;
      }
      .groups tbody td.r {
        display: flex;
        justify-content: space-between;
        align-items: baseline;
        text-align: right;
      }
      .groups tbody td.col-n::before {
        content: var(--col-n) ': ';
        font-family: var(--ub-font);
        color: var(--fg-2);
        font-size: 12px;
      }
      .groups tbody td.col-avg::before {
        content: var(--col-avg) ': ';
        font-family: var(--ub-font);
        color: var(--fg-2);
        font-size: 12px;
      }
      .groups tbody td.col-iqr::before {
        content: var(--col-iqr) ': ';
        font-family: var(--ub-font);
        color: var(--fg-2);
        font-size: 12px;
      }
      .groups tbody td.col-any::before {
        content: var(--col-any) ': ';
        font-family: var(--ub-font);
        color: var(--fg-2);
        font-size: 12px;
      }
      .viz-col {
        width: auto;
        min-width: 0;
      }
    }
  `,
})
export class ComparePanel {
  /** The subject field the workflows share. */
  readonly field = input.required<string>();
  readonly workflows = input.required<readonly WorkflowDto[]>();

  private readonly data = inject(DataService);
  private readonly cohort = inject(Cohort);
  private readonly filters = inject(FilterState);
  /** What the top bar's conditions did to the comparison, in words; empty without conditions. */
  protected readonly cohortNote = signal('');
  protected readonly uid = ++nextCompareId;
  protected readonly most = MAX_SUBJECTS;
  protected readonly sharePct = formatShare;

  protected readonly x = signal('');
  protected readonly y = signal('');
  protected readonly open = signal<string | null>(null);

  private readonly linked = computed(() => linkedBy(this.workflows(), this.field()));
  protected readonly singular = computed(() => {
    const l = this.linked()[0];
    const label =
      (l ? datasetOf(this.workflows().find((w) => w.id === l.id)).subject?.label : 'subject') ??
      'subject';
    return label.toLowerCase();
  });
  protected readonly many = computed(() => {
    const l = this.linked()[0];
    const label =
      (l ? datasetOf(this.workflows().find((w) => w.id === l.id)).subject?.label : 'subject') ??
      'subject';
    return plural(label).toLowerCase();
  });

  /** Everything the linked workflows can say about one subject. */
  protected readonly columns = computed<Column[]>(() =>
    this.linked().flatMap((l) => {
      const w = this.workflows().find((x) => x.id === l.id);
      return w ? columnsOf(l.id, datasetOf(w), { one: l.one, many: l.many }) : [];
    }),
  );
  protected readonly numeric = computed(() => this.columns().filter((c) => c.numeric));

  protected readonly onlyRelated = signal(true);

  /** Every number that could be looked at for the chosen grouping. */
  private readonly candidates = computed(() => {
    const xc = this.xCol();
    return this.numeric().filter((c) => c.name !== xc?.name);
  });

  /** Every candidate compared against the grouping, related ones first, strongest first. */
  protected readonly screen = resource({
    params: () => {
      const x = this.xCol();
      const candidates = this.candidates();
      return x && candidates.length
        ? {
            x,
            candidates,
            field: this.field(),
            many: this.many(),
            // The top bar's time and conditions: a change reads the join again.
            filter: JSON.stringify(this.filters.filter()),
          }
        : undefined;
    },
    loader: async ({ params }): Promise<Option[]> => {
      // Each condition adds a column to the request, and a request holds 8 columns.
      const conditions = Math.min(this.filters.filter().where.length, 5);
      const batches = chunkColumns(params.candidates, MAX_JOIN_COLUMNS - 1 - conditions);
      const narrowed = await Promise.all(
        batches.map((batch) =>
          this.cohort.narrow({ columns: [params.x, ...batch].map(toRequest) }),
        ),
      );
      this.cohortNote.set(cohortSentence(narrowed[0]?.query));
      const dtos = await Promise.all(narrowed.map((n) => this.data.join(n.request)));
      const options: Option[] = [];
      batches.forEach((batch, i) => {
        for (const column of batch) {
          options.push({ column, answer: answer(dtos[i].items, params.x, column, params.many) });
        }
      });
      this.open.set(null);
      const related = options
        .filter((o) => o.answer.relevance.related)
        .sort((a, b) => b.answer.relevance.score - a.answer.relevance.score);
      return [...related, ...options.filter((o) => !o.answer.relevance.related)];
    },
  });

  protected readonly relatedOptions = computed(() =>
    (this.screen.value() ?? []).filter((o) => o.answer.relevance.related),
  );
  protected readonly unrelatedOptions = computed(() =>
    (this.screen.value() ?? []).filter((o) => !o.answer.relevance.related),
  );
  protected readonly visibleOptions = computed(() =>
    this.onlyRelated() ? this.relatedOptions() : (this.screen.value() ?? []),
  );

  /** The pick if it is still on offer, else the strongest related field, else a sensible start. */
  private readonly selectedOption = computed<Option | null>(() => {
    if (this.screen.isLoading()) return null;
    const visible = this.visibleOptions();
    const picked = visible.find((o) => o.column.name === this.y());
    if (picked) return picked;
    if (this.onlyRelated()) return visible[0] ?? null;
    return (
      this.relatedOptions()[0] ??
      visible.find(
        (o) => o.column.kind === 'count' && o.column.workflow !== this.xCol()?.workflow,
      ) ??
      visible[0] ??
      null
    );
  });
  protected readonly yCol = computed(() => this.selectedOption()?.column);
  protected readonly currentAnswer = computed(() => this.selectedOption()?.answer ?? null);

  protected optionLabel(o: Option): string {
    return o.answer.relevance.related
      ? `${o.column.label} — ${o.answer.relevance.tier}`
      : o.column.label;
  }

  protected readonly xCol = computed(() => {
    const cs = this.columns();
    const picked = cs.find((c) => c.name === this.x());
    if (picked) return picked;
    const firstMeasure = cs.find((c) => c.kind === 'mean');
    return firstMeasure ?? cs[0];
  });

  protected readonly xShort = computed(() => {
    const c = this.xCol();
    return c?.shortLabel ?? c?.label ?? '';
  });
  protected readonly yShort = computed(() => {
    const c = this.yCol();
    return c?.shortLabel ?? c?.label ?? '';
  });
  protected readonly ySingular = computed(() => this.yCol()?.one ?? this.yShort());

  protected readonly hint = computed(() => {
    const xc = this.xCol();
    if (!xc) return '';
    if (!this.yCol()) return `Comparing by ${this.xShort()}`;
    return xc.numeric
      ? `Do ${this.many()} with higher ${this.xShort()} have different ${this.yShort()}?`
      : `How ${this.yShort()} differ by ${this.xShort()}`;
  });

  protected message(): string {
    const e = this.screen.error() as { error?: { detail?: string }; message?: string } | undefined;
    return 'The comparison could not be loaded. ' + (e?.error?.detail ?? e?.message ?? '');
  }

  protected toggle(label: string): void {
    this.open.update((o) => (o === label ? null : label));
  }

  protected fmt(v: number): string {
    return formatMetric(v, this.yCol());
  }

  protected cap(s: string): string {
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  protected cssStr(s: string): string {
    return JSON.stringify(s);
  }

  protected groupShare(g: Group, a: Answer): string {
    return formatShare(a.left.used > 0 ? g.n / a.left.used : 0);
  }

  protected missingText(noX: number, noY: number): string {
    const parts: string[] = [];
    if (noX) parts.push(`${noX} without ${this.xShort()}`);
    if (noY) parts.push(`${noY} without ${this.yShort()}`);
    return parts.join(', ');
  }

  protected pctPos(value: number, scale: Scale): number {
    const span = scale.max - scale.min;
    if (!Number.isFinite(value) || span <= 0) return 0;
    return Math.max(0, Math.min(100, ((value - scale.min) / span) * 100));
  }

  protected iqrWidth(g: Group, scale: Scale): number {
    const lo = this.pctPos(g.q1, scale);
    const hi = this.pctPos(g.q3, scale);
    return Math.max(0, hi - lo);
  }

  protected tip(g: Group, a: Answer): string {
    const lines = [
      g.label,
      `${g.n.toLocaleString()} ${g.n === 1 ? this.singular() : this.many()} (${this.groupShare(g, a)})`,
      `Average: ${this.fmt(g.mean)} (overall ${this.fmt(a.overall?.mean ?? NaN)})`,
      `Middle 50%: ${this.fmt(g.q1)}–${this.fmt(g.q3)} (median ${this.fmt(g.median)})`,
    ];
    if (this.yCol()?.kind === 'count') {
      lines.push(`With ≥1 ${this.ySingular()}: ${formatShare(g.shareAbove0)}`);
    }
    return lines.join('\n');
  }
}
