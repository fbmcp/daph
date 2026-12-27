// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { More, MoreRows } from '../more-rows';

export interface FacetRow {
  /** What a click filters by; empty: there is nothing to filter by, so the row only shows. */
  key: string;
  label?: string;
  value: number;
  formatted: string;
  share?: number;
  badge?: string;
  badgeTone?: 'neutral' | 'ok' | 'warn' | 'danger';
  active?: boolean;
}

/**
 * Reusable interactive cross-filter breakdown panel.
 * Clicking any row emits its key to cross-filter the entire dashboard via `DrillContext`.
 */
@Component({
  selector: 'app-facet-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MoreRows],
  template: `
    <section class="facet" [class.panel]="!embedded()">
      <header class="f-head">
        <div>
          <h3>{{ title() }}</h3>
          @if (subtitle()) {
            <p class="faint sub">{{ subtitle() }}</p>
          }
        </div>
        @if (rows().length > 8) {
          <input
            type="search"
            class="input small search"
            placeholder="Filter…"
            [attr.aria-label]="'Filter ' + title()"
            [value]="query()"
            (input)="search($any($event.target).value)"
          />
        }
        <ng-content select="app-look" />
      </header>

      @if (loading()) {
        <div class="pad"><div class="skeleton" style="height: 160px"></div></div>
      } @else if (visible().length) {
        <ul class="rows">
          @for (r of visible(); track r.key) {
            <li>
              <button
                [disabled]="!r.key"
                type="button"
                class="row-btn"
                [class.active]="!!r.active"
                (click)="pick.emit(r.key)"
              >
                <div class="row-top">
                  <span class="name mono" [title]="r.label ?? r.key">{{ r.label ?? r.key }}</span>
                  <span class="nums mono">
                    @if (r.badge) {
                      <span class="badge" [attr.data-tone]="r.badgeTone ?? 'neutral'">
                        {{ r.badge }}
                      </span>
                    }
                    <span>{{ r.formatted }}</span>
                  </span>
                </div>
                <div class="bar-track">
                  <div
                    class="bar-fill"
                    [style.width.%]="barWidth(r.value)"
                    [attr.data-tone]="r.badgeTone ?? 'neutral'"
                  ></div>
                </div>
              </button>
            </li>
          }
        </ul>
        @if (filtered().length > limit()) {
          <button type="button" class="more-btn muted" (click)="expanded.set(!expanded())">
            {{ expanded() ? 'Show less' : expandText() }}
          </button>
        }
      } @else {
        <p class="muted empty">{{ emptyText() }}</p>
      }
      @if (!loading() && (expanded() || filtered().length <= limit())) {
        <app-more-rows
          [shown]="rows().length"
          [total]="total()"
          [loading]="loadingMore()"
          (more)="showMore()"
        />
      }
      @if (!loading() && footnote()) {
        <p class="faint footnote">{{ footnote() }}</p>
      }
    </section>
  `,
  styles: `
    .facet {
      display: flex;
      flex-direction: column;
      padding: 14px;
      height: 100%;
    }
    .f-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 10px;
    }
    h3 {
      font-size: var(--fs-sm);
      font-weight: var(--fw-strong);
    }
    .sub {
      margin: 2px 0 0;
      font-size: var(--fs-xs);
    }
    .search {
      width: 120px;
      padding: 3px 8px;
      font-size: var(--fs-xs);
    }
    .rows {
      list-style: none;
      margin: 0;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .row-btn {
      width: 100%;
      border: 1px solid transparent;
      border-radius: var(--r-sm);
      background: transparent;
      padding: 5px 6px;
      cursor: pointer;
      text-align: left;
      transition:
        background var(--t-fast) var(--ease),
        border-color var(--t-fast) var(--ease);
    }
    .row-btn:hover {
      background: var(--hover);
    }
    .row-btn.active {
      border-color: var(--accent);
      background: var(--hover);
    }
    .row-top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 4px;
    }
    .name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
      font-size: var(--fs-xs);
      min-width: 0;
    }
    .nums {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: var(--fs-xs);
      flex-shrink: 0;
    }
    .badge {
      font-size: var(--fs-2xs);
      padding: 0 5px;
      border-radius: var(--r-pill);
      background: var(--bg);
      color: var(--fg-2);
    }
    .badge[data-tone='danger'] {
      color: var(--danger);
      background: color-mix(in srgb, var(--danger) 12%, transparent);
    }
    .badge[data-tone='warn'] {
      color: var(--warn);
      background: color-mix(in srgb, var(--warn) 14%, transparent);
    }
    .badge[data-tone='ok'] {
      color: var(--ok);
      background: color-mix(in srgb, var(--ok) 12%, transparent);
    }
    .bar-track {
      height: 4px;
      border-radius: var(--r-pill);
      background: var(--line);
      overflow: hidden;
    }
    .bar-fill {
      height: 100%;
      background: var(--s1);
      border-radius: var(--r-pill);
    }
    .bar-fill[data-tone='danger'] {
      background: var(--danger);
    }
    .bar-fill[data-tone='warn'] {
      background: var(--warn);
    }
    .bar-fill[data-tone='ok'] {
      background: var(--ok);
    }
    .more-btn {
      margin-top: 8px;
      border: 0;
      background: transparent;
      font-size: var(--fs-xs);
      cursor: pointer;
      align-self: flex-start;
      padding: 2px 0;
    }
    .more-btn:hover {
      color: var(--fg);
    }
    .empty {
      font-size: var(--fs-sm);
      margin: 12px 0 4px;
    }
    .footnote {
      font-size: var(--fs-2xs);
      margin: 8px 0 0;
    }
    .pad {
      padding: 4px 0;
    }
  `,
})
export class FacetPanel {
  readonly title = input.required<string>();
  readonly subtitle = input<string | undefined>(undefined);
  readonly rows = input<readonly FacetRow[]>([]);
  /** How many more there are than `rows` has. */
  readonly left = input(0);
  protected readonly total = computed(() => this.rows().length + this.left());
  readonly loading = input(false);
  readonly loadingMore = input(false);
  readonly limit = input(8);
  readonly emptyText = input('No values in current slice.');
  readonly footnote = input<string | undefined>(undefined);
  /** Omit the outer card border when already hosted inside a `.panel` wrapper. */
  readonly embedded = input(false);
  readonly pick = output<string>();
  /** More rows are wanted. A search asks for all: it must not miss a row that was not read. */
  readonly more = output<More>();

  protected readonly query = signal('');
  protected readonly expanded = signal(false);

  protected readonly filtered = computed(() => {
    const q = this.query().trim().toLowerCase();
    const all = this.rows();
    if (!q) return all;
    return all.filter((r) => (r.label ?? r.key).toLowerCase().includes(q));
  });

  protected readonly visible = computed(() => {
    const list = this.filtered();
    return this.expanded() ? list : list.slice(0, this.limit());
  });

  protected readonly expandText = computed(() =>
    this.left() && !this.query()
      ? `Show ${this.filtered().length} of ${this.total()}`
      : `Show all ${this.filtered().length}`,
  );

  protected search(text: string): void {
    this.query.set(text);
    if (text.trim() && this.left()) this.more.emit('all');
  }

  protected showMore(): void {
    this.expanded.set(true);
    this.more.emit('some');
  }

  private readonly maxVal = computed(() => {
    let max = 0;
    for (const r of this.rows()) if (r.value > max) max = r.value;
    return max;
  });

  protected barWidth(v: number): number {
    const max = this.maxVal();
    if (max <= 0 || v <= 0) return 0;
    return Math.max(2, Math.min(100, (v / max) * 100));
  }
}
