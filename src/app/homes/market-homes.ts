// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnChanges,
  signal,
} from '@angular/core';
import type { HomeTotal } from '../data/models/homes';
import { SegPill } from '../ui/seg-pill';
import { areaUnit, GROUPINGS, groupLabel, price, PURPOSES, rate, whole } from './homes-model';
import { MarketHomesBloc } from './market-homes.bloc';

const ROWS = 12;

/**
 * Market homes, a sector of the real-estate workspace: how many homes the agencies advertise and at what price, each
 * home counted once. Single adverts are never shown, and nothing on the page tells how the figures are made: that is internal.
 */
@Component({
  selector: 'app-market-homes',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [MarketHomesBloc],
  imports: [SegPill],
  template: `
    <div class="dash">
      @if (bloc.markets.error()) {
        <div class="error-box">
          The market homes could not be loaded.
          <button type="button" class="btn ghost small" (click)="bloc.markets.reload()">
            Try again
          </button>
        </div>
      } @else if (!bloc.markets.hasValue()) {
        <div class="skeleton" style="height: 96px"></div>
        <div class="skeleton" style="height: 280px"></div>
      } @else if (market(); as m) {
        <section class="answer">
          <div class="top">
            <p class="verdict">
              @if (!region()) {
                {{ whole(m.homes) }} homes on the market
              } @else if (bloc.totals.hasValue()) {
                {{ whole(bloc.totals.value().all.homes) }} homes for {{ state().purpose }}
                {{ state().region ? 'in ' + state().region : 'in all regions' }}
              } @else {
                &nbsp;
              }
            </p>
            @if (!region() && bloc.markets.value().length > 1) {
              <div class="seg" appSegPill role="group" aria-label="Market">
                @for (o of bloc.markets.value(); track o.market) {
                  <button
                    type="button"
                    [class.on]="o.market === m.market"
                    [attr.aria-pressed]="o.market === m.market"
                    (click)="bloc.add({ type: 'marketPicked', market: o.market })"
                  >
                    {{ o.market }}
                  </button>
                }
              </div>
            }
          </div>
        </section>

        <section class="block">
          <div class="block-head">
            <div>
              <span class="eyebrow">Asking prices</span>
              <h2>
                @if (state().region; as region) {
                  {{ region }}
                } @else {
                  What homes cost
                }
              </h2>
            </div>
            <div class="controls">
              @if (state().region) {
                <button
                  type="button"
                  class="btn ghost small"
                  (click)="bloc.add({ type: 'regionPicked', region: null })"
                >
                  All regions
                </button>
              }
              <div class="seg" appSegPill role="group" aria-label="For sale or for rent">
                @for (p of purposes; track p.id) {
                  <button
                    type="button"
                    [class.on]="state().purpose === p.id"
                    [attr.aria-pressed]="state().purpose === p.id"
                    (click)="bloc.add({ type: 'purposePicked', purpose: p.id })"
                  >
                    {{ p.label }}
                  </button>
                }
              </div>
              <div class="seg" appSegPill role="group" aria-label="Group by">
                @for (g of groupings; track g.id) {
                  <button
                    type="button"
                    [class.on]="state().groupBy === g.id"
                    [attr.aria-pressed]="state().groupBy === g.id"
                    (click)="bloc.add({ type: 'groupingPicked', groupBy: g.id })"
                  >
                    {{ g.label }}
                  </button>
                }
              </div>
            </div>
          </div>
          <div class="surface scroll">
            @if (bloc.totals.error()) {
              <div class="error-box">The prices could not be loaded.</div>
            } @else if (!bloc.totals.hasValue()) {
              <div class="skeleton" style="height: 200px"></div>
            } @else if (!bloc.totals.value().all.homes) {
              <p class="muted flat">No homes here.</p>
            } @else {
              <table class="table">
                <thead>
                  <tr>
                    <th scope="col">{{ groupTitle() }}</th>
                    <th scope="col" class="n">Homes</th>
                    <th scope="col" class="n">Middle price</th>
                    <th scope="col" class="n">Typical range</th>
                    <th scope="col" class="n">Per {{ unit(m.market) }}</th>
                  </tr>
                </thead>
                <tbody>
                  @for (t of rows(); track t.value) {
                    <tr>
                      <th scope="row">
                        @if (state().groupBy === 'region' && t.value) {
                          <button
                            type="button"
                            class="link"
                            (click)="bloc.add({ type: 'regionPicked', region: t.value })"
                          >
                            {{ t.value }}
                          </button>
                        } @else {
                          {{ groupLabel(t.value, state().groupBy) }}
                        }
                      </th>
                      <td class="n">{{ whole(t.homes) }}</td>
                      <td class="n">{{ price(enough(t) ? t.median : null, m.market) }}</td>
                      <td class="n">{{ range(t, m.market) }}</td>
                      <td class="n">{{ rate(enough(t) ? t.medianRate : null, m.market) }}</td>
                    </tr>
                  }
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row">All</th>
                    <td class="n">{{ whole(bloc.totals.value().all.homes) }}</td>
                    <td class="n">{{ price(bloc.totals.value().all.median, m.market) }}</td>
                    <td class="n">{{ range(bloc.totals.value().all, m.market) }}</td>
                    <td class="n">{{ rate(bloc.totals.value().all.medianRate, m.market) }}</td>
                  </tr>
                </tfoot>
              </table>
              @if (hidden(); as more) {
                <button type="button" class="btn ghost small more" (click)="open.set(true)">
                  Show {{ more }} more
                </button>
              }
            }
          </div>
        </section>
      } @else {
        <section class="surface">
          <p class="muted flat">No homes yet.</p>
        </section>
      }
    </div>
  `,
  styles: `
    .top {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--sp-4);
      flex-wrap: wrap;
    }
    .verdict {
      margin: 0;
      font-size: var(--fs-xl);
      font-weight: var(--fw-display);
      letter-spacing: var(--tracking-display);
    }
    .controls {
      display: flex;
      align-items: center;
      gap: var(--sp-2);
      flex-wrap: wrap;
    }
    .flat {
      margin: 0;
    }
    .scroll {
      overflow-x: auto;
    }
    .more {
      margin: var(--sp-3) 0 0;
    }
    .n {
      text-align: right;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .table tbody th,
    .table tfoot th {
      font-size: inherit;
      color: var(--fg);
    }
    .table tfoot th,
    .table tfoot td {
      border-bottom: 0;
      font-weight: var(--fw-medium);
    }
    .link {
      padding: 0;
      border: 0;
      background: none;
      cursor: pointer;
      text-decoration: underline;
      text-underline-offset: 3px;
      text-decoration-color: var(--fg-3);
    }
    .link:hover {
      text-decoration-color: currentColor;
    }
  `,
})
export class MarketHomes implements OnChanges {
  protected readonly bloc = inject(MarketHomesBloc);

