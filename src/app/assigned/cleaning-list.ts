// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { CleaningGroup, CleaningLike, dayText, nextGuestText } from './assigned-model';

/** Cleanings by when they are due, for whoever cleans and for the owner. */
@Component({
  selector: 'app-cleaning-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @for (g of groups(); track g.id) {
      <h3 [class.bad]="g.id === 'late'">
        {{ g.title }} <span class="faint">{{ g.cleanings.length }}</span>
      </h3>
      <ul class="surface">
        @for (c of g.cleanings; track c.id) {
          <li>
            <div class="what">
              <span>
                {{ houses().get(c.houseId)?.name }}
                @if (c.urgent && c.state === 'planned') {
                  <span class="tag">Urgent</span>
                }
              </span>
              <span class="faint">{{ about(c) }}</span>
            </div>
            <span class="due" [class.bad]="c.late">{{ dayText(c.leavesOn, today()) }}</span>
            <button
              type="button"
              class="btn small"
              [class.ghost]="c.state === 'done'"
              [attr.aria-label]="
                (c.state === 'done' ? 'Open again: ' : 'Mark done: ') +
                (houses().get(c.houseId)?.name ?? '')
              "
              (click)="cleaned.emit({ id: c.id, done: c.state !== 'done' })"
            >
              {{ c.state === 'done' ? 'Open again' : 'Mark done' }}
            </button>
          </li>
        }
      </ul>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: var(--sp-3);
    }
    h3 {
      margin: var(--sp-2) 0 0;
      font-size: var(--fs-md);
    }
    ul {
      list-style: none;
      margin: 0;
      padding-block: var(--sp-2);
    }
    li {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto 110px;
      align-items: center;
      gap: var(--sp-3);
      padding: var(--sp-3) 0;
      border-bottom: 1px solid var(--line);
    }
    li:last-child {
      border-bottom: 0;
    }
    .what {
      display: grid;
      gap: 2px;
      min-width: 0;
    }
    .what .faint {
      font-size: var(--fs-sm);
    }
    .due {
      font-variant-numeric: tabular-nums;
    }
    .tag {
      margin-left: 6px;
      font-size: var(--fs-xs);
      color: var(--warn);
    }
    .bad {
      color: var(--danger);
    }
    .btn {
      justify-content: center;
    }
    @media (max-width: 560px) {
      li {
        grid-template-columns: minmax(0, 1fr) auto;
      }
      .btn {
        grid-column: 1 / -1;
        height: 40px;
      }
    }
  `,
})
export class CleaningList<T extends CleaningLike> {
  readonly groups = input.required<readonly CleaningGroup<T>[]>();
  readonly houses = input.required<ReadonlyMap<string, { name: string }>>();
  readonly today = input.required<string>();
  /** What is known of a cleaning besides the next guest: where it is, or who did it. */
  readonly more = input<(c: T) => string>(() => '');
  readonly cleaned = output<{ id: string; done: boolean }>();

  protected readonly dayText = dayText;

  protected about(c: T): string {
    const next = c.state === 'planned' ? nextGuestText(c, this.today()) : '';
    return [next, this.more()(c)].filter(Boolean).join(' · ');
  }
}
