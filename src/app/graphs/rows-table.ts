// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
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
  resolveRowDateRange,
  RowSummary,
  summarizeRow,
} from './view';

const PAGE_SIZES = [25, 50, 100] as const;
const numberFormat = new Intl.NumberFormat();

interface RowView {
  raw: RowDto;
  time: FormattedRowTime;
  summary: RowSummary;
}

/**
 * Paginated table of matched rows for the current view, newest first, with table-level
 * filters for workflow, terminal, UTC date, and free-text search.
 */
@Component({
  selector: 'app-rows-table',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SegPill],
  template: `
    <section class="panel">
      <div class="panel-head">
        <div class="title">
          <h2>Rows</h2>
          @if (totalText(); as count) {
            <span class="faint mono count">{{ count }}</span>
          }
        </div>
        <div class="seg" appSegPill role="group" aria-label="Row display mode">
          <button [class.on]="mode() === 'parsed'" (click)="mode.set('parsed')">Parsed</button>
          <button [class.on]="mode() === 'raw'" (click)="mode.set('raw')">Raw</button>
        </div>
      </div>

      <div class="filters" role="search" aria-label="Filter rows">
        <select
          class="input f-wf"
          aria-label="Filter rows by workflow"
          [value]="localWorkflow()"
          (change)="setLocalWorkflow($any($event.target).value)"
        >
          <option value="">
            {{ workflow() ? 'View: ' + workflow() : 'All workflows' }}
          </option>
          @for (w of workflows(); track w) {
            <option [value]="w" [selected]="localWorkflow() === w">{{ w }}</option>
          }
        </select>

        <input
          class="input f-term mono"
          type="text"
          list="rows-terminal-list"
          [placeholder]="terminal() ? 'View: ' + terminal() : 'Terminal…'"
          aria-label="Filter rows by terminal"
          [value]="terminalInput()"
          (input)="onTerminalInput($any($event.target).value)"
          (keydown.escape)="clearTerminal()"
        />
        <datalist id="rows-terminal-list">
          @for (term of terminals(); track term) {
            <option [value]="term"></option>
          }
        </datalist>

        <input
          class="input f-date mono"
          type="date"
          aria-label="Filter rows by UTC date"
          title="Filter by UTC date"
          [value]="localDate()"
          (change)="setLocalDate($any($event.target).value)"
        />

        <div class="search-wrap">
          <svg
            class="search-icon"
            viewBox="0 0 24 24"
            width="14"
            height="14"
            fill="none"
            stroke="currentColor"
            stroke-width="1.8"
            aria-hidden="true"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-3.5-3.5" />
          </svg>
          <input
            class="input search"
            type="text"
            placeholder="Free text search…"
            aria-label="Filter rows by free text"
            [value]="query()"
            (input)="onQueryInput($any($event.target).value)"
            (keydown.escape)="clearSearch()"
          />
          @if (query()) {
            <button
              type="button"
              class="clear-btn"
              aria-label="Clear search text"
              title="Clear search text"
              (click)="clearSearch()"
            >
              ×
            </button>
          }
        </div>

        @if (hasLocalFilters()) {
          <button type="button" class="btn ghost small" (click)="clearAllFilters()">
            Clear filters
          </button>
        }
      </div>

      <div class="progress-track" [class.active]="loading()" aria-hidden="true">
        <div class="progress-bar"></div>
      </div>

      <div class="cols" [style.grid-template-columns]="gridCols()" aria-hidden="true">
        <span>Time (UTC)</span>
        <span>Terminal</span>
        <span>Workflow</span>
        @if (showLevel()) {
          <span>Level</span>
        }
        <span>{{ mode() === 'raw' ? 'Raw line' : 'Details' }}</span>
        <span></span>
      </div>

      @if (error(); as e) {
        <div class="error-box" style="margin: 16px">{{ e }}</div>
      } @else if (rows().length === 0 && !loading()) {
        <div class="empty muted">
          @if (hasLocalFilters()) {
            <p>No rows match the current table filters.</p>
            <button type="button" class="btn small" (click)="clearAllFilters()">
              Clear filters
            </button>
          } @else {
            <p>No rows in this range.</p>
          }
        </div>
      } @else {
        <div #listEl class="list" [class.dim]="loading()">
          @for (r of rows(); track r.raw.id) {
            <div
              class="row"
              role="button"
              tabindex="0"
              [style.grid-template-columns]="gridCols()"
              [class.sel]="String(r.raw.id) === selected()"
              (click)="open.emit(String(r.raw.id))"
              (keydown.enter)="open.emit(String(r.raw.id))"
              (keydown.space)="$event.preventDefault(); open.emit(String(r.raw.id))"
            >
              <span class="time mono" [title]="r.time.full">
                <span class="faint">{{ r.time.date }}</span>
                @if (r.time.clock) {
                  <span> {{ r.time.clock }}</span>
                }
                @if (r.time.ms) {
                  <span class="faint">{{ r.time.ms }}</span>
                }
              </span>

              <span class="mono" [title]="r.raw.terminal || ''">{{ r.raw.terminal || '—' }}</span>
              <span class="muted" [title]="r.raw.workflow">{{ r.raw.workflow }}</span>

              @if (showLevel()) {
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
                @if (mode() === 'parsed' && r.summary.hasStructured) {
                  @if (r.summary.message) {
                    <span class="msg-text">{{ r.summary.message }}</span>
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
            <span class="muted mono">{{ rangeSummary() }}</span>
            <select
              class="input small"
              aria-label="Rows per page"
              [value]="pageSize()"
              (change)="setPageSize(+$any($event.target).value)"
            >
              @for (s of pageSizes; track s) {
                <option [value]="s" [selected]="pageSize() === s">{{ s }} / page</option>
              }
            </select>
          </div>
          <nav class="pager-nav" aria-label="Rows pagination">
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
    .filters {
      display: flex;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      padding: 10px 16px;
      border-bottom: 1px solid var(--line);
      background: var(--bg);
    }
    .f-wf {
      min-width: 150px;
      max-width: 210px;
    }
    .f-term {
      width: 132px;
    }
    .f-date {
      width: auto;
      padding: 0 8px;
      font-size: 12px;
    }
    .search-wrap {
      position: relative;
      display: flex;
      align-items: center;
      flex: 1 1 200px;
      min-width: 180px;
    }
    .search-icon {
      position: absolute;
      left: 10px;
      color: var(--fg-3);
      pointer-events: none;
    }
    .search {
      width: 100%;
      padding-left: 30px;
      padding-right: 28px;
    }
    .clear-btn {
      position: absolute;
      right: 4px;
      display: inline-grid;
      place-items: center;
      width: 22px;
      height: 22px;
      border: 0;
      border-radius: 50%;
      background: transparent;
      color: var(--fg-3);
      font-size: 15px;
      cursor: pointer;
    }
    .clear-btn:hover {
      background: var(--hover);
      color: var(--fg);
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
      height: 40px;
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
    .lvl[data-kind='warn'] {
      border-color: color-mix(in srgb, var(--s5) 45%, transparent);
      background: color-mix(in srgb, var(--s5) 10%, transparent);
      color: var(--s5);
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
      margin: 0 0 12px;
    }
    .empty p:last-child {
      margin-bottom: 0;
    }
  `,
})
export class RowsTable {
  readonly workflow = input<string>();
  readonly terminal = input<string>();
  readonly from = input.required<number>();
  readonly to = input.required<number>();
  readonly selected = input<string>();
  readonly workflows = input<readonly string[]>([]);
  readonly terminals = input<readonly string[]>([]);
  readonly open = output<string>();
  /** Emits the first page of rows whenever the view reloads, so Values can discover numeric attributes. */
  readonly sampleChange = output<readonly RowDto[]>();

