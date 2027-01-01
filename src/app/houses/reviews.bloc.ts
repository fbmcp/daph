// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, linkedSignal, resource } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { houseProblem, HousesRepository } from '../data/houses.repository';
import type { Page } from '../data/pages';
import type { Review, ReviewFilter } from '../data/models/reviews';
import { reviewTask, SAFETY } from './reviews-model';

/** How many reviews are read at first, and how many more each time. */
export const REVIEW_ROWS = 50;

/** The subjects of one review while its owner corrects them. */
export interface TopicsEdit {
  id: string;
  topics: { topic: string; good: boolean }[];
}

export interface ReviewsState {
  filter: ReviewFilter;
  rows: number;
  /** What is being saved: the buttons wait. */
  busy: string | null;
  message: { ok: boolean; text: string } | null;
  /** The replies as they are being written, by review. One that was not touched is not here. */
  written: Readonly<Record<string, string>>;
  editing: TopicsEdit | null;
}

export type ReviewsEvent =
  | { type: 'opened'; filter: ReviewFilter }
  | { type: 'morePressed' }
  | { type: 'refreshPressed' }
  | { type: 'replyTyped'; id: string; text: string }
  /** The changes are dropped; the draft stays. */
  | { type: 'replyReset'; id: string }
  | { type: 'replySaved'; review: Review }
  | { type: 'replyDiscarded'; id: string }
  /** The owner read the text and approved it. */
  | { type: 'replyApproved'; review: Review }
  | { type: 'taskPressed'; houseId: string; topic: string; review?: Review }
  | { type: 'dealtWithPressed'; id: string }
  | { type: 'topicsOpened'; review: Review }
  | { type: 'topicAdded'; topic: string; good: boolean }
  | { type: 'topicRemoved'; index: number }
  | { type: 'topicsClosed' }
  | { type: 'topicsSaved' }
  | { type: 'started'; what: string }
  | { type: 'finished'; ok: boolean; text: string; reply?: string; topics?: boolean };

const today = (): string => new Date().toISOString().slice(0, 10);

const same = (a: ReviewFilter, b: ReviewFilter): boolean => JSON.stringify(a) === JSON.stringify(b);

/** What the owner sees in the reply's box: their own text, or the draft. */
export const replyText = (state: ReviewsState, r: Review): string =>
  state.written[r.id] ?? r.reply.text ?? '';

/** The guests' reviews of one house or of all, what they say, and the replies. */
@Injectable()
export class ReviewsBloc extends Bloc<ReviewsEvent, ReviewsState> {
  private readonly repo = inject(HousesRepository);
  /** Apart from the state, so two presses in a row are told apart at once. */
  private working = false;

  private readonly asked = computed(() => this.state().filter);
  private readonly houseId = computed(() => this.asked().houseId);
  private readonly rows = computed(() => this.state().rows);

  readonly summary = resource({
    params: () => ({ houseId: this.houseId() }),
    loader: ({ params }) => this.repo.reviewSummary(params.houseId),
  });
  readonly read = resource({
    params: () => ({ filter: this.asked(), count: this.rows() }),
    loader: ({ params }) => this.repo.reviews(params.filter, params.count),
  });
  /** While more are read, the ones before stay. */
  readonly page = linkedSignal<
    { filter: ReviewFilter; page: Page<Review> | null },
    Page<Review> | null
  >({
    source: () => ({
      filter: this.asked(),
      page: this.read.hasValue() ? (this.read.value() ?? null) : null,
    }),
    computation: (now, before) =>
      now.page ?? (before && before.source.filter === now.filter ? before.value : null),
  }).asReadonly();

  constructor() {
    super({
      filter: {},
      rows: REVIEW_ROWS,
      busy: null,
      message: null,
      written: {},
      editing: null,
    });
  }

