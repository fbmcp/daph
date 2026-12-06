// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  resource,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { DataService } from '../core/data';
import { Kiosk } from '../core/kiosk';
import { BASELINE_DAYS, Thresholds, thresholdsOf } from '../overview/attention';
import {
  buildFleet,
  cellText,
  FleetCell,
  FleetState,
  fleetSummary,
  groupSites,
  PlacedCell,
} from './fleet-model';
import { TerminalLayout } from './terminal-layout';

const DAY_MS = 86_400_000;
const STATE_NAME: Record<FleetState, string> = {
  alert: 'Unusual',
  watch: 'Watch',
  quiet: 'Gone quiet',
  normal: 'As usual',
};

/** Every terminal as one cell, colored by how far its last 24 hours are from its own usual day. */
@Component({
  selector: 'app-fleet-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    <header class="head">
      <div>
        <h1>Fleet</h1>
        @if (!kiosk.active()) {
          <p class="muted sub">
            Each terminal against its own usual day: the last 24 hours, compared with the average of
            the {{ baselineDays }} days before.
          </p>
        }
      </div>
      @if (!kiosk.active()) {
        <div class="controls">
          <label class="pick">
            <span class="faint">Workflow</span>
            <select
              class="input"
              aria-label="Workflow"
              [value]="workflow()"
              (change)="workflow.set($any($event.target).value)"
            >
              <option value="">All workflows</option>
              @for (w of workflows.value() ?? []; track w.id) {
                <option [value]="w.id">{{ w.id }}</option>
              }
            </select>
          </label>
          @if (anyPlan()) {
            <div class="seg" role="group" aria-label="Layout">
              <button [class.on]="!floor()" (click)="floor.set(false)">Grid</button>
              <button [class.on]="floor()" (click)="floor.set(true)">Floor plan</button>
            </div>
          }
        </div>
      }
    </header>

    @if (fleet.error()) {
      <div class="error-box">The fleet could not be loaded.</div>
    } @else if (!fleet.hasValue()) {
      <div class="skeleton" style="height: 260px"></div>
    } @else {
      <section class="summary" aria-label="Summary">
        @for (s of states; track s) {
          <span class="count" [attr.data-state]="s">
            <i class="swatch" [attr.data-state]="s"></i>
            <b class="data">{{ summary()[s] }}</b>
            {{ names[s] }}
          </span>
        }
        <span class="faint total">{{ summary().total }} terminals</span>
      </section>

      @if (picked(); as c) {
        <section class="panel detail fade-in" aria-live="polite">
          <span class="swatch big" [attr.data-state]="c.state"></span>
          <span class="grow">{{ text(c) }}</span>
          <a
            class="btn small"
            [routerLink]="['/explore']"
            [queryParams]="{ t: c.terminal, wf: c.workflow || workflow() || null, range: '24h' }"
            >Open in Explore</a
          >
          <button class="btn small ghost" (click)="picked.set(null)" aria-label="Close">×</button>
        </section>
      }

      @for (site of sites(); track site.name) {
        <section class="panel site">
          <div class="panel-head">
            <h2>{{ site.name }}</h2>
            <span class="faint hint">{{ site.cells.length }} terminals</span>
          </div>
          @if (floor() && site.hasPlan) {
            <div class="plan">
              @for (c of site.cells; track c.terminal) {
                <button
                  class="cell"
                  [attr.data-state]="c.state"
                  [class.on]="picked()?.terminal === c.terminal"
                  [style.left.%]="c.x"
                  [style.top.%]="c.y"
                  [title]="text(c)"
                  [attr.aria-label]="text(c)"
                  (click)="picked.set(c)"
                >
                  {{ short(c) }}
                </button>
              }
            </div>
          } @else {
            <div class="cells">
              @for (c of site.cells; track c.terminal) {
                <button
                  class="cell flow"
                  [attr.data-state]="c.state"
                  [class.on]="picked()?.terminal === c.terminal"
                  [title]="text(c)"
                  [attr.aria-label]="text(c)"
                  (click)="picked.set(c)"
                >
                  {{ short(c) }}
                </button>
              }
            </div>
          }
        </section>
      } @empty {
        <p class="muted">No terminals have sent data yet.</p>
      }
    }
  `,
  styles: `
    .head {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
      margin-bottom: 16px;
    }
    .sub {
      margin: 4px 0 0;
      max-width: 64ch;
    }
    .controls {
      display: flex;
      align-items: flex-end;
      gap: 12px;
    }
    .pick {
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 12.5px;
    }
    .summary {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 8px 20px;
      margin-bottom: 14px;
      font-size: 13px;
    }
    .count {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .total {
      margin-left: auto;
    }
    .swatch {
      width: 10px;
      height: 10px;
      border-radius: 3px;
      border: 1px solid var(--line-strong);
      background: var(--surface);
    }
    .swatch.big {
      width: 14px;
      height: 14px;
      flex: none;
    }
    .swatch[data-state='alert'] {
      background: var(--danger);
      border-color: var(--danger);
    }
    .swatch[data-state='watch'] {
      background: var(--warn, #d97706);
      border-color: var(--warn, #d97706);
    }
    .swatch[data-state='quiet'] {
      border-style: dashed;
      background: transparent;
    }
    .detail {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 10px 16px;
      margin-bottom: 14px;
    }
    .grow {
      flex: 1;
      min-width: 0;
    }
    .site {
      margin-bottom: 14px;
    }
    .cells {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(62px, 1fr));
      gap: 6px;
      padding: 14px 16px 16px;
    }
    .plan {
      position: relative;
      aspect-ratio: 16 / 6;
      min-height: 220px;
      margin: 14px 16px 16px;
      border: 1px dashed var(--line-strong);
      border-radius: var(--r-md);
      background: color-mix(in srgb, var(--hover) 50%, transparent);
    }
    .cell {
      display: grid;
      place-items: center;
      height: 40px;
      padding: 0 6px;
      border: 1px solid var(--line-strong);
      border-radius: var(--r-sm);
      background: var(--surface);
      color: var(--fg-2);
      font: inherit;
      font-family: var(--mono, ui-monospace, monospace);
      font-size: 11.5px;
      cursor: pointer;
      transition:
        transform var(--t-fast) var(--ease),
        box-shadow var(--t-fast) var(--ease);
    }
    .plan .cell {
      position: absolute;
      width: 52px;
      transform: translate(-50%, -50%);
    }
    .cell:hover,
    .cell.on {
      box-shadow: 0 0 0 2px var(--fg);
      color: var(--fg);
    }
    .cell[data-state='alert'] {
      background: color-mix(in srgb, var(--danger) 82%, var(--bg));
      border-color: var(--danger);
      color: #fff;
    }
    .cell[data-state='watch'] {
      background: color-mix(in srgb, var(--warn, #d97706) 45%, var(--bg));
      border-color: var(--warn, #d97706);
      color: var(--fg);
    }
    .cell[data-state='quiet'] {
      border-style: dashed;
      background: transparent;
      color: var(--fg-3);
    }
  `,
})
export class FleetPage {
  private readonly data = inject(DataService);
  private readonly layout = inject(TerminalLayout);
  protected readonly kiosk = inject(Kiosk);

  protected readonly baselineDays = BASELINE_DAYS;
  protected readonly states: FleetState[] = ['alert', 'watch', 'quiet', 'normal'];
  protected readonly names = STATE_NAME;
  protected readonly text = cellText;

  protected readonly workflow = signal('');
  protected readonly floor = signal(true);
  protected readonly picked = signal<FleetCell | null>(null);

  protected readonly workflows = resource({ loader: () => this.data.workflows() });
  private readonly map = resource({ loader: () => this.layout.load() });

  protected readonly fleet = resource({
    params: () => ({ workflow: this.workflow(), v: this.data.version() }),
    loader: async ({ params }) => {
      const now = Math.floor(Date.now() / 60_000) * 60_000;
      const today = Math.floor(now / DAY_MS) * DAY_MS;
      const wf = params.workflow || undefined;
      const [now24, baseline, overview, known] = await Promise.all([
        this.data.totals({
          By: 'workflow,terminal',
          Workflow: wf,
          From: new Date(now - DAY_MS).toISOString(),
          To: new Date(now).toISOString(),
        }),
        this.data.totals({
          By: 'workflow,terminal',
          Workflow: wf,
          From: new Date(today - BASELINE_DAYS * DAY_MS).toISOString(),
          To: new Date(today).toISOString(),
        }),
        this.data.overview({ workflow: wf }),
        this.data.totals({ By: 'terminal', Workflow: wf }),
      ]);
      const thresholds: Record<string, Thresholds> = Object.fromEntries(
        overview.workflows.map((w) => [w.workflow, thresholdsOf(w.thresholds)]),
      );
      return buildFleet(now24, baseline, BASELINE_DAYS, thresholds, known);
    },
  });

  protected readonly cells = computed(() => (this.fleet.hasValue() ? this.fleet.value() : []));
  protected readonly summary = computed(() => fleetSummary(this.cells()));
  protected readonly sites = computed(() => groupSites(this.cells(), this.map.value() ?? {}));
  protected readonly anyPlan = computed(() => this.sites().some((s) => s.hasPlan));

  constructor() {
    // A wall screen keeps itself current: read again every minute in TV mode.
    effect((onCleanup) => {
      if (!this.kiosk.active()) return;
      const timer = setInterval(() => this.data.invalidate(), 60_000);
      onCleanup(() => clearInterval(timer));
    });
  }

  /** The terminal's number without its prefix when that fits the cell: T-031 -> 031. */
  protected short(c: PlacedCell | FleetCell): string {
    return c.terminal.replace(/^[A-Za-z]+[-_ ]?/, '') || c.terminal;
  }
}