  private readonly data = inject(DataService);
  private readonly listEl = viewChild<ElementRef<HTMLElement>>('listEl');
  protected readonly String = String;
  protected readonly pageSizes = PAGE_SIZES;

  protected readonly mode = signal<'parsed' | 'raw'>('parsed');
  protected readonly localWorkflow = signal('');
  protected readonly terminalInput = signal('');
  protected readonly localTerminal = signal('');
  protected readonly localDate = signal('');
  protected readonly query = signal('');
  protected readonly text = signal('');

  protected readonly page = signal(1);
  protected readonly pageSize = signal<number>(50);
  protected readonly items = signal<RowDto[]>([]);
  protected readonly total = signal<number | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly copiedId = signal<string | null>(null);

  protected readonly hasLocalFilters = computed(
    () =>
      !!(
        this.localWorkflow() ||
        this.terminalInput().trim() ||
        this.localDate() ||
        this.query().trim()
      ),
  );

  private readonly effectiveFilter = computed(() => {
    const range = resolveRowDateRange(this.localDate(), this.from(), this.to());
    return {
      wf: this.localWorkflow() || this.workflow() || undefined,
      t: this.localTerminal() || this.terminal() || undefined,
      from: range.from,
      to: range.to,
      text: this.text(),
    };
  });

