// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ScrollingModule } from '@angular/cdk/scrolling';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import { RowDto } from '../api/generated/models';
import { DataService } from '../core/data';
import { isoParam } from './view';

const PAGE = 100;
const numberFormat = new Intl.NumberFormat();

/**
 * The matched rows of the current view, newest first. Only the visible rows are in the DOM
 * (virtual scrolling), and pages load as the list scrolls, so a range with millions of rows stays fast.
 */
@Component({
  selector: 'app-rows-table',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [ScrollingModule],
  template: `
    <section class="panel">
      <div class="panel-head">
        <div class="title">
          <h2>Rows</h2>
          <span class="faint mono">{{ totalText() }}</span>
        </div>
        <input
          class="input search"
          type="search"
          placeholder="Search the raw line…"
          aria-label="Search the raw line"
          [value]="text()"
          (input)="search($any($event.target).value)"
        />
      </div>
      <div class="cols" aria-hidden="true">
        <span>Time (UTC)</span><span>Terminal</span><span>Workflow</span><span>Level</span
        ><span>Message</span>
      </div>
      @if (error(); as e) {
        <div class="error-box" style="margin: 16px">{{ e }}</div>
      } @else if (items().length === 0 && !loading()) {
        <div class="empty muted">No rows in this range.</div>
      } @else {
        <cdk-virtual-scroll-viewport
          itemSize="40"
          class="viewport"
          (scrolledIndexChange)="onScroll($event)"
        >
          <div
            *cdkVirtualFor="let r of items(); trackBy: trackById"
            class="row"
            role="button"
            tabindex="0"
            [class.sel]="String(r.id) === selected()"
            (click)="open.emit(String(r.id))"
            (keydown.enter)="open.emit(String(r.id))"
          >
            <span class="mono">{{ time(r) }}</span>
            <span>{{ r.terminal || '—' }}</span>
            <span class="muted">{{ r.workflow }}</span>
            <span
              ><span class="lvl" [attr.data-level]="level(r)">{{ level(r) }}</span></span
            >
            <span class="msg mono">{{ message(r) }}</span>
          </div>
        </cdk-virtual-scroll-viewport>
      }
      @if (loading()) {
        <div class="loading"><span class="skeleton"></span></div>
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
      gap: 12px;
    }
    .search {
      width: min(320px, 50vw);
    }
    .cols,
    .row {
      display: grid;
      grid-template-columns: 178px 96px 150px 72px minmax(0, 1fr);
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
    .viewport {
      height: 440px;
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
    .row:hover {
      background: var(--hover);
    }
    .row.sel {
      background: var(--hover);
      box-shadow: inset 2px 0 0 var(--fg);
    }
    .msg {
      color: var(--fg-2);
    }
    .lvl {
      font-size: 11px;
      font-weight: 500;
      letter-spacing: 0.04em;
    }
    .lvl[data-level='ERROR'] {
      color: var(--danger);
    }
    .lvl[data-level='WARN'] {
      color: var(--s4);
    }
    .empty {
      padding: 40px 16px;
      text-align: center;
    }
    .loading {
      padding: 8px 16px 12px;
    }
    .loading .skeleton {
      display: block;
      height: 6px;
    }
    @media (max-width: 760px) {
      .cols,
      .row {
        grid-template-columns: 150px 80px minmax(0, 1fr);
      }
      .cols span:nth-child(3),
      .cols span:nth-child(4),
      .row > span:nth-child(3),
      .row > span:nth-child(4) {
        display: none;
      }
    }
  `,
})
export class RowsTable {
  readonly workflow = input<string>();
  readonly terminal = input<string>();
  readonly from = input.required<number>();
  readonly to = input.required<number>();
  readonly selected = input<string>();
  readonly open = output<string>();

  private readonly data = inject(DataService);
  protected readonly String = String;

  protected readonly text = signal('');
  protected readonly items = signal<RowDto[]>([]);
  protected readonly total = signal<number | null>(null);
  protected readonly loading = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly totalText = computed(() => {
    const t = this.total();
    return t === null ? '' : `${numberFormat.format(t)} ${t === 1 ? 'row' : 'rows'}`;
  });

  private page = 0;
  private generation = 0;
  private searchTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    // A new view or search: start over from the first page.
    effect(() => {
      const filter = {
        wf: this.workflow(),
        t: this.terminal(),
        from: this.from(),
        to: this.to(),
        text: this.text(),
      };
      untracked(() => {
        this.generation++;
        this.page = 0;
        this.items.set([]);
        this.total.set(null);
        void this.load(filter);
      });
    });
  }

  protected search(value: string): void {
    clearTimeout(this.searchTimer);
    this.searchTimer = setTimeout(() => this.text.set(value.trim()), 250);
  }

  protected onScroll(index: number): void {
    const t = this.total();
    if (
      !this.loading() &&
      t !== null &&
      this.items().length < t &&
      index > this.items().length - 30
    ) {
      void this.load({
        wf: this.workflow(),
        t: this.terminal(),
        from: this.from(),
        to: this.to(),
        text: this.text(),
      });
    }
  }

  private async load(f: {
    wf?: string;
    t?: string;
    from: number;
    to: number;
    text: string;
  }): Promise<void> {
    const generation = this.generation;
    this.loading.set(true);
    this.error.set(null);
    try {
      const page = await this.data.rows({
        Workflow: f.wf,
        Terminal: f.t,
        From: isoParam(f.from),
        To: isoParam(f.to),
        Text: f.text || undefined,
        Page: this.page + 1,
        PageSize: PAGE,
      });
      if (generation !== this.generation) return; // A newer view started meanwhile.
      this.page++;
      this.items.update((list) => [...list, ...page.items]);
      this.total.set(Number(page.total));
    } catch (e) {
      if (generation === this.generation)
        this.error.set('The rows could not be loaded. ' + ((e as Error).message ?? ''));
    } finally {
      if (generation === this.generation) this.loading.set(false);
    }
  }

  protected trackById = (_: number, r: RowDto) => r.id;

  protected time(r: RowDto): string {
    return r.ts ? r.ts.replace('T', ' ').replace(/(\.\d{3})?Z$/, '') : '—';
  }

  protected level(r: RowDto): string {
    const v =
      (r.attrs as Record<string, unknown>)['level'] ??
      (r.fields as Record<string, unknown>)['level'];
    return typeof v === 'string' ? v.toUpperCase() : '';
  }

  protected message(r: RowDto): string {
    const v =
      (r.fields as Record<string, unknown>)['msg'] ?? (r.attrs as Record<string, unknown>)['msg'];
    return typeof v === 'string' ? v : r.raw;
  }
}
