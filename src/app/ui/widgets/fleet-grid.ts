// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { FleetState } from '../../fleet/fleet-model';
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

const STATE_LABEL: Record<FleetHealthState, string> = {
  critical: 'Critical',
  elevated: 'Elevated',
  quiet: 'Quiet',
  healthy: 'Healthy',
};
/** The spark draws the last 24 hours in the state's colour; it names the states its own way. */
const SPARK_STATE: Record<FleetHealthState, FleetState> = {
  critical: 'alert',
  elevated: 'watch',
  quiet: 'quiet',
  healthy: 'normal',
};
/** The search only earns its place once the cards no longer fit in one glance. */
const SEARCH_FROM = 9;

/**
 * Sources as cards: the name, its state in words, the last 24 hours against the usual day, and the recent days.
 * A state filter and a search narrow the cards. The state is a dot and a word, never a coloured frame.
 */
@Component({
  selector: 'app-fleet-grid',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FleetSpark],
  template: `
    @if (pills().length > 2 || cards().length >= searchFrom) {
      <div class="toolbar">
        <div class="state-pills" role="group" aria-label="State">
          @if (pills().length > 2) {
            @for (p of pills(); track p.state) {
              <button
                type="button"
                [class.on]="filter() === p.state"
                [attr.aria-pressed]="filter() === p.state"
                (click)="filterChange.emit(p.state)"
              >
                @if (p.state !== 'all') {
                  <span class="dot" [attr.data-state]="p.state" aria-hidden="true"></span>
                }
                {{ p.label }}
                <span class="mono n">{{ p.count }}</span>
              </button>
            }
          }
        </div>
        @if (cards().length >= searchFrom) {
          <input
            type="search"
            class="input small fleet-search"
            [placeholder]="'Find ' + many() + '…'"
            [attr.aria-label]="'Find ' + many()"
            [value]="query()"
            (input)="queryChange.emit($any($event.target).value)"
          />
        }
      </div>
    }
    <div class="fleet-grid">
      @for (c of visible(); track c.terminal) {
        <button
          type="button"
          class="fleet-tile"
          [class.active]="selected() === c.terminal"
          [attr.aria-pressed]="selected() === c.terminal"
          (click)="pick.emit(c.terminal)"
        >
          <span class="fleet-top">
            <span class="mono fleet-id">{{ c.terminal }}</span>
            <span class="fleet-state">
              <span class="dot" [attr.data-state]="c.state" aria-hidden="true"></span>
              {{ label(c.state) }}
            </span>
          </span>
          <span class="fleet-figure">
            <span class="mono fleet-cnt">{{ fmt(c.events24h) }}</span>
            <span class="faint">events, last 24 h</span>
          </span>
          @if (c.spark.length >= 2) {
            <app-fleet-spark
              [days]="c.spark"
              [now]="c.events24h"
              [usual]="c.usualDay"
              [state]="sparkState(c.state)"
            />
          }
          <span class="fleet-foot">
            <span>{{ versusUsual(c) }}</span>
            @if (activeIncidents().get(c.terminal); as inc) {
              <span
                class="mono fleet-inc-badge"
                role="link"
                tabindex="0"
                [title]="'Open incident ' + inc.key"
                (click)="$event.stopPropagation(); viewIncident.emit(inc.incidentId)"
                (keydown.enter)="$event.stopPropagation(); viewIncident.emit(inc.incidentId)"
              >
                {{ inc.key }}
                @if (inc.externalKey) {
                  · {{ inc.externalKey }}
                }
              </span>
            } @else if (canOpenIncident() && c.state !== 'healthy') {
              <span
                class="fleet-inc-action"
                role="button"
                tabindex="0"
                (click)="$event.stopPropagation(); openIncident.emit(c)"
                (keydown.enter)="$event.stopPropagation(); openIncident.emit(c)"
              >
                + Incident
              </span>
            } @else if (c.worstWorkflow; as wf) {
              <span class="mono faint fleet-wf" [title]="'Stands out most: ' + wf">{{ wf }}</span>
            }
          </span>
        </button>
      } @empty {
        <p class="muted empty">No {{ many() }} match this filter.</p>
      }
    </div>
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--sp-3);
    }
    .toolbar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--sp-3);
      flex-wrap: wrap;
    }
    .state-pills {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
    }
    .state-pills button {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      border: 1px solid var(--line);
      border-radius: var(--r-pill);
      background: var(--surface);
      padding: 4px 12px;
      font-size: var(--fs-xs);
      color: var(--fg-2);
      cursor: pointer;
    }
    .state-pills button:hover {
      color: var(--fg);
    }
    .state-pills button.on {
      background: var(--accent);
      color: var(--accent-fg);
      border-color: var(--accent);
    }
    .n {
      opacity: 0.7;
    }
    .fleet-search {
      width: 200px;
      border-radius: var(--r-pill);
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      flex: none;
      background: var(--ok);
    }
    .dot[data-state='critical'] {
      background: var(--danger);
    }
    .dot[data-state='elevated'] {
      background: var(--warn);
    }
    /* Quiet is a hollow dot: something is missing, nothing is on fire. */
    .dot[data-state='quiet'] {
      background: transparent;
      box-shadow: inset 0 0 0 2px var(--fg-3);
    }
    .fleet-grid {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
      gap: var(--sp-3);
      max-height: 520px;
      overflow-y: auto;
      /* Room for the picked card's ring, which the scroll box would clip. */
      padding: 1px;
    }
    .fleet-tile {
      display: flex;
      flex-direction: column;
      gap: var(--sp-3);
      padding: var(--sp-4);
      border: 1px solid var(--line);
      border-radius: var(--r-lg);
      background: var(--surface);
      color: var(--fg);
      text-align: left;
      cursor: pointer;
      transition: border-color var(--t-fast) var(--ease);
    }
    .fleet-tile:hover {
      border-color: var(--line-strong);
    }
    .fleet-tile.active {
      border-color: var(--accent);
      box-shadow: 0 0 0 1px var(--accent);
    }
    .fleet-top,
    .fleet-foot {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--sp-2);
    }
    .fleet-id {
      font-weight: var(--fw-strong);
      font-size: var(--fs-sm);
    }
    .fleet-state {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      font-size: var(--fs-xs);
      color: var(--fg-2);
    }
    .fleet-figure {
      display: flex;
      align-items: baseline;
      gap: var(--sp-2);
      font-size: var(--fs-xs);
    }
    .fleet-cnt {
      font-size: var(--fs-xl);
      font-weight: var(--fw-strong);
      line-height: 1;
    }
    app-fleet-spark {
      height: 36px;
    }
    .fleet-foot {
      font-size: var(--fs-xs);
      color: var(--fg-2);
    }
    .fleet-foot > :first-child {
      flex: none;
    }
    .fleet-wf {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .fleet-inc-badge {
      padding: 1px 7px;
      border-radius: var(--r-pill);
      border: 1px solid var(--warn, #d97706);
      color: var(--warn, #d97706);
      font-size: var(--fs-xs);
      white-space: nowrap;
    }
    .fleet-inc-action {
      padding: 1px 7px;
      border-radius: var(--r-pill);
      border: 1px solid var(--line);
      color: var(--fg-2);
      font-size: var(--fs-xs);
      white-space: nowrap;
    }
    .fleet-inc-action:hover {
      color: var(--fg);
      border-color: var(--fg-2);
    }
    .empty {
      grid-column: 1 / -1;
      font-size: var(--fs-sm);
      margin: var(--sp-4) 0;
    }
  `,
})
export class FleetGrid {
  /** What many sources are called. */
  readonly many = input.required<string>();
  readonly cards = input.required<readonly FleetTerminalCard[]>();
  readonly filter = input<'all' | FleetHealthState>('all');
  readonly query = input('');
  readonly selected = input<string>();
  readonly activeIncidents = input<
    ReadonlyMap<string, { incidentId: string; key: string; externalKey?: string | null }>
  >(new Map());
  readonly canOpenIncident = input(false);
  readonly filterChange = output<'all' | FleetHealthState>();
  readonly queryChange = output<string>();
  readonly pick = output<string>();
  readonly openIncident = output<FleetTerminalCard>();
  readonly viewIncident = output<string>();

