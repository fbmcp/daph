// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  OnChanges,
  input,
  output,
  untracked,
  viewChild,
} from '@angular/core';
import type { QueryFilter } from '../data/models/analytics';
import type { Row } from '../data/models/records';
import { RowsTableBloc } from './rows-table.bloc';
import { SegPill } from '../ui/seg-pill';
import {
  FormattedRowTime,
  formatRowTime,
  pageBounds,
  plainFields,
  RowField,
  RowSummary,
  summarizeRow,
} from './view';
import { RuleRowSummary, summarizeRuleRow } from './rules';

const PAGE_SIZES = [25, 50, 100] as const;
const numberFormat = new Intl.NumberFormat();

interface RowView {
  raw: Row;
  time: FormattedRowTime;
  summary: RowSummary;
  /** Set for a rule row: its outcome, duration and captures. */
  rule?: RuleRowSummary;
  /** Set for a plain list: the named fields. */
  plain?: { label: string; value: string }[];
}

/**
 * Paginated table of matched rows, newest first. It has no filters of its own: the page's filter bar
 * decides what it lists. With `source` it pages through rows it is given instead (the sandbox's matches)
 * and never calls the API.
 */
@Component({
  selector: 'app-rows-table',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [RowsTableBloc],
  imports: [SegPill],
  template: `
    <section class="panel">
      <div class="panel-head">
        <div class="title">
          <h2>
            @if (rule(); as r) {
              Found by <span class="mono faint">{{ r }}</span>
            } @else {
              {{ capital(noun().many) }}
            }
          </h2>
          @if (total() !== null) {
            <span class="faint count"
              ><span class="data">{{ fmt(total()!) }}</span> {{ totalNoun() }}</span
            >
          }
        </div>
        @if (!fields()) {
          <div class="seg" appSegPill role="group" aria-label="Row display mode">
            <button
              [class.on]="mode() === 'parsed'"
              (click)="bloc.add({ type: 'modeSet', mode: 'parsed' })"
            >
              Parsed
            </button>
            <button
              [class.on]="mode() === 'raw'"
              (click)="bloc.add({ type: 'modeSet', mode: 'raw' })"
            >
              Raw
            </button>
          </div>
        }
      </div>

      <div class="progress-track" [class.active]="loading()" aria-hidden="true">
        <div class="progress-bar"></div>
      </div>

      <div class="cols" [style.--cols]="gridCols()" aria-hidden="true">
        @if (!untimed()) {
          <span>{{ rule() ? 'Start (UTC)' : 'Time (UTC)' }}</span>
        }
        @if (!fields()) {
          <span>{{ sourceLabel() }}</span>
          @if (!rule()) {
            <span>Workflow</span>
          }
        }
        @if (rule()) {
          <span>Outcome</span>
          <span>Duration</span>
        } @else if (showLevel()) {
          <span>Level</span>
        }
        <span>{{ mode() === 'raw' ? 'Raw line' : 'Details' }}</span>
        <span></span>
      </div>

      @if (error(); as e) {
        <div class="error-box" style="margin: 16px">{{ e }}</div>
      } @else if (rows().length === 0 && !loading()) {
        <div class="empty muted">
          <p>
            No {{ rule() ? 'cases' : noun().many }}
            {{
              narrowed()
                ? 'match these filters.'
                : source()
                  ? 'in this run.'
                  : untimed()
                    ? 'yet.'
                    : 'in this range.'
            }}
          </p>
        </div>
      } @else {
        <div #listEl class="list" [class.dim]="loading()">
          @for (r of rows(); track r.raw.id) {
            <div
              class="row"
              [class.flat]="!!fields()"
              [attr.role]="fields() ? null : 'button'"
              [attr.tabindex]="fields() ? null : 0"
              [style.--cols]="gridCols()"
              [class.sel]="String(r.raw.id) === selected()"
              (click)="pick(r.raw)"
              (keydown.enter)="pick(r.raw)"
              (keydown.space)="$event.preventDefault(); pick(r.raw)"
            >
              @if (!untimed()) {
                <span class="time mono" [title]="r.time.full">
                  <span class="faint">{{ r.time.date }}</span>
                  @if (r.time.clock && !fields()) {
                    <span> {{ r.time.clock }}</span>
                  }
                  @if (r.time.ms && !fields()) {
                    <span class="faint">{{ r.time.ms }}</span>
                  }
                </span>
              }

              @if (!fields()) {
                <span class="mono" [title]="r.raw.terminal || ''">{{ r.raw.terminal || '—' }}</span>
                @if (!rule()) {
                  <span class="muted mono" [title]="r.raw.workflow">{{ r.raw.workflow }}</span>
                }
              }

              @if (r.rule; as rr) {
                <span>
                  @if (rr.outcome) {
                    <span class="lvl" [attr.data-kind]="rr.kind">{{ rr.label }}</span>
                  }
                </span>
                <span class="mono">{{ rr.duration }}</span>
              } @else if (showLevel()) {
                <span>
                  @if (r.summary.level) {
                    <span class="lvl" [attr.data-kind]="r.summary.levelKind">{{
                      r.summary.level
                    }}</span>
                  }
                </span>
              }

              <span
                class="details"
                [title]="
                  r.plain ? '' : mode() === 'raw' ? r.raw.raw : r.summary.message || r.raw.raw
                "
              >
                @if (r.plain) {
                  @for (p of r.plain; track p.label) {
                    <span class="kv"
                      ><span class="k">{{ p.label }}</span
                      >&ngsp;<span class="v">{{ p.value }}</span></span
                    >
                  }
                } @else if (mode() === 'parsed' && r.rule; as rr) {
                  @if (rr.failedStep) {
                    <span class="kv mono"
                      ><span class="k">failed at</span>&ngsp;<span class="v">{{
                        rr.failedStep
                      }}</span></span
                    >
                  }
                  @for (p of rr.captures; track p.key) {
                    <span class="kv mono"
                      ><span class="k">{{ p.key }}</span
                      ><span class="eq">=</span><span class="v">{{ p.value }}</span></span
                    >
                  }
                  @if (!rr.failedStep && rr.captures.length === 0) {
                    <span class="msg-raw mono">{{ r.raw.raw }}</span>
                  }
                } @else if (mode() === 'parsed' && r.summary.hasStructured) {
                  @if (r.summary.message) {
                    <span class="msg-text mono">{{ r.summary.message }}</span>
                  }
                  @for (p of r.summary.pairs; track p.key) {
                    <span class="kv mono"
                      ><span class="k">{{ p.key }}</span
                      ><span class="eq">=</span><span class="v">{{ p.value }}</span></span
                    >
                  }
                } @else {
                  <span class="msg-raw mono">{{ r.raw.raw }}</span>
                }
              </span>

              @if (!fields()) {
                <span class="actions">
                  <button
                    type="button"
                    class="act-btn"
                    [title]="copiedId() === String(r.raw.id) ? 'Copied raw line' : 'Copy raw line'"
                    [attr.aria-label]="'Copy raw line for row ' + r.raw.id"
                    (click)="copyRaw($event, r.raw)"
                  >
                    @if (copiedId() === String(r.raw.id)) {
                      <svg
                        viewBox="0 0 24 24"
                        width="13"
                        height="13"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2"
                      >
                        <path d="M5 13l4 4L19 7" />
                      </svg>
                    } @else {
                      <svg
                        viewBox="0 0 24 24"
                        width="13"
                        height="13"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="1.8"
                      >
                        <rect x="9" y="9" width="11" height="11" rx="2" />
                        <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                      </svg>
                    }
                  </button>
                  <svg
                    class="chev"
                    viewBox="0 0 24 24"
                    width="14"
                    height="14"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.8"
                    aria-hidden="true"
                  >
                    <path d="m9 6 6 6-6 6" />
                  </svg>
                </span>
              }
            </div>
          }
        </div>
      }

      @if (total() !== null) {
        <div class="pager">
          <div class="pager-info">
            <span class="muted">
              @if (total() === 0) {
                <span class="data">0</span> rows
              } @else {
                Showing
                <span class="data">{{ fmt(bounds().start) }}–{{ fmt(bounds().end) }}</span> of
                <span class="data">{{ fmt(total()!) }}</span>
              }
            </span>
            <select
              class="input small"
              aria-label="Records per page"
              [value]="pageSize()"
              (change)="setPageSize(+$any($event.target).value)"
            >
              @for (s of pageSizes; track s) {
                <option [value]="s" [selected]="pageSize() === s">{{ s }} / page</option>
              }
            </select>
          </div>
          <nav class="pager-nav" aria-label="Records pagination">
            <button
              type="button"
              class="btn small"
              [disabled]="loading() || bounds().page <= 1"
              (click)="goToPage(1)"
              title="First page"
              aria-label="First page"
            >
              «
            </button>
            <button
              type="button"
              class="btn small"
              [disabled]="loading() || bounds().page <= 1"
              (click)="goToPage(bounds().page - 1)"
              title="Previous page"
              aria-label="Previous page"
            >
              Prev
            </button>
            <span class="page-jump muted">
              Page
              <input
                class="input small mono page-num"
                type="number"
                min="1"
                [max]="bounds().pages"
                aria-label="Page number"
                [value]="bounds().page"
                (change)="goToPage(+$any($event.target).value)"
              />
              of <span class="mono">{{ fmt(bounds().pages) }}</span>
            </span>
            <button
              type="button"
              class="btn small"
              [disabled]="loading() || bounds().page >= bounds().pages"
              (click)="goToPage(bounds().page + 1)"
              title="Next page"
              aria-label="Next page"
            >
              Next
            </button>
            <button
              type="button"
              class="btn small"
              [disabled]="loading() || bounds().page >= bounds().pages"
              (click)="goToPage(bounds().pages)"
              title="Last page"
              aria-label="Last page"
            >
              »
            </button>
          </nav>
        </div>
      }
    </section>
  `,
  styles: `
    :host {
      display: block;
      margin-top: 16px;
    }
    .title {
      display: flex;
      align-items: baseline;
      gap: 10px;
      flex-wrap: wrap;
    }
    .count {
      font-size: var(--fs-xs);
    }
    .progress-track {
      height: 2px;
      overflow: hidden;
    }
    .progress-bar {
      height: 100%;
      opacity: 0;
      background: linear-gradient(90deg, transparent 0%, var(--fg) 50%, transparent 100%);
      background-size: 200% 100%;
      transition: opacity var(--t-fast) var(--ease);
    }
    .progress-track.active .progress-bar {
      opacity: 0.45;
      animation: shimmer 1.1s linear infinite;
    }
    .cols,
    .row {
      display: grid;
      grid-template-columns: var(--cols);
      gap: 12px;
      align-items: center;
      padding: 0 16px;
    }
    .cols {
      height: 34px;
      border-bottom: 1px solid var(--line);
      color: var(--fg-2);
      font-size: var(--fs-xs);
    }
    .list {
      max-height: 520px;
      overflow-y: auto;
      transition: opacity var(--t-fast) var(--ease);
    }
    .list.dim {
      opacity: 0.55;
    }
    .row {
      height: 36px;
      border-bottom: 1px solid var(--line);
      cursor: pointer;
      white-space: nowrap;
      transition: background var(--t-fast) var(--ease);
    }
    .row > span {
      overflow: hidden;
      text-overflow: ellipsis;
    }
    /* A plain list: nothing opens, and every field shows. */
    .row.flat {
      height: auto;
      min-height: 36px;
      padding-block: 7px;
      cursor: default;
    }
    .flat .details {
      flex-wrap: wrap;
    }
    .flat .kv {
      max-width: 100%;
      gap: 6px;
    }
    .row:hover,
    .row:focus-visible,
    .row.sel {
      background: var(--hover);
    }
    .row.sel {
      box-shadow: inset 2px 0 0 var(--fg);
    }
    .time {
      font-size: var(--fs-xs);
      letter-spacing: -0.01em;
    }
    .lvl {
      display: inline-flex;
      align-items: center;
      height: 20px;
      padding: 0 7px;
      border-radius: var(--r-pill);
      border: 1px solid var(--line-strong);
      background: var(--bg);
      font-family: var(--ub-mono);
      font-size: var(--fs-2xs);
      font-weight: var(--fw-medium);
      color: var(--fg-2);
    }
    .lvl[data-kind='error'] {
      border-color: color-mix(in srgb, var(--danger) 35%, transparent);
      background: color-mix(in srgb, var(--danger) 8%, transparent);
      color: var(--danger);
    }
    .lvl[data-kind='info'] {
      border-color: color-mix(in srgb, var(--ok) 40%, transparent);
      background: color-mix(in srgb, var(--ok) 8%, transparent);
      color: var(--ok);
    }
    .lvl[data-kind='warn'] {
      border-color: color-mix(in srgb, var(--warn) 45%, transparent);
      background: color-mix(in srgb, var(--warn) 10%, transparent);
      color: var(--warn);
    }
    .details {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }
    .msg-text,
    .msg-raw {
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .msg-raw {
      color: var(--fg-2);
    }
    .kv {
      display: inline-flex;
      flex: none;
      max-width: 240px;
      overflow: hidden;
      text-overflow: ellipsis;
      padding: 1px 6px;
      border-radius: 4px;
      border: 1px solid var(--line);
      background: var(--bg);
      font-size: var(--fs-xs);
    }
    .kv .k,
    .kv .eq {
      color: var(--fg-3);
    }
    .kv .v {
      color: var(--fg-2);
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .actions {
      display: inline-flex;
      align-items: center;
      justify-content: flex-end;
      gap: 4px;
      overflow: visible !important;
    }
    .act-btn {
      display: inline-grid;
      place-items: center;
      width: 24px;
      height: 24px;
      border: 1px solid transparent;
      border-radius: var(--r-sm);
      background: transparent;
      color: var(--fg-3);
      opacity: 0;
      cursor: pointer;
    }
    .row:hover .act-btn,
    .row:focus-within .act-btn,
    .row.sel .act-btn {
      opacity: 1;
    }
    .act-btn:hover {
      background: var(--surface);
      border-color: var(--line-strong);
      color: var(--fg);
    }
    .chev {
      color: var(--fg-3);
      opacity: 0.45;
    }
    .row:hover .chev,
    .row.sel .chev {
      opacity: 1;
    }
    .pager {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      flex-wrap: wrap;
      padding: 10px 16px;
      border-top: 1px solid var(--line);
      font-size: var(--fs-sm);
    }
    .pager-info,
    .pager-nav,
    .page-jump {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .pager-info .input {
      height: 26px;
      font-size: var(--fs-xs);
    }
    .page-num {
      width: 68px;
      height: 26px;
      padding: 0 6px;
      text-align: center;
    }
    .empty {
      padding: 40px 16px;
      text-align: center;
    }
    .empty p {
      margin: 0;
    }
    /* Narrow screens: each row is a card, and nothing scrolls sideways. */
    @media (max-width: 760px) {
      .cols {
        display: none;
      }
      .row {
        position: relative;
        display: flex;
        flex-wrap: wrap;
        gap: 4px 10px;
        height: auto;
        padding: 10px 48px 10px 16px;
      }
      .row > .details {
        order: 1;
        flex: 0 0 100%;
        flex-wrap: wrap;
      }
      .kv {
        max-width: 100%;
      }
      .actions {
        position: absolute;
        top: 8px;
        right: 12px;
      }
      .pager-nav {
        flex-wrap: wrap;
      }
      .act-btn {
        opacity: 1;
      }
      .chev {
        display: none;
      }
    }
  `,
})
export class RowsTable implements OnChanges {
  readonly workflow = input<string>();
  /** A rule's name: the table lists its rule rows, one per case (sent as `Rule`). */
  readonly rule = input<string>();
  readonly terminal = input<string>();
  /** The time range; needed unless `source` is set. */
  readonly from = input<number>(0);
  readonly to = input<number>(0);
  /** Rows of records workflows: list every row, with or without a time, and show no time column. */
  readonly untimed = input(false);
  /** What a row is called (`dataset.labels`), e.g. grade and grades; "record" when left out. */
  readonly words = input<{ one: string; many: string }>();
  /** What a source is called in the workflow's dataset, e.g. "Site". */
  readonly sourceLabel = input('Source');
  /** Rows to show instead of loading them: the table only pages through these. */
  readonly source = input<readonly Row[]>();
  /** Free text every row must hold (sent as `Text`). */
  readonly text = input('');
  readonly selected = input<string>();
  /** Attribute values every row must have, such as a picked category value (sent as `Attrs`). */
  readonly attrs = input<Record<string, string>>();
  /** Conditions on fields, as the charts use them. */
  readonly filters = input<readonly QueryFilter[]>();
  /** Show only these fields, by their names: a list for people who never need the stored line. */
  readonly fields = input<readonly RowField[]>();
  readonly open = output<string>();

