// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import type { Review } from '../data/models/reviews';
import { ReviewsBloc } from './reviews.bloc';
import { topicName, TOPICS } from './reviews-model';

/** What a review is about. The owner can correct it. */
@Component({
  selector: 'app-review-topics',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let r = review();
    <div class="about">
      @if (bloc.state().editing?.id === r.id) {
        <div class="edit" role="group" aria-label="What this review is about">
          @for (t of bloc.state().editing!.topics; track t.topic + t.good) {
            <span class="chip" [class.good]="t.good">
              {{ topicName(t.topic) }} · {{ t.good ? 'good' : 'bad' }}
              <button
                type="button"
                [attr.aria-label]="'Remove ' + topicName(t.topic)"
                (click)="bloc.add({ type: 'topicRemoved', index: $index })"
              >
                ×
              </button>
            </span>
          }
          <input
            #word
            class="input"
            list="review-topics"
            maxlength="40"
            aria-label="Another subject"
            placeholder="Another subject"
          />
          <datalist id="review-topics">
            @for (t of topics; track t) {
              <option [value]="t"></option>
            }
          </datalist>
          <button type="button" class="btn ghost small" (click)="addTopic(word, true)">
            + Good
          </button>
          <button type="button" class="btn ghost small" (click)="addTopic(word, false)">
            + Bad
          </button>
          <button
            type="button"
            class="btn primary small"
            [disabled]="!!bloc.state().busy"
            (click)="bloc.add({ type: 'topicsSaved' })"
          >
            Save the subjects
          </button>
          <button
            type="button"
            class="btn ghost small"
            (click)="bloc.add({ type: 'topicsClosed' })"
          >
            Cancel
          </button>
        </div>
      } @else {
        @if (!r.sorted && sorting()) {
          <span class="faint">Not sorted yet</span>
        }
        @for (t of r.topics; track t.topic + t.good) {
          <span
            class="chip"
            [class.good]="t.good"
            [title]="t.quote ? '“' + t.quote + '”' : 'You set this'"
            >{{ topicName(t.topic) }} · {{ t.good ? 'good' : 'bad' }}</span
          >
        }
        <button
          type="button"
          class="btn ghost small"
          (click)="bloc.add({ type: 'topicsOpened', review: r })"
        >
          {{ r.topics.length ? 'Correct' : 'Add a subject' }}
        </button>
      }
    </div>
  `,
  styles: `
    /* Its parts stand in the layout of the page around it. */
    :host {
      display: contents;
    }
    .about,
    .edit {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--sp-3);
    }
    .chip {
      padding: 2px 8px;
      border: 1px solid var(--line);
      border-radius: 999px;
      font-size: var(--fs-xs);
      color: var(--danger);
    }
    .chip.good {
      color: var(--ok);
    }
    .chip button {
      border: 0;
      padding: 0 2px;
      background: none;
      color: inherit;
      cursor: pointer;
    }
  `,
})
export class ReviewTopics {
  protected readonly bloc = inject(ReviewsBloc);

  readonly review = input.required<Review>();
  /** Reviews are still being sorted. */
  readonly sorting = input(false);

  protected readonly topics = TOPICS;
  protected readonly topicName = topicName;

  protected addTopic(word: HTMLInputElement, good: boolean): void {
    this.bloc.add({ type: 'topicAdded', topic: word.value, good });
    word.value = '';
  }
}
