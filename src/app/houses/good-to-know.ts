// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { HouseFact, HouseFacts } from '../data/models/houses';
import { FACT_AUDIENCE } from './fields';
import { byTopic } from './record-facts';

/** How many entries are shown before the owner asks for all. */
const FIRST_FACTS = 5;

/** What guests and tenants should know about a house, as its owner wrote it. */
@Component({
  selector: 'app-good-to-know',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="block">
      <div class="block-head">
        <div>
          <span class="eyebrow">Good to know</span>
          <h2>What guests and tenants should know</h2>
          @if (facts()?.items?.length) {
            <p class="sub faint">
              {{ count(facts()!.used) }} of {{ count(facts()!.limit) }} characters
            </p>
          }
        </div>
        @if (facts()) {
          <button type="button" class="btn small" (click)="added.emit()">+ Add</button>
        }
      </div>
      <div class="surface">
        @if (failed()) {
          <p class="muted flat" role="alert">
            This could not be loaded.
            <button type="button" class="btn small" (click)="retried.emit()">Try again</button>
          </p>
        } @else if (facts(); as read) {
          @for (g of groups(); track g.topic) {
            @if (g.topic) {
              <h3>{{ g.topic }}</h3>
            }
            <ul>
              @for (f of g.facts; track f.id) {
                <li>
                  <div class="words">
                    @if (f.question) {
                      <strong>{{ f.question }}</strong>
                    }
                    <p>{{ f.text }}</p>
                    @if (f.caveat) {
                      <p class="muted"><span class="caveat">Caveat:</span> {{ f.caveat }}</p>
                    }
                    <span class="faint who">{{ audience[f.audience] }}</span>
                  </div>
                  <button
                    type="button"
                    class="btn ghost small"
                    [attr.aria-label]="'Edit: ' + (f.question ?? f.text)"
                    (click)="edited.emit(f)"
                  >
                    Edit
                  </button>
                </li>
              }
            </ul>
          } @empty {
            <p class="muted flat">Add what guests and tenants often ask about this house.</p>
          }
          @if (read.items.length > first) {
            <button
              type="button"
              class="btn ghost small more"
              [attr.aria-expanded]="all()"
              (click)="toggled.emit()"
            >
              {{ all() ? 'Show fewer' : 'Show all ' + read.items.length }}
            </button>
          }
        } @else {
          <div class="skeleton" style="height: 48px"></div>
        }
      </div>
    </section>
  `,
  styles: `
    .flat,
    .words p {
      margin: 0;
    }
    h3 {
      margin: var(--sp-4) 0 0;
      font-size: var(--fs-md);
    }
    h3:first-child {
      margin-top: 0;
    }
    ul {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    li {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: var(--sp-4);
      padding: var(--sp-3) 0;
    }
    li + li {
      border-top: 1px solid var(--line);
    }
    .words {
      display: grid;
      gap: 4px;
      min-width: 0;
    }
    .words p {
      white-space: pre-line;
      overflow-wrap: anywhere;
    }
    .caveat {
      font-weight: var(--fw-strong);
    }
    .who {
      font-size: var(--fs-xs);
    }
    .more {
      margin-top: var(--sp-2);
    }
  `,
})
export class GoodToKnow {
  /** Null until they are read. */
  readonly facts = input.required<HouseFacts | null>();
  readonly failed = input(false);
  /** Show every entry, not only the first. */
  readonly all = input(false);
  readonly added = output();
  readonly edited = output<HouseFact>();
  readonly toggled = output();
  readonly retried = output();

  protected readonly first = FIRST_FACTS;
  protected readonly audience = FACT_AUDIENCE;
  protected readonly groups = computed(() => {
    const sorted = byTopic(this.facts()?.items ?? []).flatMap((g) => g.facts);
    return byTopic(this.all() ? sorted : sorted.slice(0, FIRST_FACTS));
  });

  protected count(n: number): string {
    return n.toLocaleString('en-GB');
  }
}
