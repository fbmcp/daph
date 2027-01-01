// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Review } from '../data/models/reviews';
import { ReviewReply } from './review-reply';
import { ReviewTopics } from './review-topics';
import { ReviewsBloc } from './reviews.bloc';
import { outOfTen, SAFETY } from './reviews-model';
import { day } from './words';

/** One review: what the guest wrote, what it is about, and the reply. */
@Component({
  selector: 'app-review-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, ReviewTopics, ReviewReply],
  template: `
    @let r = review();
    <article class="surface review" [attr.data-id]="r.id">
      <header>
        <div class="what">
          <span>
            <strong>{{ r.guestName ?? 'A guest' }}</strong>
            @if (r.score !== null) {
              · {{ outOfTen(r.score) }}
            }
            @if (r.urgent) {
              <span class="tag keeps-coming-up">Danger</span>
            }
          </span>
          <span class="faint">
            {{ r.platform }}
            @if (!houseId()) {
              ·
              <a [routerLink]="['/houses', r.houseId]" [queryParams]="{ tab: 'reviews' }">{{
                r.houseName
              }}</a>
            }
            @if (r.checkIn && r.checkOut) {
              · stayed {{ day(r.checkIn) }} – {{ day(r.checkOut) }}
            }
          </span>
        </div>
        <span class="faint">{{ day(r.writtenAt.slice(0, 10)) }}</span>
      </header>

      @if (r.hidden) {
        <p class="muted">
          {{ r.platform }} shows this review after you have reviewed the guest, or when the time for
          that is over.
        </p>
      } @else if (r.text) {
        <p class="words" [attr.lang]="r.language">{{ r.text }}</p>
        @if (r.english) {
          <p class="words muted"><span class="eyebrow">In English</span> {{ r.english }}</p>
        }
      } @else {
        <p class="muted">Only a score, no text.</p>
      }

      @if (r.text) {
        <app-review-topics [review]="r" [sorting]="sorting()" />
      }

      @if (r.urgent) {
        <div class="acts start">
          <button
            type="button"
            class="btn small"
            [disabled]="!!bloc.state().busy"
            (click)="
              bloc.add({
                type: 'taskPressed',
                houseId: r.houseId,
                topic: safety,
                review: r,
              })
            "
          >
            Create a task
          </button>
          <button
            type="button"
            class="btn ghost small"
            [disabled]="!!bloc.state().busy"
            (click)="bloc.add({ type: 'dealtWithPressed', id: r.id })"
          >
            I dealt with it
          </button>
        </div>
      }

      <app-review-reply [review]="r" />
    </article>
  `,
  styles: `
    /* Its parts stand in the layout of the page around it. */
    :host {
      display: contents;
    }
    p {
      margin: 0;
    }
    .what {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .acts {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--sp-3);
    }
    .tag {
      margin-left: 6px;
      font-size: var(--fs-xs);
      color: var(--warn);
    }
    .tag.keeps-coming-up {
      color: var(--danger);
    }
    .review {
      display: flex;
      flex-direction: column;
      gap: var(--sp-3);
      padding-block: var(--sp-4);
      margin-bottom: var(--sp-3);
    }
    .words {
      white-space: pre-line;
      overflow-wrap: anywhere;
    }
    .review header {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: var(--sp-3);
    }
  `,
})
export class ReviewCard {
  protected readonly bloc = inject(ReviewsBloc);

  readonly review = input.required<Review>();
  /** Absent: the list is of all houses, so the card names its house. */
  readonly houseId = input<string | undefined>(undefined);
  /** Reviews are still being sorted. */
  readonly sorting = input(false);

  protected readonly safety = SAFETY;
  protected readonly outOfTen = outOfTen;
  protected readonly day = day;
}
