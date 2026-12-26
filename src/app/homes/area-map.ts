// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { BubbleMap } from '../charts/bubble-map';
import { shortMoney } from '../houses/house-market';
import { SegPill } from '../ui/seg-pill';
import { AreaMapBloc } from './area-map.bloc';
import {
  ASKED_TYPES,
  BEDROOMS,
  mapPins,
  mapPoints,
  mapRows,
  mapScale,
  mapVerdict,
  scopeOf,
  SHOWS,
  STATES,
  TYPES,
  valueText,
} from './area-map-model';
import { whole } from './homes-model';

const ROWS = 14;

/**
 * The area map, a sector of the real-estate workspace: where homes are dear or cheap, where prices move and where rent
 * pays, with the user's own houses as the only pins. The table holds every area, also those without a position.
 */
@Component({
  selector: 'app-area-map',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [AreaMapBloc],
  imports: [BubbleMap, RouterLink, SegPill],
  template: `
    <div class="dash">
      @if (bloc.cities.error() || bloc.areas.error()) {
        <div class="error-box">
          The map could not be loaded.
          <button type="button" class="btn ghost small" (click)="retry()">Try again</button>
        </div>
      } @else if (city(); as c) {
        <section class="answer">
          <p class="verdict">
            @if (rows(); as r) {
              {{ verdict() }}
            } @else {
              &nbsp;
            }
          </p>
        </section>

        <section class="block">
          <div class="block-head">
            <div>
              <span class="eyebrow"
                >{{ c.name }} · {{ c.asking ? 'asking prices now' : 'last 12 months' }}</span
              >
              <h2>{{ says() }}</h2>
            </div>
          </div>
          <div class="controls">
            @if (!place() && bloc.cities.value()!.length > 1) {
              <div class="seg" appSegPill role="group" aria-label="City">
                @for (o of bloc.cities.value(); track o.id) {
                  <button
                    type="button"
                    [class.on]="o.id === c.id"
                    [attr.aria-pressed]="o.id === c.id"
                    (click)="go({ city: o.id, area: null })"
                  >
                    {{ o.name }}
                  </button>
                }
              </div>
            }
            @if (!c.asking) {
              <div class="seg" appSegPill role="group" aria-label="Show">
                @for (o of shows; track o.id) {
                  <button
                    type="button"
                    [class.on]="o.id === scope().show"
                    [attr.aria-pressed]="o.id === scope().show"
                    (click)="go({ show: o.id })"
                  >
                    {{ o.label }}
                  </button>
                }
              </div>
            }
            @if (scope().show !== 'yield') {
              <div class="seg" appSegPill role="group" aria-label="Type of home">
                @for (o of c.asking ? askedTypes : types; track o.id) {
                  <button
                    type="button"
                    [class.on]="o.id === scope().type"
                    [attr.aria-pressed]="o.id === scope().type"
                    (click)="go({ type: o.id })"
                  >
                    {{ o.label }}
                  </button>
                }
              </div>
            }
            @if (!c.asking && (scope().show === 'price' || scope().show === 'change')) {
              <div class="seg" appSegPill role="group" aria-label="Ready or off-plan">
                @for (o of states; track o.id) {
                  <button
                    type="button"
                    [class.on]="o.id === scope().state"
                    [attr.aria-pressed]="o.id === scope().state"
                    (click)="go({ state: o.id })"
                  >
                    {{ o.label }}
                  </button>
                }
              </div>
            }
            <select
              class="input beds"
              aria-label="Bedrooms"
              (change)="go({ beds: $any($event.target).value || null })"
            >
              @for (o of bedrooms; track o.id) {
                <option [value]="o.id ?? ''" [selected]="o.id === scope().bedrooms">
                  {{ o.label }}
                </option>
              }
            </select>
          </div>

          @if (rows(); as all) {
            <div class="two">
              <div class="surface map">
                <app-bubble-map
                  [outline]="c.outline"
                  [points]="points()"
                  [pins]="pins()"
                  [colors]="scale().colors"
                  [selected]="scope().area"
                  [label]="says() + ' by area of ' + c.name"
                  (picked)="go({ area: $event === scope().area ? null : $event })"
                />
                <ul class="legend">
                  @for (l of scale().legend; track l.color) {
                    <li><i [style.background]="l.color"></i>{{ l.label }}</li>
                  }
                  <li class="faint">
                    Bigger circle: more {{ scope().show === 'rent' ? 'rents' : 'homes' }}
                  </li>
                </ul>
                <p class="credit">{{ c.credit }}</p>
              </div>

              <div class="side">
                @if (area(); as a) {
                  <div class="surface picked">
                    <div class="picked-head">
                      <h3>{{ a.name }}</h3>
                      <button type="button" class="btn ghost small" (click)="go({ area: null })">
                        Close
                      </button>
                    </div>
                    <dl>
                      <div>
                        <dt class="faint">
                          {{ c.asking ? 'Middle asking price' : 'Middle price' }}
                        </dt>
                        <dd>{{ cash(a.price) }}</dd>
                      </div>
                      <div>
                        <dt class="faint">Per m²</dt>
                        <dd>{{ cash(a.rate) }}</dd>
                      </div>
                      @if (!c.asking) {
                        <div>
                          <dt class="faint">In a year</dt>
                          <dd>{{ text('change', a.change) }}</dd>
                        </div>
                      }
                      <div>
                        <dt class="faint">{{ c.asking ? 'Homes for sale' : 'Sales' }}</dt>
                        <dd>{{ whole(a.sales) }}</dd>
                      </div>
                      @if (!c.asking) {
                        <div>
                          <dt class="faint">Middle rent, a year</dt>
                          <dd>{{ cash(a.rent) }}</dd>
                        </div>
                      }
                      @if (!c.asking && scope().type === 'apartment' && scope().state === 'ready') {
                        <div>
                          <dt class="faint">Rent yield</dt>
                          <dd>{{ text('yield', a.yield) }}</dd>
                        </div>
                      }
                    </dl>
                    @if (mine().length) {
                      <p class="mine">
                        <span class="faint">Yours here</span>
                        @for (h of mine(); track h.id) {
                          <a [routerLink]="['/houses', h.id]">{{ h.name }}</a>
                        }
                      </p>
                    }
                  </div>
                }
                <div class="surface scroll">
                  <table class="table">
                    <thead>
                      <tr>
                        <th scope="col">Area</th>
                        <th scope="col" class="n">{{ column() }}</th>
                        <th scope="col" class="n">Homes</th>
                      </tr>
                    </thead>
                    <tbody>
                      @for (r of bloc.state().all ? all : all.slice(0, most); track r.id) {
                        <tr [class.on]="r.id === scope().area">
                          <th scope="row">
                            <button type="button" class="link" (click)="go({ area: r.id })">
                              {{ r.name }}
                            </button>
                          </th>
                          <td class="n">{{ text(scope().show, r.value) }}</td>
                          <td class="n">{{ whole(r.homes) }}</td>
                        </tr>
                      } @empty {
                        <tr>
                          <td colspan="3" class="muted">No homes here.</td>
                        </tr>
                      }
                    </tbody>
                  </table>
                  @if (all.length > most) {
                    <button
                      type="button"
                      class="btn ghost small more"
                      (click)="bloc.add({ type: 'allPressed' })"
                    >
                      {{ bloc.state().all ? 'Show fewer' : 'Show all ' + all.length + ' areas' }}
                    </button>
                  }
                </div>
              </div>
            </div>
          } @else {
            <div class="skeleton" style="height: 480px"></div>
          }
        </section>
      } @else if (bloc.cities.hasValue()) {
        <section class="surface"><p class="muted flat">No areas to show yet.</p></section>
      } @else {
        <div class="skeleton" style="height: 480px"></div>
      }
    </div>
  `,
  styles: `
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
    .beds {
      width: auto;
    }
    .two {
      display: grid;
      grid-template-columns: minmax(0, 2fr) minmax(280px, 1fr);
      gap: var(--sp-5);
      align-items: start;
    }
    @media (max-width: 1000px) {
      .two {
        grid-template-columns: minmax(0, 1fr);
      }
    }
    .map {
      display: flex;
      flex-direction: column;
      gap: var(--sp-3);
    }
    .legend {
      display: flex;
      flex-wrap: wrap;
      gap: var(--sp-1) var(--sp-4);
      margin: 0;
      padding: 0;
      list-style: none;
      font-size: var(--fs-xs);
      color: var(--fg-2);
      font-variant-numeric: tabular-nums;
    }
    .legend li {
      display: flex;
      align-items: center;
      gap: 6px;
    }
    .legend i {
      width: 10px;
      height: 10px;
      border-radius: 50%;
    }
    .credit {
      margin: 0;
      align-self: flex-end;
      font-size: var(--fs-2xs);
      color: var(--fg-3);
    }
    .side {
      display: flex;
      flex-direction: column;
      gap: var(--sp-4);
    }
    .picked {
      display: flex;
      flex-direction: column;
      gap: var(--sp-4);
    }
    .picked-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--sp-2);
    }
    .picked h3 {
      margin: 0;
      font-size: var(--fs-lg);
    }
    dl {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: var(--sp-3) var(--sp-4);
      margin: 0;
    }
    dt {
      font-size: var(--fs-xs);
    }
    dd {
      margin: 0;
      font-variant-numeric: tabular-nums;
      font-weight: var(--fw-medium);
    }
    .mine {
      display: flex;
      flex-direction: column;
      gap: var(--sp-1);
      margin: 0;
    }
    .mine .faint {
      font-size: var(--fs-xs);
    }
    .flat {
      margin: 0;
    }
    .scroll {
      overflow-x: auto;
    }
    .more {
      margin-top: var(--sp-3);
    }
    .n {
      text-align: right;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
    }
    .table tbody th {
      font-size: inherit;
      color: var(--fg);
    }
    tr.on {
      background: var(--hover);
    }
    .link {
      padding: 0;
      border: 0;
      background: none;
      text-align: left;
      cursor: pointer;
    }
    .link:hover {
      text-decoration: underline;
      text-underline-offset: 3px;
    }
  `,
})
export class AreaMap {
  protected readonly bloc = inject(AreaMapBloc);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);

  /** The city of the market it is part of; null: the user picks one here. */
  readonly place = input<string | null>(null);

  private readonly query = toSignal(this.route.queryParamMap, { requireSync: true });

  protected readonly shows = SHOWS;
  protected readonly types = TYPES;
  protected readonly askedTypes = ASKED_TYPES;
  protected readonly states = STATES;
  protected readonly bedrooms = BEDROOMS;
  protected readonly most = ROWS;
  protected readonly whole = whole;

  protected readonly city = this.bloc.city;
  protected readonly scope = this.bloc.scope;
  protected readonly says = computed(() =>
    this.city()?.asking
      ? 'What homes are offered for, per m²'
      : SHOWS.find((s) => s.id === this.scope().show)!.says,
  );
  protected readonly column = computed(
    () =>
      ({ price: 'Per m²', change: 'In a year', rent: 'A year', yield: 'Yield' })[this.scope().show],
  );

  protected readonly rows = computed(() => {
    const a = this.bloc.areas.hasValue() ? this.bloc.areas.value() : null;
    return a ? mapRows(this.scope().show, a.sale, a.rent) : null;
  });
  protected readonly verdict = computed(() =>
    mapVerdict(this.scope().show, this.rows() ?? [], this.city()?.asking),
  );
  protected readonly scale = computed(() =>
    mapScale(this.scope().show, this.rows() ?? [], this.currency()),
  );
  protected readonly points = computed(() => {
    const c = this.city();
    return c ? mapPoints(this.scope().show, this.rows() ?? [], c, this.scale()) : [];
  });
  private readonly houses = computed(() =>
    this.bloc.houses.hasValue() ? this.bloc.houses.value() : [],
  );
  protected readonly pins = computed(() => {
    const c = this.city();
    return c ? mapPins(this.houses(), c) : [];
  });
  protected readonly area = computed(
    () => this.rows()?.find((r) => r.id === this.scope().area) ?? null,
  );
  protected readonly mine = computed(() =>
    this.houses().filter((h) => h.placeId === this.scope().area),
  );
  private readonly currency = computed(() => this.city()?.currency ?? '');

  constructor() {
    effect(() => {
      const q = this.query();
      this.bloc.add({ type: 'opened', scope: scopeOf((k) => q.get(k)), place: this.place() });
    });
  }

  protected cash(v: number | null): string {
    return v === null ? '–' : shortMoney(v, this.currency());
  }

  protected text(show: 'price' | 'change' | 'rent' | 'yield', v: number | null): string {
    return valueText(show, v, this.currency());
  }

  /** Every choice goes to the URL, and comes back from there. */
  protected go(queryParams: Record<string, string | null>): void {
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams,
      queryParamsHandling: 'merge',
    });
  }

  protected retry(): void {
    this.bloc.cities.reload();
    this.bloc.areas.reload();
  }
}
