// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input, model, output } from '@angular/core';
import { plural } from '../core/dataset';
import { Comparison } from '../overview/attention';

/** One source in the ranking: its events, its share of the biggest, and how it changed. */
export interface Ranked {
  label: string;
  total: number;
  share: number;
  color: string;
  /** Against the period before; null for "Other", or while it loads. */
  cmp: Comparison | null;
}

const numberFormat = new Intl.NumberFormat();

/**
 * The Sources list of Explore's Events view: sources ranked unusual first, then by events, with a search box and
 * "Show all". It draws what the page hands it; the ranking itself is computed in the page (graphs/view.ts).
 */
@Component({
  selector: 'app-terminals-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel terminals">
      <div class="panel-head">
        <h2>
          {{ sourcesTitle() }}
          <span class="faint hint">unusual first, then by {{ rowLabel() }}</span>
        </h2>
        <input
          class="input small mono"
          type="search"
          [placeholder]="'Find a ' + sourceLabel().toLowerCase() + '…'"
          [attr.aria-label]="'Find a ' + sourceLabel().toLowerCase()"
          [value]="query()"
          (input)="query.set($any($event.target).value)"
        />
      </div>
      <ol class="rank">
        @for (r of list().items; track r.label) {
          <li>
            <button (click)="pick.emit(r.label)" [disabled]="r.label === 'Other' || !!picked()">
              <span class="name">{{ r.label }}</span>
              <span class="mono num">{{ fmt(r.total) }}</span>
              <span class="bar"
                ><span [style.width.%]="r.share * 100" [style.background]="r.color"></span
              ></span>
              <span class="cmp">
                @if (r.cmp; as c) {
                  <span
                    class="change"
                    [class.up]="c.tone === 'up'"
                    [class.down]="c.tone === 'down'"
                    [title]="c.title.replace('usually', previousText() + ':')"
                    >{{ c.label }}</span
                  >
                }
              </span>
            </button>
          </li>
        } @empty {
          @if (loading()) {
            @for (i of [1, 2, 3, 4, 5, 6]; track i) {
              <li class="skeleton" style="height: 34px; margin: 6px 16px"></li>
            }
          } @else {
            <li class="muted none">
              {{
                query()
                  ? 'No listed ' + sourceLabel().toLowerCase() + ' matches.'
                  : 'No ' + rowLabel() + ' in this range.'
              }}
            </li>
          }
        }
      </ol>
      @if (list().expandable || hasOther()) {
        <div class="more">
          @if (list().expandable) {
            <button class="btn small" (click)="all.set(!all())">
              @if (all()) {
                Show top <span class="data">10</span>
              } @else {
                Show all <span class="data">{{ total() }}</span>
              }
            </button>
          }
          @if (hasOther()) {
            <span class="faint hint"
              >Under 3 days, only the biggest {{ sourcesTitle().toLowerCase() }} are listed.</span
            >
          }
        </div>
      }
    </section>
  `,
  styles: `
    .hint {
      font-size: 12px;
      font-weight: 400;
      color: var(--fg-3);
    }
    .terminals .rank button {
      grid-template-columns: minmax(72px, 28%) minmax(0, 1fr) minmax(72px, auto) 52px;
      grid-template-areas: 'name bar num cmp';
    }
    .terminals .cmp {
      grid-area: cmp;
      text-align: right;
    }
    .terminals .change {
      font-size: 11.5px;
      padding: 1px 6px;
    }
    .terminals {
      margin-top: 16px;
    }
    .terminals .rank {
      max-height: none;
    }
    .none {
      padding: 10px 16px;
    }
    .more {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
      padding: 10px 16px;
      border-top: 1px solid var(--line);
    }
  `,
})
export class TerminalsPanel {
  /** The sources to list, and whether there are more than the top ones. */
  readonly list = input.required<{ items: readonly Ranked[]; expandable: boolean }>();
  /** How many sources there are in all, for "Show all 42". */
  readonly total = input.required<number>();
  readonly loading = input(false);
  /** Some events are in "Other" (under 3 days, only the biggest sources are listed). */
  readonly hasOther = input(false);
  /** The source already picked: the list is then one source long and cannot be narrowed further. */
  readonly picked = input<string | undefined>();
  readonly sourceLabel = input('Source');
  readonly rowLabel = input('events');
  /** "the day before", "the 30 days before": what the change badges compare with. */
  readonly previousText = input('');
  readonly query = model('');
  readonly all = model(false);
  readonly pick = output<string>();

  protected readonly sourcesTitle = computed(() => plural(this.sourceLabel()));

  protected fmt(n: number | null): string {
    return n === null ? '—' : numberFormat.format(n);
  }
}