  protected readonly bounds = computed(() =>
    pageBounds(this.page(), this.pageSize(), this.total() ?? 0),
  );

  protected readonly rows = computed<RowView[]>(() =>
    this.items().map((raw) => ({
      raw,
      time: formatRowTime(raw.ts),
      summary: summarizeRow(raw),
    })),
  );

  protected readonly showLevel = computed(() => this.rows().some((r) => r.summary.level !== ''));

  protected readonly gridCols = computed(() => {
    const cols = ['196px', '88px', '148px'];
    if (this.showLevel()) cols.push('74px');
    cols.push('minmax(0, 1fr)', '48px');
    return cols.join(' ');
  });

  protected readonly totalText = computed(() => {
    const t = this.total();
    if (t === null) return '';
    const noun = this.hasLocalFilters()
      ? t === 1
        ? 'match'
        : 'matches'
      : t === 1
        ? 'row'
        : 'rows';
    return `${numberFormat.format(t)} ${noun}`;
  });

  protected readonly rangeSummary = computed(() => {
    const t = this.total();
    if (t === null) return '';
    if (t === 0) return '0 rows';
    const b = this.bounds();
    return `Showing ${numberFormat.format(b.start)}–${numberFormat.format(b.end)} of ${numberFormat.format(t)}`;
  });

  private generation = 0;
  private searchTimer?: ReturnType<typeof setTimeout>;
  private termTimer?: ReturnType<typeof setTimeout>;
  private copyTimer?: ReturnType<typeof setTimeout>;

  constructor() {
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
        void this.load(f, page, pageSize);
      });
    });
  }

  protected fmt(n: number): string {
    return numberFormat.format(n);
  }

  protected setLocalWorkflow(value: string): void {
    this.localWorkflow.set(value);
  }

  protected onTerminalInput(value: string): void {
    this.terminalInput.set(value);
    clearTimeout(this.termTimer);
    this.termTimer = setTimeout(() => this.localTerminal.set(value.trim()), 250);
  }

  protected clearTerminal(): void {
    clearTimeout(this.termTimer);
    this.terminalInput.set('');
    this.localTerminal.set('');
  }

  protected setLocalDate(value: string): void {
    this.localDate.set(value);
  }

  protected onQueryInput(value: string): void {
    this.query.set(value);
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.text.set(value.trim()), 250);
  }

  protected clearSearch(): void {
    clearTimeout(this.searchTimer);
    this.query.set('');
    this.text.set('');
  }

  protected clearAllFilters(): void {
    clearTimeout(this.searchTimer);
    clearTimeout(this.termTimer);
    this.localWorkflow.set('');
    this.terminalInput.set('');
    this.localTerminal.set('');
    this.localDate.set('');
    this.query.set('');
    this.text.set('');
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

  private async load(
    f: { wf?: string; t?: string; from: number; to: number; text: string },
    pageNum: number,
    pageSize: number,
  ): Promise<void> {
    const generation = this.generation;
    this.loading.set(true);
    this.error.set(null);
    try {
      const res = await this.data.rows({
        Workflow: f.wf,
        Terminal: f.t,
        From: isoParam(f.from),
        To: isoParam(f.to),
        Text: f.text || undefined,
        Page: pageNum,
        PageSize: pageSize,
      });
      if (generation !== this.generation) return;
      this.items.set(res.items);
      this.total.set(Number(res.total));
      this.listEl()?.nativeElement.scrollTo({ top: 0 });
      if (pageNum === 1 && !this.hasLocalFilters()) {
        this.sampleChange.emit(res.items);
      }
    } catch (e) {
      if (generation === this.generation)
        this.error.set('The rows could not be loaded. ' + ((e as Error).message ?? ''));
    } finally {
      if (generation === this.generation) this.loading.set(false);
    }
  }
}