  protected reduce(state: ReviewsState, event: ReviewsEvent): ReviewsState {
    switch (event.type) {
      case 'opened':
        return same(event.filter, state.filter)
          ? state
          : { ...state, filter: event.filter, rows: REVIEW_ROWS, message: null, editing: null };
      case 'morePressed':
        return { ...state, rows: state.rows + REVIEW_ROWS };
      case 'replyTyped':
        return { ...state, written: { ...state.written, [event.id]: event.text } };
      case 'replyReset':
        return { ...state, written: without(state.written, event.id) };
      case 'topicsOpened':
        return {
          ...state,
          message: null,
          editing: {
            id: event.review.id,
            topics: event.review.topics.map(({ topic, good }) => ({ topic, good })),
          },
        };
      case 'topicAdded': {
        const topic = event.topic.trim().toLowerCase();
        if (!state.editing || !topic) return state;
        // A guest either likes it or not: the last word counts.
        const others = state.editing.topics.filter((t) => t.topic !== topic);
        return {
          ...state,
          editing: { ...state.editing, topics: [...others, { topic, good: event.good }] },
        };
      }
      case 'topicRemoved':
        return state.editing
          ? {
              ...state,
              editing: {
                ...state.editing,
                topics: state.editing.topics.filter((_, i) => i !== event.index),
              },
            }
          : state;
      case 'topicsClosed':
        return { ...state, editing: null };
      case 'started':
        return { ...state, busy: event.what, message: null };
      case 'finished':
        return {
          ...state,
          busy: null,
          message: { ok: event.ok, text: event.text },
          written: event.ok && event.reply ? without(state.written, event.reply) : state.written,
          editing: event.ok && event.topics ? null : state.editing,
        };
      default:
        return state;
    }
  }

  protected override handle(event: ReviewsEvent, state: ReviewsState): void {
    switch (event.type) {
      case 'refreshPressed':
        this.reload();
        break;
      case 'finished':
        // After a refusal too: it often means that something changed since the page was read.
        this.reload();
        break;
      case 'replySaved': {
        const { id } = event.review;
        const text = replyText(state, event.review);
        void this.run(id, async () => {
          await this.repo.saveReply(id, text);
          return { text: 'Your text is saved. It is not posted.', reply: id };
        });
        break;
      }
      case 'replyDiscarded':
        void this.run(event.id, async () => {
          await this.repo.discardReply(event.id);
          return { text: 'The reply is thrown away.', reply: event.id };
        });
        break;
      case 'replyApproved': {
        const { id, platform } = event.review;
        const text = replyText(state, event.review);
        void this.run(id, async () => {
          const { reply } = await this.repo.postReply(id, text);
          return {
            text:
              reply.state === 'sending'
                ? `${platform} did not confirm the reply. We check whether it arrived before it can be posted again.`
                : `Your reply is posted. ${platform} may take a while to show it.`,
            reply: id,
          };
        });
        break;
      }
      case 'taskPressed': {
        const task = reviewTask(event.topic, today());
        void this.run('task:' + event.houseId + event.topic, async () => {
          await this.repo.saveMaintenance(event.houseId, null, task);
          if (event.topic === SAFETY && event.review) await this.repo.dealtWith(event.review.id);
          return { text: `“${task.title}” is in your tasks.` };
        });
        break;
      }
      case 'dealtWithPressed':
        void this.run(event.id, async () => {
          await this.repo.dealtWith(event.id);
          return { text: 'It is marked as dealt with.' };
        });
        break;
      case 'topicsSaved': {
        const edit = state.editing;
        if (edit)
          void this.run(edit.id, async () => {
            await this.repo.setReviewTopics(edit.id, edit.topics);
            return { text: 'The subjects are saved. They stay as you set them.', topics: true };
          });
        break;
      }
    }
  }

  private reload(): void {
    this.summary.reload();
    this.read.reload();
  }

  private async run(
    what: string,
    call: () => Promise<{ text: string; reply?: string; topics?: boolean }>,
  ): Promise<void> {
    if (this.working) return;
    this.working = true;
    this.add({ type: 'started', what });
    try {
      const done = await call();
      this.working = false;
      this.add({ type: 'finished', ok: true, ...done });
    } catch (e) {
      this.working = false;
      this.add({ type: 'finished', ok: false, text: houseProblem(e, 'It could not be saved') });
    }
  }
}

function without(
  all: Readonly<Record<string, string>>,
  id: string,
): Readonly<Record<string, string>> {
  const { [id]: _, ...rest } = all;
  return rest;
}