  protected readonly bloc = inject(RowsTableBloc);
  private readonly listEl = viewChild<ElementRef<HTMLElement>>('listEl');
  protected readonly String = String;
  protected readonly pageSizes = PAGE_SIZES;

  protected readonly mode = computed(() => this.bloc.state().mode);
  protected readonly page = computed(() => this.bloc.state().page);
  protected readonly pageSize = computed(() => this.bloc.state().pageSize);
  protected readonly items = computed(() => this.bloc.state().items);
  protected readonly total = computed(() => this.bloc.state().total);
  protected readonly loading = computed(() => this.bloc.state().loading);
  protected readonly error = computed(() => this.bloc.state().error);
  protected readonly copiedId = computed(() => this.bloc.state().copiedId);

  /** Something beyond the time range narrows the list. */
  protected readonly narrowed = computed(
    () =>
      !!(
        this.workflow() ||
        this.rule() ||
        this.terminal() ||
        this.text() ||
        this.attrs() ||
        this.filters()?.length
      ),
  );

  protected readonly bounds = computed(() =>
    pageBounds(this.page(), this.pageSize(), this.total() ?? 0),
  );

  protected readonly rows = computed<RowView[]>(() =>
    this.items().map((raw) => ({
      raw,
      time: formatRowTime(raw.ts),
      summary: summarizeRow(raw),
      rule: raw.rule ? summarizeRuleRow(raw) : undefined,
      plain: this.fields() && plainFields(raw, this.fields()!),
    })),
  );

