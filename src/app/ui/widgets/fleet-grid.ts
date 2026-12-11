// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { FleetSpark } from '../../fleet/fleet-spark';

export type FleetHealthState = 'critical' | 'elevated' | 'quiet' | 'healthy';

export interface FleetTerminalCard {
  terminal: string;
  state: FleetHealthState;
  events24h: number;
  usualDay: number;
  ratio: number | null;
  worstWorkflow: string | null;
  spark: number[];
}

const NUM = new Intl.NumberFormat();
const STATES: readonly ('all' | FleetHealthState)[] = [
  'all',
  'critical',
  'elevated',
  'quiet',
  'healthy',
];

/** Sources as health tiles, with a state filter and a search. It shows the cards the filter and search leave. */
@Component({
  selector: 'app-fleet-grid',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FleetSpark],
  template: `
    <section class="panel fleet-panel">
      <header class="p-head">
        <div>
          <h2>{{ many() }} fleet ({{ cards().length }})</h2>
          <p class="faint sub">Click any {{ one() }} to isolate its logs &amp; faults.</p>
        </div>
        <input
          type="search"
          class="input small fleet-search"
          [placeholder]="'Find ' + many() + '…'"
          [value]="query()"
          (input)="queryChange.emit($any($event.target).value)"
        />
      </header>
      <div class="state-pills">
        @for (st of states; track st) {
          <button type="button" [class.on]="filter() === st" (click)="filterChange.emit(st)">
            {{ st === 'all' ? 'All' : st }}
          </button>
        }
      </div>
      <div class="fleet-grid">
        @for (c of visible(); track c.terminal) {
          <button
            type="button"
            class="fleet-tile"
            [attr.data-state]="c.state"
            [class.active]="selected() === c.terminal"
            (click)="pick.emit(c.terminal)"
          >
            <div class="fleet-top">
              <span class="mono fleet-id">{{ c.terminal }}</span>
              <span class="mono fleet-ratio">
                {{ c.ratio ? c.ratio.toFixed(1) + '×' : fmt(c.events24h) }}
              </span>
            </div>
            <div class="fleet-mid">
              <span class="mono fleet-cnt">{{ fmt(c.events24h) }}</span>
              @if (c.spark.length >= 2) {
                <app-fleet-spark [days]="c.spark" [usual]="c.usualDay" />
              }
            </div>
            <span class="faint fleet-wf mono">{{ c.worstWorkflow ?? 'Normal' }}</span>
          </button>
        } @empty {
          <p class="muted empty">No {{ many() }} match this filter.</p>
        }
      </div>
    </section>
  `,
  styles: `
    :host {
      display: grid;
    }
    .fleet-panel {
      padding: 14px;
    }
    .p-head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 10px;
    }
    .sub {
      margin: 2px 0 0;
      font-size: var(--fs-xs);
    }
    .fleet-search {
      width: 130px;
    }
    .state-pills {
      display: flex;
      gap: 4px;
      margin-bottom: 10px;
    }
    .state-pills button {
      border: 1px solid var(--line);
      border-radius: var(--r-pill);
      background: var(--bg);
      padding: 2px 9px;
      font-size: var(--fs-xs);
      text-transform: capitalize;
      cursor: pointer;
    }
    .state-pills button.on {
      background: var(--accent);
      color: var(--accent-fg);
      border-color: var(--accent);
    }
    .fleet-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
      gap: 8px;
      max-height: 240px;
      overflow-y: auto;
    }
    .fleet-tile {
      display: flex;
      flex-direction: column;
      gap: 5px;
      padding: 9px 10px;
      border: 1px solid var(--line);
      border-top: 3px solid var(--line-strong);
      border-radius: var(--r-md);
      background: var(--bg);
      text-align: left;
      cursor: pointer;
    }
    .fleet-tile:hover {
      background: var(--hover);
    }
    .fleet-tile.active {
      border-color: var(--accent);
      box-shadow: 0 0 0 1px var(--accent);
    }
    .fleet-tile[data-state='critical'] {
      border-top-color: var(--danger);
    }
    .fleet-tile[data-state='elevated'] {
      border-top-color: var(--warn);
    }
    .fleet-tile[data-state='quiet'] {
      border-top-style: dashed;
      border-top-color: var(--warn);
    }
    .fleet-tile[data-state='healthy'] {
      border-top-color: var(--ok);
    }
    .fleet-top,
    .fleet-mid {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
    }
    .fleet-id {
      font-weight: var(--fw-strong);
      font-size: var(--fs-sm);
    }
    .fleet-ratio {
      font-size: var(--fs-2xs);
      color: var(--fg-2);
    }
    .fleet-cnt {
      font-size: var(--fs-md);
      font-weight: var(--fw-strong);
    }
    .fleet-wf {
      font-size: var(--fs-2xs);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .empty {
      font-size: var(--fs-sm);
      margin: 16px 0;
    }
  `,
})
export class FleetGrid {
  /** What one source and many are called. */
  readonly one = input.required<string>();
  readonly many = input.required<string>();
  readonly cards = input.required<readonly FleetTerminalCard[]>();
  readonly filter = input<'all' | FleetHealthState>('all');
  readonly query = input('');
  readonly selected = input<string>();
  readonly filterChange = output<'all' | FleetHealthState>();
  readonly queryChange = output<string>();
  readonly pick = output<string>();

  protected readonly states = STATES;
  protected readonly visible = computed(() => {
    const f = this.filter();
    const q = this.query().trim().toLowerCase();
    return this.cards().filter(
      (c) => (f === 'all' || c.state === f) && (!q || c.terminal.toLowerCase().includes(q)),
    );
  });

  protected fmt(n: number): string {
    return NUM.format(Math.round(n));
  }
}
