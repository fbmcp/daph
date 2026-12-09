// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { RowDto } from '../api/generated/models';
import { DataService } from '../core/data';
import { SegPill } from '../ui/seg-pill';
import {
  FormattedRowTime,
  formatRowTime,
  isoParam,
  pageBounds,
  RowSummary,
  summarizeRow,
} from './view';
import { RuleRowSummary, summarizeRuleRow } from './rules';

const PAGE_SIZES = [25, 50, 100] as const;
const numberFormat = new Intl.NumberFormat();

interface RowView {
  raw: RowDto;
  time: FormattedRowTime;
  summary: RowSummary;
  /** Set for a rule row: its outcome, duration and captures. */
  rule?: RuleRowSummary;
}

/**
 * Paginated table of matched rows, newest first. It has no filters of its own: the page's filter bar
 * decides what it lists. With `source` it pages through rows it is given instead (the sandbox's matches)
 * and never calls the API.
 */
@Component({
  selector: 'app-rows-table',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SegPill],
  template: `
    <section class="panel">
      <div class="panel-head">
        <div class="title">
          <h2>
            @if (rule(); as r) {
              Flows <span class="mono faint">{{ r }}</span>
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
        <div class="seg" appSegPill role="group" aria-label="Row display mode">
          <button [class.on]="mode() === 'parsed'" (click)="mode.set('parsed')">Parsed</button>
          <button [class.on]="mode() === 'raw'" (click)="mode.set('raw')">Raw</button>
        </div>
      </div>

      <div class="progress-track" [class.active]="loading()" aria-hidden="true">
        <div class="progress-bar"></div>
      </div>

      <div class="cols" [style.--cols]="gridCols()" aria-hidden="true">
        @if (!untimed()) {
          <span>{{ rule() ? 'Start (UTC)' : 'Time (UTC)' }}</span>
        }
        <span>{{ sourceLabel() }}</span>
        <span>Workflow</span>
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
            No {{ rule() ? 'flows' : noun().many }}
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
              role="button"
              tabindex="0"
              [style.--cols]="gridCols()"
              [class.sel]="String(r.raw.id) === selected()"
              (click)="open.emit(String(r.raw.id))"
              (keydown.enter)="open.emit(String(r.raw.id))"
              (keydown.space)="$event.preventDefault(); open.emit(String(r.raw.id))"
            >
              @if (!untimed()) {
                <span class="time mono" [title]="r.time.full">
                  <span class="faint">{{ r.time.date }}</span>
                  @if (r.time.clock) {
                    <span> {{ r.time.clock }}</span>
                  }
                  @if (r.time.ms) {
                    <span class="faint">{{ r.time.ms }}</span>
                  }
                </span>
              }

              <span class="mono" [title]="r.raw.terminal || ''">{{ r.raw.terminal || '—' }}</span>
              <span class="muted mono" [title]="r.raw.workflow">{{ r.raw.workflow }}</span>

              @if (r.rule; as rr) {
                <span>
                  @if (rr.outcome) {
                    <span class="lvl" [attr.data-kind]="rr.kind">{{ rr.outcome }}</span>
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
                [title]="mode() === 'raw' ? r.raw.raw : r.summary.message || r.raw.raw"
              >
                @if (mode() === 'parsed' && r.rule; as rr) {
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
      font-size: 12px;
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
      font-size: 12px;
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
    .row:hover,
    .row:focus-visible,
    .row.sel {
      background: var(--hover);
    }
    .row.sel {
      box-shadow: inset 2px 0 0 var(--fg);
    }
    .time {
      font-size: 12px;
      letter-spacing: -0.01em;
    }
    .lvl {
      display: inline-flex;
      align-items: center;
      height: 20px;
      padding: 0 7px;
      border-radius: 999px;
      border: 1px solid var(--line-strong);
      background: var(--bg);
      font-family: var(--ub-mono);
      font-size: 10.5px;
      font-weight: 500;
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
      font-size: 11.5px;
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
      font-size: 12.5px;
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
      font-size: 12px;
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
export class RowsTable {
  readonly workflow = input<string>();
  /** A rule's name: the table lists its rule rows, one per instance (sent as `Rule`). */
  readonly rule = input<string>();
  readonly terminal = input<string>();
  /** The time range; needed unless `source` is set. */
  readonly from = input<number>(0);
  readonly to = input<number>(0);
  /** Rows of records workflows: list every row, with or without a time, and show no time column. */
  readonly untimed = input(false);
  /** What a row is called (`dataset.labels`), e.g. grade and grades; "record" when left out. */
  readonly words = input<{ one: string; many: string }>();
  /** What a source is called in the workflow's dataset, e.g. "School". */
  readonly sourceLabel = input('Source');
  /** Rows to show instead of loading them: the table only pages through these. */
  readonly source = input<readonly RowDto[]>();
  /** Free text every row must hold (sent as `Text`). */
  readonly text = input('');
  readonly selected = input<string>();
  /** Attribute values every row must have, such as a picked category value (sent as `Attrs`). */
  readonly attrs = input<Record<string, string>>();
  readonly open = output<string>();

  private readonly data = inject(DataService);
  private readonly listEl = viewChild<ElementRef<HTMLElement>>('listEl');
  protected readonly String = String;
  protected readonly pageSizes = PAGE_SIZES;

  protected readonly mode = signal<'parsed' | 'raw'>('parsed');
  protected readonly page = signal(1);
  protected readonly pageSize = signal<number>(50);
  protected readonly items = signal<RowDto[]>([]);
  protected readonly total = signal<number | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly copiedId = signal<string | null>(null);

  /** Something beyond the time range narrows the list. */
  protected readonly narrowed = computed(
    () => !!(this.workflow() || this.rule() || this.terminal() || this.text() || this.attrs()),
  );

  private readonly effectiveFilter = computed(() => ({
    wf: this.workflow(),
    rule: this.rule(),
    t: this.terminal(),
    from: this.untimed() ? undefined : this.from(),
    to: this.untimed() ? undefined : this.to(),
    text: this.text(),
    attrs: this.attrs() ? JSON.stringify(this.attrs()) : undefined,
    source: this.source(),
  }));

  protected readonly bounds = computed(() =>
    pageBounds(this.page(), this.pageSize(), this.total() ?? 0),
  );

  protected readonly rows = computed<RowView[]>(() =>
    this.items().map((raw) => ({
      raw,
      time: formatRowTime(raw.ts),
      summary: summarizeRow(raw),
      rule: raw.rule ? summarizeRuleRow(raw) : undefined,
    })),
  );

  protected readonly showLevel = computed(() => this.rows().some((r) => r.summary.level !== ''));

  protected readonly gridCols = computed(() => {
    const cols = this.untimed() ? ['120px', '148px'] : ['196px', '88px', '148px'];
    if (this.rule()) cols.push('92px', '92px');
    else if (this.showLevel()) cols.push('74px');
    cols.push('minmax(0, 1fr)', '48px');
    return cols.join(' ');
  });

  /** What a row is called: the dataset's words when given, else "record". */
  protected readonly noun = computed(() => this.words() ?? { one: 'record', many: 'records' });
  protected readonly totalNoun = computed(() => {
    const one = this.total() === 1;
    if (this.rule()) return one ? 'flow' : 'flows';
    return one ? this.noun().one : this.noun().many;
  });
  protected capital(s: string): string {
    return s.charAt(0).toUpperCase() + s.slice(1);
  }

  private generation = 0;
  private copyTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.copyTimer));
    // Reset to page 1 whenever any filter changes.
    effect(() => {
      this.effectiveFilter();
      untracked(() => this.page.set(1));
    });

    // Load the active page whenever filters, page, or page size change.
    effect(() => {
      const f = this.effectiveFilter();
      const page = this.page();
      const pageSize = this.pageSize();
      untracked(() => {
        this.generation++;
        if (f.source) this.show(f.source, page, pageSize);
        else void this.load(f, page, pageSize);
      });
    });
  }

  protected fmt(n: number): string {
    return numberFormat.format(n);
  }

  protected setPageSize(size: number): void {
    if (!Number.isFinite(size) || size < 1) return;
    this.pageSize.set(size);
    this.page.set(1);
  }

  protected goToPage(next: number): void {
    if (!Number.isFinite(next)) return;
    const clamped = Math.min(this.bounds().pages, Math.max(1, Math.floor(next)));
    if (clamped !== this.page()) {
      this.page.set(clamped);
    }
  }

  protected copyRaw(e: Event, r: RowDto): void {
    e.stopPropagation();
    void navigator.clipboard?.writeText(r.raw);
    const id = String(r.id);
    this.copiedId.set(id);
    clearTimeout(this.copyTimer);
    this.copyTimer = setTimeout(() => {
      if (this.copiedId() === id) this.copiedId.set(null);
    }, 1500);
  }

  /** One page of given rows: no request, no loading state. */
  private show(source: readonly RowDto[], pageNum: number, pageSize: number): void {
    this.loading.set(false);
    this.error.set(null);
    this.items.set(source.slice((pageNum - 1) * pageSize, pageNum * pageSize));
    this.total.set(source.length);
    this.listEl()?.nativeElement.scrollTo({ top: 0 });
  }

  private async load(
    f: {
      wf?: string;
      rule?: string;
      t?: string;
      from?: number;
      to?: number;
      text: string;
      attrs?: string;
    },
    pageNum: number,
    pageSize: number,
  ): Promise<void> {
    const generation = this.generation;
    this.loading.set(true);
    this.error.set(null);
    try {
      const res = await this.data.rows({
        Workflow: f.wf,
        Rule: f.rule,
        Terminal: f.t,
        From: f.from === undefined ? undefined : isoParam(f.from),
        To: f.to === undefined ? undefined : isoParam(f.to),
        Text: f.text || undefined,
        Attrs: f.attrs,
        Page: pageNum,
        PageSize: pageSize,
      });
      if (generation !== this.generation) return;
      this.items.set(res.items);
      this.total.set(Number(res.total));
      this.listEl()?.nativeElement.scrollTo({ top: 0 });
    } catch (e) {
      if (generation === this.generation)
        this.error.set('The rows could not be loaded. ' + ((e as Error).message ?? ''));
    } finally {
      if (generation === this.generation) this.loading.set(false);
    }
  }
}
