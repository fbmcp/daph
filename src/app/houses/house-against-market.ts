// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RangeBar } from '../charts/range-bar';
import type { House } from '../data/models/houses';
import { HouseDetailBloc } from './house-detail.bloc';
import { moveText, shortMoney, signedPercent } from './house-market';
import { money } from './words';

/** What homes like this one sell and rent for in its area. */
@Component({
  selector: 'app-house-against-market',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RangeBar],
  template: `
    @let h = house();
    <section class="block">
      <div class="block-head">
        <div>
          <span class="eyebrow">Market</span>
          <h2>Against similar homes</h2>
        </div>
      </div>
      <div class="surface market">
        @if (!hasPlace()) {
          <p class="muted flat">
            Say which market area this house is in to see what similar homes sell and rent for.
          </p>
          <button type="button" class="btn small" (click)="editHouse.emit()">Pick the area</button>
        } @else if (h.type === 'other') {
          <p class="muted flat">There is no market to compare this type of house with.</p>
        } @else if (bloc.market.error()) {
          <p class="muted flat">The market figures could not be read.</p>
        } @else if (bloc.market.isLoading()) {
          <div class="skeleton" style="height: 96px"></div>
        } @else if (bloc.market.hasValue() ? bloc.market.value() : null; as mk) {
          <p class="says">{{ mk.verdict }}</p>
          <div class="sides">
            @for (side of [mk.sale, mk.rent]; track $index) {
              @if (side) {
                <div>
                  <span class="faint">{{ side.title }}</span>
                  @if (side.against; as a) {
                    <span class="figure-sm">{{ amount(a.mine, mk.currency, a.perMetre) }}</span>
                    @if (a.low !== null && a.high !== null) {
                      <app-range-bar
                        [low]="a.low"
                        [median]="a.median"
                        [high]="a.high"
                        [value]="a.mine"
                        [format]="formatOf(mk.currency)"
                      />
                    } @else {
                      <span class="faint"
                        >middle {{ amount(a.median, mk.currency, a.perMetre) }}</span
                      >
                    }
                  } @else {
                    <span class="figure-sm">{{ money(side.similar.median, mk.currency) }}</span>
                    @if (side.similar.p25 !== null && side.similar.p75 !== null) {
                      <app-range-bar
                        [low]="side.similar.p25"
                        [median]="side.similar.median!"
                        [high]="side.similar.p75"
                        [format]="formatOf(mk.currency)"
                      />
                    }
                  }
                  <span class="faint">{{ side.group }}</span>
                </div>
              }
            }
            @if (mk.since; as s) {
              <div>
                <span class="faint">Prices here since {{ s.year }}</span>
                <span class="figure-sm">{{ moveText(s.market) }}</span>
                @if (s.mine !== null) {
                  <span class="muted">Yours: {{ signed(s.mine) }}</span>
                } @else if (s.atMarket !== null) {
                  <span class="muted"
                    >What you paid would be about {{ money(s.atMarket, mk.currency) }} today</span
                  >
                }
              </div>
            }
          </div>
          @if (!mk.sale?.against && h.currentValue === null) {
            <button type="button" class="btn ghost small" (click)="editHouse.emit()">
              Add what yours is worth
            </button>
          }
          @if (mk.credit) {
            <p class="credit">{{ mk.credit }}</p>
          }
        } @else {
          <p class="muted flat">There are too few similar homes to compare with.</p>
        }
      </div>
    </section>
  `,
  styles: `
    /* Its parts stand in the layout of the page around it. */
    :host {
      display: contents;
    }
    .market {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--sp-4);
    }
    .flat,
    .says,
    .credit {
      margin: 0;
    }
    .says {
      font-size: var(--fs-lg);
      font-weight: var(--fw-strong);
    }
    .sides {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
      gap: var(--sp-6);
      width: 100%;
    }
    .sides > div {
      display: flex;
      flex-direction: column;
      gap: var(--sp-2);
    }
    .sides .faint,
    .sides .muted {
      font-size: var(--fs-xs);
    }
    .credit {
      align-self: flex-end;
      font-size: var(--fs-2xs);
      color: var(--fg-3);
    }
    .figure-sm {
      font-size: var(--fs-2xl);
      font-weight: var(--fw-display);
      font-variant-numeric: tabular-nums;
    }
  `,
})
export class HouseAgainstMarket {
  protected readonly bloc = inject(HouseDetailBloc);

  readonly house = input.required<House>();
  readonly editHouse = output();

  protected readonly money = money;
  protected readonly signed = signedPercent;
  protected readonly moveText = moveText;
  protected readonly hasPlace = computed(() =>
    this.bloc.places().some((p) => p.id === this.house().placeId),
  );

  protected amount(v: number | null, currency: string, perMetre: boolean): string {
    return perMetre && v !== null ? `${shortMoney(v, currency)} per m²` : money(v, currency);
  }

  private readonly formats = new Map<string, (v: number) => string>();
  /** One function per currency, so the chart's input does not change on every check. */
  protected formatOf(currency: string): (v: number) => string {
    let f = this.formats.get(currency);
    if (!f) this.formats.set(currency, (f = (v) => shortMoney(v, currency)));
    return f;
  }
}
