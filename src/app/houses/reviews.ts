// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, effect, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type { Review } from '../data/models/houses';
import { MoreRows } from '../ui/more-rows';
import { day } from './houses-model';
import { replyText, ReviewsBloc } from './reviews.bloc';
import {
  complaintsText,
  filterText,
  LABEL_NAMES,
  MAX_REPLY,
  outOfTen,
  praiseText,
  reviewFilter,
  reviewsVerdict,
  SAFETY,
  topicName,
  TOPICS,
} from './reviews-model';

/**
 * What guests say about one house or about all: what keeps coming up, every review, and the replies. A reply is posted
 * only after its owner read it and pressed the button for that one review.
 */
@Component({
  selector: 'app-reviews',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [ReviewsBloc],
  imports: [RouterLink, MoreRows],
  template: `
    @if (summary(); as s) {
      <p class="page-lead">{{ verdict(s) }}</p>
      @if (s.unsorted) {
        <p class="muted small">
          {{ s.unsorted }} of them {{ s.unsorted === 1 ? 'is' : 'are' }} still being sorted, so the
          figures will change a little.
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
                        [attr.aria-label]="
                          'Create a task: ' + topicName(p.topic) + ', ' + p.houseName
                        "
                        (click)="
                          bloc.add({ type: 'taskPressed', houseId: p.houseId!, topic: p.topic })
                        "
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
                        <a
                          [routerLink]="['/houses', r.houseId]"
                          [queryParams]="{ tab: 'reviews' }"
                          >{{ r.houseName }}</a
                        >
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
                    {{ r.platform }} shows this review after you have reviewed the guest, or when
                    the time for that is over.
                  </p>
                } @else if (r.text) {
                  <p class="words" [attr.lang]="r.language">{{ r.text }}</p>
                  @if (r.english) {
                    <p class="words muted">
                      <span class="eyebrow">In English</span> {{ r.english }}
                    </p>
                  }
                } @else {
                  <p class="muted">Only a score, no text.</p>
                }

                @if (r.text) {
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
                        <button
                          type="button"
                          class="btn ghost small"
                          (click)="addTopic(word, true)"
                        >
                          + Good
                        </button>
                        <button
                          type="button"
                          class="btn ghost small"
                          (click)="addTopic(word, false)"
                        >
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
                      @if (!r.sorted && s.unsorted) {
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

                @switch (r.reply.state) {
                  @case ('posted') {
                    <p class="faint">Answered</p>
                  }
                  @case ('sending') {
                    <p class="muted">
                      {{ r.platform }} did not confirm the reply. We check within about an hour
                      whether it arrived.
                    </p>
                  }
                  @default {
                    @if (r.reply.state === 'sent') {
                      <p class="muted">
                        Your reply is posted. {{ r.platform }} does not show it yet.
                      </p>
                    }
                    @if (r.reply.canPost) {
                      @if (writing(r)) {
                        <div class="reply">
                          @if (r.reply.outdated) {
                            <p class="bad">The guest changed the review after you wrote this.</p>
                          }
                          @if (r.reply.error) {
                            <p class="bad">{{ r.reply.error }}</p>
                          }
                          <div class="two">
                            <label>
                              <span class="eyebrow">{{
                                r.reply.edited || changed(r) ? 'Your reply' : 'Suggested reply'
                              }}</span>
                              <textarea
                                class="input"
                                rows="5"
                                [attr.maxlength]="maxReply"
                                [value]="text(r)"
                                (input)="
                                  bloc.add({
                                    type: 'replyTyped',
                                    id: r.id,
                                    text: $any($event.target).value,
                                  })
                                "
                              ></textarea>
                            </label>
                            @if (foreign(r) && r.reply.state === 'ready') {
                              <div>
                                <span class="eyebrow">In English</span>
                                <p class="words muted">
                                  @if (changed(r)) {
                                    Save your text to see it in English.
                                  } @else {
                                    {{ r.reply.english ?? 'Not translated yet.' }}
                                  }
                                </p>
                              </div>
                            }
                          </div>
                          <div class="acts start">
                            <button
                              type="button"
                              class="btn primary small"
                              [disabled]="!!bloc.state().busy || !text(r).trim()"
                              (click)="approve(r)"
                            >
                              {{ bloc.state().busy === r.id ? 'Saving…' : 'Approve and post' }}
                            </button>
                            @if (changed(r)) {
                              <button
                                type="button"
                                class="btn small"
                                [disabled]="!!bloc.state().busy || !text(r).trim()"
                                (click)="bloc.add({ type: 'replySaved', review: r })"
                              >
                                Save without posting
                              </button>
                              <button
                                type="button"
                                class="btn ghost small"
                                (click)="bloc.add({ type: 'replyReset', id: r.id })"
                              >
                                Cancel
                              </button>
                            } @else if (r.reply.state === 'ready') {
                              <button
                                type="button"
                                class="btn ghost small"
                                [disabled]="!!bloc.state().busy"
                                (click)="discard(r)"
                              >
                                Throw away
                              </button>
                            }
                          </div>
                        </div>
                      } @else {
                        <div class="acts start">
                          <button
                            type="button"
                            class="btn ghost small"
                            (click)="bloc.add({ type: 'replyTyped', id: r.id, text: '' })"
                          >
                            Write a reply
                          </button>
                        </div>
                      }
                    }
                  }
                }
              </article>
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
    .rows li,
    .review header {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: var(--sp-3);
    }
    .rows li {
      padding: var(--sp-2) 0;
      border-bottom: 1px solid var(--line);
    }
    .rows li:last-child {
      border-bottom: 0;
    }
    .acts,
    .about,
    .edit {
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
    .reply {
      display: flex;
      flex-direction: column;
      gap: var(--sp-3);
      padding-top: var(--sp-3);
      border-top: 1px solid var(--line);
    }
    .two {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr));
      gap: var(--sp-4);
    }
    /* All of a reply is in view: nobody approves what they had to scroll for. */
    textarea.input {
      width: 100%;
      height: auto;
      min-height: 9em;
      field-sizing: content;
      margin-top: 4px;
      padding-block: var(--sp-2);
      line-height: 1.5;
      resize: vertical;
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
  protected readonly topics = TOPICS;
  protected readonly labels = LABEL_NAMES;
  protected readonly safety = SAFETY;
  protected readonly maxReply = MAX_REPLY;
  protected readonly verdict = reviewsVerdict;
  protected readonly outOfTen = outOfTen;
  protected readonly topicName = topicName;
  protected readonly complaintsText = complaintsText;
  protected readonly praiseText = praiseText;
  protected readonly day = day;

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

  protected text(r: Review): string {
    return replyText(this.bloc.state(), r);
  }

  /** The box is open: there is a draft, or the owner is writing. */
  protected writing(r: Review): boolean {
    return r.reply.state === 'ready' || r.id in this.bloc.state().written;
  }

  /** What is in the box is not what is kept. */
  protected changed(r: Review): boolean {
    return (
      r.id in this.bloc.state().written &&
      (r.reply.state !== 'ready' || this.text(r) !== (r.reply.text ?? ''))
    );
  }

  protected foreign(r: Review): boolean {
    // Not known: it is translated too.
    return r.language !== 'en';
  }

  protected addTopic(word: HTMLInputElement, good: boolean): void {
    this.bloc.add({ type: 'topicAdded', topic: word.value, good });
    word.value = '';
  }

  protected approve(r: Review): void {
    if (
      confirm(
        `Post this reply on ${r.platform}? Everyone can read it, and it cannot be changed here afterwards.\n\n${this.text(r)}`,
      )
    )
      this.bloc.add({ type: 'replyApproved', review: r });
  }

  protected discard(r: Review): void {
    if (confirm('Throw this reply away? No new one is suggested for this review.'))
      this.bloc.add({ type: 'replyDiscarded', id: r.id });
  }
}
