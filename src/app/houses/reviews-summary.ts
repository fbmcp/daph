// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { ReviewSummary } from '../data/models/reviews';
import { ReviewsBloc } from './reviews.bloc';
import { complaintsText, LABEL_NAMES, outOfTen, praiseText, topicName } from './reviews-model';

/** What the reviews say together: the scores, what keeps coming up, and what guests talk about. */
@Component({
  selector: 'app-reviews-summary',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    @let s = summary();
    @if (s.platforms.length) {
      <section class="surface platforms" aria-label="Scores">
        @for (p of s.platforms; track p.platform) {
          <div>
            <span class="muted">{{ p.platform }}</span>
            <strong>{{ p.score === null ? 'No score' : outOfTen(p.score) }}</strong>
            <span class="faint">{{ p.count }} {{ p.count === 1 ? 'review' : 'reviews' }}</span>
          </div>
        }
      </section>
    }

    @if (s.problems.length) {
      <section class="block" aria-labelledby="problems-title">
        <div class="block-head"><h2 id="problems-title">Keeps coming up</h2></div>
        <ul class="surface rows">
          @for (p of s.problems; track p.houseId + p.topic) {
            <li>
              <div class="what">
                <span>{{ topicName(p.topic) }}</span>
                <span class="faint">
                  @if (!houseId()) {
                    {{ p.houseName }} ·
                  }
                  {{ complaintsText(p.complaints) }}
                  @if (p.praise) {
                    · {{ praiseText(p.praise) }}
                  }
                </span>
              </div>
              <span class="acts">
                <a
                  class="btn small"
                  [routerLink]="houseId() ? [] : ['/houses', p.houseId]"
                  [queryParams]="{ tab: 'reviews', topic: p.topic, good: false }"
                  [attr.aria-label]="'Read them: ' + topicName(p.topic) + ', ' + p.houseName"
                  >Read them</a
                >
                @if (p.hasTask) {
                  <span class="faint">A task is open</span>
                } @else {
                  <button
                    type="button"
                    class="btn ghost small"
                    [disabled]="!!bloc.state().busy"
                    [attr.aria-label]="'Create a task: ' + topicName(p.topic) + ', ' + p.houseName"
                    (click)="bloc.add({ type: 'taskPressed', houseId: p.houseId!, topic: p.topic })"
                  >
                    Create a task
                  </button>
                }
              </span>
            </li>
          }
        </ul>
      </section>
    }

    @if (s.topics.length) {
      <section class="block" aria-labelledby="topics-title">
        <div class="block-head"><h2 id="topics-title">What guests talk about</h2></div>
        <ul class="surface rows topics">
          @for (t of s.topics; track t.topic) {
            <li [attr.data-topic]="t.topic">
              <div class="what">
                <span>
                  {{ topicName(t.topic) }}
                  @if (labels[t.label]; as l) {
                    <span class="tag" [class]="t.label">{{ l }}</span>
                  }
                </span>
              </div>
              <span class="acts">
                @if (t.complaints) {
                  <a
                    [routerLink]="[]"
                    [queryParams]="{ topic: t.topic, good: false, show: null }"
                    queryParamsHandling="merge"
                    [attr.aria-label]="topicName(t.topic) + ': ' + complaintsText(t.complaints)"
                    >{{ complaintsText(t.complaints) }}</a
                  >
                }
                @if (t.praise) {
                  <a
                    [routerLink]="[]"
                    [queryParams]="{ topic: t.topic, good: true, show: null }"
                    queryParamsHandling="merge"
                    [attr.aria-label]="topicName(t.topic) + ': ' + praiseText(t.praise)"
                    >{{ praiseText(t.praise) }}</a
                  >
                }
              </span>
            </li>
          }
        </ul>
      </section>
    }
  `,
  styles: `
    /* Its parts stand in the layout of the page around it. */
    :host {
      display: contents;
    }
    .platforms {
      display: flex;
      flex-wrap: wrap;
      gap: var(--sp-6);
    }
    .platforms div,
    .what {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .rows {
      list-style: none;
      margin: 0;
      padding-block: var(--sp-2);
    }
    .rows li {
      padding: var(--sp-2) 0;
      border-bottom: 1px solid var(--line);
    }
    .rows li:last-child {
      border-bottom: 0;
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
    .tag.goes-well {
      color: var(--ok);
    }
    .tag.keeps-coming-up {
      color: var(--danger);
    }
    .block-head {
      flex-wrap: wrap;
    }
    .rows li {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: var(--sp-3);
    }
  `,
})
export class ReviewsSummary {
  protected readonly bloc = inject(ReviewsBloc);

  readonly summary = input.required<ReviewSummary>();
  /** Absent: the reviews of all houses. */
  readonly houseId = input<string | undefined>(undefined);

  protected readonly labels = LABEL_NAMES;
  protected readonly outOfTen = outOfTen;
  protected readonly topicName = topicName;
  protected readonly complaintsText = complaintsText;
  protected readonly praiseText = praiseText;
}