  protected readonly searchFrom = SEARCH_FROM;
  /** All, then each state that has cards (or is the picked filter), with its number of cards. */
  protected readonly pills = computed(() =>
    STATES.map((state) => ({
      state,
      label: state === 'all' ? 'All' : STATE_LABEL[state],
      count:
        state === 'all'
          ? this.cards().length
          : this.cards().filter((c) => c.state === state).length,
    })).filter((p) => p.state === 'all' || p.count > 0 || p.state === this.filter()),
  );
  protected readonly visible = computed(() => {
    const f = this.filter();
    const q = this.query().trim().toLowerCase();
    return this.cards().filter(
      (c) => (f === 'all' || c.state === f) && (!q || c.terminal.toLowerCase().includes(q)),
    );
  });

  protected label(state: FleetHealthState): string {
    return STATE_LABEL[state];
  }

  protected sparkState(state: FleetHealthState): FleetState {
    return SPARK_STATE[state];
  }

  /** The last 24 hours against the usual day, in words. */
  protected versusUsual(c: FleetTerminalCard): string {
    if (c.ratio === null) return 'No usual day yet';
    if (c.ratio < 0.1) return 'Under 0.1× the usual day';
    return `${c.ratio.toFixed(1)}× the usual day`;
  }

  protected fmt(n: number): string {
    return NUM.format(Math.round(n));
  }
}
