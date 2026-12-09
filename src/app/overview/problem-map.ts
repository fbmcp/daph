// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { FilterState } from '../filters/filter-state';
import { compareToUsual, RuleNumbers, usualDay, WorkflowNumbers } from './attention';
import {
  availableLenses,
  DatasetMapInput,
  dimensionsMap,
  MapCell,
  MapLens,
  MapRow,
  rulesMap,
  sourcesMap,
} from './problem-map-model';

type Card = WorkflowNumbers & { description?: string | null; rules: RuleNumbers[] };

const LENS_NAME: Record<MapLens, string> = {
  sources: 'Sources',
  rules: 'Rules',
  dimensions: 'Dimensions',
};

/** A row ready to draw: its cells, the ones that need a look named, and how many more there are. */
interface Line {
  row: MapRow;
  /** "24.4k · ×1.1": its events in the last 24 hours and the change against the usual day. */
  size: string;
  flagged: MapCell[];
  /** Calm cells shaded by how big they are against the row's biggest, from 0.35 to 1. */
  shade: Map<string, number>;
}

/**
 * Where the problems are: one row per workflow, one cell per area (a source, or a rule), colored by how far that area is
 * from its own usual. Grey is as usual, red is unusual, a dashed outline is a usually busy area gone quiet. A click opens
 * Explore with the workflow and the area already in scope: the first step of the drill-down.
 */