  /** The workspace's currency: its market shows first. */
  readonly currency = input<string | null>(null);
  /** The city's region: it shows first, and the city is picked elsewhere. */
  readonly region = input<string | null>(null);

  protected readonly state = this.bloc.state;
  protected readonly market = this.bloc.market;

  protected readonly purposes = PURPOSES;
  protected readonly groupings = GROUPINGS;
  protected readonly whole = whole;
  protected readonly price = price;
  protected readonly rate = rate;
  protected readonly unit = areaUnit;
  protected readonly groupLabel = groupLabel;

  /** Whether the long table is open. */
  protected readonly open = signal(false);

  private readonly items = computed(() =>
    this.bloc.totals.hasValue() ? this.bloc.totals.value().items : [],
  );
  protected readonly rows = computed(() =>
    this.open() ? this.items() : this.items().slice(0, ROWS),
  );
  protected readonly hidden = computed(() => this.items().length - this.rows().length);
  protected readonly groupTitle = computed(
    () => GROUPINGS.find((g) => g.id === this.state().groupBy)!.label,
  );

  ngOnChanges(): void {
    this.bloc.add({ type: 'opened', currency: this.currency(), region: this.region() });
  }

  /** With fewer priced homes a figure would show the price of a single advert. */
  protected enough(t: HomeTotal): boolean {
    return t.priced >= 4;
  }

  protected range(t: HomeTotal, market: string): string {
    return t.p25 === null || t.p75 === null || !this.enough(t)
      ? '–'
      : `${price(t.p25, market)} – ${price(t.p75, market)}`;
  }
}
