// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MoreRows } from '../ui/more-rows';
import { ReviewsBloc } from './reviews.bloc';
import { filterText, reviewFilter, reviewsVerdict } from './reviews-model';
import { ReviewsSummary } from './reviews-summary';
import { AiAgreement } from './ai-agreement';
import { ReviewCard } from './review-card';

/**
 * What guests say about one house or about all: what keeps coming up, every review, and the replies. A reply is posted
 * only after its owner read it and pressed the button for that one review.
 */
@Component({
  selector: 'app-reviews',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [ReviewsBloc],
  imports: [RouterLink, MoreRows, AiAgreement, ReviewsSummary, ReviewCard],
  template: `
    @if (summary(); as s) {
      <p class="page-lead">{{ verdict(s) }}</p>
      @if (s.unsorted) {
        <p class="muted small">
          {{ s.unsorted }} of them {{ s.unsorted === 1 ? 'is' : 'are' }} still being sorted, so the
          figures will change a little.
        </p>
      }
      @if (s.limitReached) {
        <p class="note" role="status">
          Your AI limit for this month is used up. Until next month new reviews are not sorted, no
          replies are suggested and nothing is marked as urgent, so please read new reviews
          yourself.
        </p>
      }
    }

    @if (bloc.state().message; as m) {
      <p class="note" [class.ok]="m.ok" [class.bad]="!m.ok" role="status">{{ m.text }}</p>
    }

    @if (bloc.summary.error() || bloc.read.error()) {
      <div class="error-box">
        The reviews could not be loaded.
        <button
          type="button"
          class="btn ghost small"
          (click)="bloc.add({ type: 'refreshPressed' })"
        >
          Try again
        </button>
      </div>
    }

    @if (summary(); as s) {
      @if (!s.available && !bloc.page()?.total) {
        <section class="surface">
          <p class="muted">Reviews are not switched on for this portal.</p>
        </section>
      } @else {
        @if (s.available) {
          <app-ai-agreement kind="reviews" (saved)="bloc.add({ type: 'refreshPressed' })" />
        }
        <app-reviews-summary [summary]="s" [houseId]="houseId()" />

        <section class="block" aria-labelledby="list-title">
          <div class="block-head">
            <h2 id="list-title">{{ shown() || 'All reviews' }}</h2>
            <nav class="seg" aria-label="Which reviews">
              <a
                [routerLink]="[]"
                [queryParams]="all"
                queryParamsHandling="merge"
                [class.on]="!shown()"
                >All</a
              >
              @if (s.urgent || show() === 'urgent') {
                <a
                  [routerLink]="[]"
                  [queryParams]="{ show: 'urgent', topic: null, good: null }"
                  queryParamsHandling="merge"
                  [class.on]="show() === 'urgent'"
                  >Danger · {{ s.urgent }}</a
                >
              }
              @if (s.repliesReady || show() === 'replies') {
                <a
                  [routerLink]="[]"
                  [queryParams]="{ show: 'replies', topic: null, good: null }"
                  queryParamsHandling="merge"
                  [class.on]="show() === 'replies'"
                  >Replies to read · {{ s.repliesReady }}</a
                >
              }
            </nav>
          </div>

          @if (bloc.page(); as page) {
            @for (r of page.items; track r.id) {
              <app-review-card [review]="r" [houseId]="houseId()" [sorting]="!!s.unsorted" />
            } @empty {
              <section class="surface">
                <p class="muted">
                  {{ shown() ? 'There are none now.' : 'What guests write shows here.' }}
                </p>
              </section>
            }
            <app-more-rows
              [shown]="page.items.length"
              [total]="page.total"
              [loading]="bloc.read.isLoading()"
              [words]="{ what: 'reviews' }"
              (more)="bloc.add({ type: 'morePressed' })"
            />
          } @else if (!bloc.read.error()) {
            <div class="skeleton" style="height: 280px"></div>
          }
        </section>
      }
    } @else if (!bloc.summary.error()) {
      <div class="skeleton" style="height: 280px"></div>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--sp-5);
    }
    p {
      margin: 0;
    }
    .small {
      font-size: var(--fs-sm);
    }
    .ok {
      color: var(--ok);
    }
    .bad {
      color: var(--danger);
    }
    .seg {
      max-width: 100%;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .seg a {
      flex: none;
      padding: 6px 14px;
      border-radius: var(--r-pill);
      font-size: var(--fs-sm);
      color: var(--fg-2);
      text-decoration: none;
    }
    .seg a.on {
      background: var(--accent);
      color: var(--accent-fg);
    }
    .block-head {
      flex-wrap: wrap;
    }
  `,
})
export class Reviews {
  protected readonly bloc = inject(ReviewsBloc);

  /** Absent: the reviews of all houses. */
  readonly houseId = input<string | undefined>(undefined);
  readonly topic = input<string | undefined>(undefined);
  readonly good = input<string | undefined>(undefined);
  readonly show = input<string | undefined>(undefined);

  protected readonly summary = computed(() =>
    this.bloc.summary.hasValue() ? this.bloc.summary.value() : null,
  );
  protected readonly shown = computed(() => filterText(this.bloc.state().filter));

  protected readonly all = { show: null, topic: null, good: null };
  protected readonly verdict = reviewsVerdict;

  constructor() {
    effect(() =>
      this.bloc.add({
        type: 'opened',
        filter: reviewFilter({
          houseId: this.houseId(),
          topic: this.topic(),
          good: this.good(),
          show: this.show(),
        }),
      }),
    );
  }
}
