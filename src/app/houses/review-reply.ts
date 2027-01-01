// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import type { Review } from '../data/models/reviews';
import { replyText, ReviewsBloc } from './reviews.bloc';
import { MAX_REPLY } from './reviews-model';

/** The reply to one review. It is posted only after its owner read it and pressed the button for that review. */
@Component({
  selector: 'app-review-reply',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let r = review();
    @switch (r.reply.state) {
      @case ('posted') {
        <p class="faint">Answered</p>
      }
      @case ('sending') {
        <p class="muted">
          {{ r.platform }} did not confirm the reply. We check within about an hour whether it
          arrived.
        </p>
      }
      @default {
        @if (r.reply.state === 'sent') {
          <p class="muted">Your reply is posted. {{ r.platform }} does not show it yet.</p>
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
  `,
  styles: `
    /* Its parts stand in the layout of the page around it. */
    :host {
      display: contents;
    }
    p {
      margin: 0;
    }
    .bad {
      color: var(--danger);
    }
    .acts {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--sp-3);
    }
    .words {
      white-space: pre-line;
      overflow-wrap: anywhere;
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
  `,
})
export class ReviewReply {
  protected readonly bloc = inject(ReviewsBloc);

  readonly review = input.required<Review>();

  protected readonly maxReply = MAX_REPLY;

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