@Component({
  selector: 'app-problem-map',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    @if (lenses().length) {
      <div class="bar">
        <div class="lens" role="tablist" aria-label="Show problems by">
          @for (l of lenses(); track l) {
            <button
              type="button"
              role="tab"
              class="seg"
              [class.on]="l === lens()"
              [attr.aria-selected]="l === lens()"
              (click)="lens.set(l)"
            >
              {{ name(l) }}
            </button>
          }
        </div>
        <span class="key faint" aria-hidden="true">
          <i class="sw" data-tone="calm"></i>as usual <i class="sw" data-tone="hot"></i>unusual
          <i class="sw" data-tone="silent"></i>gone quiet
        </span>
      </div>

      <div
        class="grid"
        role="table"
        [attr.aria-label]="'Workflows by ' + name(lens()).toLowerCase()"
      >
        @for (l of lines(); track l.row.id) {
          <div class="row" role="row" [class.flag]="l.row.score > 0">
            <span class="who" role="rowheader">
              <a
                class="name mono"
                routerLink="/explore"
                [queryParams]="filters.link(l.row.link.query ?? {})"
                [attr.title]="l.row.description || 'Explore ' + l.row.id"
                >{{ l.row.id }}</a
              >
              @if (l.size) {
                <span class="size faint">{{ l.size }}</span>
              }
            </span>
            @if (lens() === 'sources') {
              <span class="strip">
                @for (c of l.row.cells; track c.key) {
                  <a
                    class="cell"
                    role="cell"
                    [attr.data-tone]="c.tone"
                    [style.opacity]="c.tone === 'calm' ? l.shade.get(c.key) : null"
                    routerLink="/explore"
                    [queryParams]="filters.link(c.link.query ?? {})"
                    [title]="c.title"
                    [attr.aria-label]="c.title"
                  ></a>
                }
              </span>
            } @else {
              <span class="chips">
                @for (c of l.row.cells; track c.key) {
                  <a
                    class="chip"
                    role="cell"
                    [attr.data-tone]="c.tone"
                    [routerLink]="c.link.path"
                    [queryParams]="filters.link(c.link.query ?? {})"
                    [title]="c.title"
                  >
                    <span class="mono">{{ c.key }}</span>
                    @if (c.text) {
                      <b>{{ c.text }}</b>
                    }
                  </a>
                }
              </span>
            }
            <span class="say">
              @if (lens() === 'sources') {
                @if (l.flagged[0]; as c) {
                  <a
                    class="worst"
                    [attr.data-tone]="c.tone"
                    routerLink="/explore"
                    [queryParams]="filters.link(c.link.query ?? {})"
                    [title]="c.title"
                  >
                    <span class="mono">{{ c.key }}</span> <b>{{ c.text }}</b>
                  </a>
                  @if (l.flagged.length + l.row.hiddenHot > 1) {
                    <span class="faint">+{{ l.flagged.length + l.row.hiddenHot - 1 }}</span>
                  }
                } @else {
                  <span class="faint">as usual</span>
                }
              } @else if (l.row.hiddenHot) {
                <span class="faint">+{{ l.row.hiddenHot }}</span>
              }
            </span>
          </div>
        } @empty {
          <p class="faint none">Nothing to show by {{ name(lens()).toLowerCase() }}.</p>
        }
      </div>
    }
  `,
  styles: `
    :host {
      display: block;
    }
    .bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
      padding: 10px 14px;
      border-bottom: 1px solid var(--line);
    }
    .lens {
      display: inline-flex;
      gap: 2px;
      padding: 2px;
      background: var(--hover);
      border-radius: var(--r-md);
    }
    .seg {
      border: 0;
      background: transparent;
      color: var(--fg-2);
      font: inherit;
      font-size: 13px;
      padding: 4px 12px;
      border-radius: var(--r-sm);
      cursor: pointer;
    }
    .seg.on {
      background: var(--surface);
      color: var(--fg);
      box-shadow: var(--shadow-card);
    }
    .key {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
    }
    .sw {
      width: 10px;
      height: 10px;
      border-radius: 3px;
      margin-left: 8px;
    }
    .sw[data-tone='calm'],
    .cell[data-tone='calm'],
    .chip[data-tone='calm'] {
      background: color-mix(in srgb, var(--fg) 22%, transparent);
    }
    .sw[data-tone='hot'],
    .cell[data-tone='hot'],
    .chip[data-tone='hot'] {
      background: var(--danger);
      color: #fff;
    }
    .sw[data-tone='silent'],
    .cell[data-tone='silent'],
    .chip[data-tone='silent'] {
      background: transparent;
      outline: 1.5px dashed var(--warn);
      outline-offset: -1.5px;
      color: var(--warn);
    }
    .grid {
      padding: 6px 14px 12px;
    }
    .row {
      display: grid;
      grid-template-columns: 150px minmax(0, 1fr) minmax(110px, auto);
      align-items: center;
      gap: 14px;
      padding: 7px 0;
    }
    .row + .row {
      border-top: 1px solid var(--line);
    }
    .who {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    .size {
      font-size: 11.5px;
    }
    .name {
      font-size: 13px;
      color: var(--fg);
      text-decoration: none;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .row.flag .name {
      font-weight: 600;
    }
    .name:hover {
      text-decoration: underline;
    }
    .strip {
      display: flex;
      flex-wrap: wrap;
      gap: 3px;
      min-width: 0;
    }
    .cell {
      width: 16px;
      height: 22px;
      border-radius: 4px;
      transition: transform var(--t-fast) var(--ease);
    }
    .cell:hover {
      transform: scale(1.25);
    }
    .cell[data-tone='empty'] {
      background: transparent;
      outline: 1px dashed var(--line);
      outline-offset: -1px;
    }
    .say {
      display: flex;
      gap: 8px;
      align-items: baseline;
      justify-content: flex-end;
      font-size: 12.5px;
      white-space: nowrap;
    }
    .worst {
      display: inline-flex;
      gap: 6px;
      text-decoration: none;
      color: var(--danger);
    }
    .worst[data-tone='silent'] {
      color: var(--warn);
    }
    .worst:hover {
      text-decoration: underline;
    }
    .chips {
      display: flex;
      flex-wrap: wrap;
      gap: 4px;
      min-width: 0;
    }
    .chip {
      display: inline-flex;
      gap: 6px;
      align-items: center;
      padding: 3px 9px;
      border-radius: 999px;
      font-size: 12px;
      text-decoration: none;
      color: var(--fg-2);
    }
    .chip[data-tone='empty'] {
      color: var(--fg-3);
      outline: 1px dashed var(--line);
      outline-offset: -1px;
      background: transparent;
    }
    .none {
      padding: 12px 0;
      margin: 0;
    }
    @media (max-width: 640px) {
      .row {
        grid-template-columns: minmax(0, 1fr) auto;
      }
      .strip,
      .chips {
        grid-column: 1 / -1;
        grid-row: 2;
      }
    }
  `,
})
export class ProblemMap {
  protected readonly filters = inject(FilterState);

  readonly workflows = input.required<readonly Card[]>();
  readonly datasets = input<readonly DatasetMapInput[]>([]);

  protected readonly lenses = computed(() => availableLenses(this.workflows(), this.datasets()));
  /** The lens picked, or the first with something to show. */
  protected readonly lens = linkedSignal<MapLens[], MapLens>({
    source: this.lenses,
    computation: (all, prev) => (prev && all.includes(prev.value) ? prev.value : all[0]),
  });

  protected readonly lines = computed<Line[]>(() => {
    const ws = this.workflows();
    const map =
      this.lens() === 'rules'
        ? rulesMap(ws)
        : this.lens() === 'dimensions'
          ? dimensionsMap(this.datasets())
          : sourcesMap(ws);
    const byId = new Map(ws.map((w) => [w.id, w]));
    const compact = new Intl.NumberFormat(undefined, {
      notation: 'compact',
      maximumFractionDigits: 1,
    });
    return map.rows.map((row) => {
      const w = byId.get(row.id);
      const c =
        w && w.timed !== false ? compareToUsual(w.last24h, usualDay(w.days), w.thresholds) : null;
      const size =
        w && w.timed !== false
          ? `${compact.format(w.last24h)}${c ? ` · ${c.label === 'new' ? 'new' : '×' + c.label.replace('×', '')}` : ''}`
          : '';
      const biggest = Math.max(1, ...row.cells.map((c) => c.now));
      return {
        row,
        size,
        flagged: row.cells.filter((c) => c.tone === 'hot' || c.tone === 'silent'),
        shade: new Map(row.cells.map((c) => [c.key, 0.35 + 0.65 * Math.sqrt(c.now / biggest)])),
      };
    });
  });

  protected name(l: MapLens): string {
    return LENS_NAME[l];
  }
}