  protected pick(r: Row): void {
    if (!this.fields()) this.open.emit(String(r.id));
  }

  protected readonly showLevel = computed(() => this.rows().some((r) => r.summary.level !== ''));

  protected readonly gridCols = computed(() => {
    if (this.fields()) return this.untimed() ? 'minmax(0, 1fr)' : '110px minmax(0, 1fr)';
    // A rule's cases belong to the rule, not to a workflow, so they have no workflow column.
    const workflow = this.rule() ? [] : ['148px'];
    const cols = this.untimed() ? ['120px', ...workflow] : ['196px', '88px', ...workflow];
    if (this.rule()) cols.push('92px', '92px');
    else if (this.showLevel()) cols.push('74px');
    cols.push('minmax(0, 1fr)', '48px');
    return cols.join(' ');
  });

  /** What a row is called: the dataset's words when given, else "record". */
  protected readonly noun = computed(() => this.words() ?? { one: 'record', many: 'records' });
  protected readonly totalNoun = computed(() => {
    const one = this.total() === 1;
    if (this.rule()) return one ? 'case' : 'cases';
    return one ? this.noun().one : this.noun().many;
  });
  protected capital(s: string): string {
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  constructor() {
    // A newly shown page starts at its top.
    effect(() => {
      this.items();
      untracked(() => this.listEl()?.nativeElement.scrollTo({ top: 0 }));
    });
  }

  ngOnChanges(): void {
    this.bloc.add({
      type: 'queried',
      query: {
        workflow: this.workflow(),
        rule: this.rule(),
        terminal: this.terminal(),
        from: this.untimed() ? undefined : this.from(),
        to: this.untimed() ? undefined : this.to(),
        text: this.text(),
        attrs: this.attrs(),
        filters: this.filters()?.length ? this.filters() : undefined,
        source: this.source(),
      },
    });
  }

  protected fmt(n: number): string {
    return numberFormat.format(n);
  }

  protected setPageSize(size: number): void {
    this.bloc.add({ type: 'pageSizeSet', size });
  }

  protected goToPage(page: number): void {
    this.bloc.add({ type: 'pageSet', page });
  }

  protected copyRaw(e: Event, r: Row): void {
    e.stopPropagation();
    this.bloc.add({ type: 'rawCopied', id: String(r.id), raw: r.raw });
  }
}
