// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  OnInit,
  output,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import type { GuestText } from '../data/models/guest-ai';
import { AiAgreementBloc } from './ai-agreement.bloc';

const TEXTS: Record<GuestText, { title: string; does: string; sent: string; not: string }> = {
  reviews: {
    title: 'AI for your guests’ reviews',
    does: 'An AI can sort your guests’ reviews by subject, tell you about dangers, and suggest replies.',
    sent: 'the reviews of the last 30 days',
    not: 'New reviews are not sorted, nothing is marked as a danger, and no reply is suggested.',
  },
  messages: {
    title: 'AI for your guests’ messages',
    does: 'An AI can suggest answers to your guests’ messages and mark what is urgent.',
    sent: 'your guests’ messages, your answers, and what you wrote under Good to know',
    not: 'No answer is suggested, and nothing is marked as urgent.',
  },
};

/**
 * Asks an owner whether the AI may read what their guests write, and says where it goes. On the pages of the texts it
 * shows only while there is something to decide; in the settings it also shows what was decided, to end it.
 */
@Component({
  selector: 'app-ai-agreement',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [AiAgreementBloc],
  imports: [RouterLink],
  template: `
    @let s = bloc.state();
    @if (s.now; as a) {
      @if (settings() || (a.offered && !a.decidedAt) || (a.offered && moved())) {
        <section class="panel" [attr.aria-label]="texts().title">
          <h3>{{ texts().title }}</h3>
          @if (!a.offered) {
            <p>It is switched off for this portal. Nothing is sent to an AI.</p>
          } @else {
            @if (moved()) {
              <p>
                <strong>Please decide again.</strong> You agreed before, but the texts would now go
                to another company, or what you agree to has changed.
              </p>
            }
            <p>{{ texts().does }} You read and approve everything before a guest sees it.</p>
            <p>
              For this, {{ texts().sent }} {{ a.agreed ? 'go' : 'would go' }} to
              <strong>{{ a.hosts.join(' and ') }}</strong>. Before that we take out the guest’s
              name, email addresses, phone numbers, links and codes. Other details that a guest
              writes, such as the name of a friend, can stay in the text.
              @if (kind() === 'messages') {
                What you wrote only for guests with a booking, such as a door code, is never sent.
              }
            </p>
            <p class="muted">
              It counts for all your houses. For a house that you own with others, the last choice
              of any owner counts.
              @if (!settings()) {
                You can change it at any time under
                <a routerLink="/settings/privacy">Privacy and data</a>.
              }
            </p>
            @if (a.agreed) {
              <p role="status"><strong>You agreed to this.</strong></p>
              @if (!a.everywhere) {
                <p>
                  It does not count for every house that you own with others: another owner ended
                  it, or has not been asked since you share the house.
                </p>
              }
            } @else if (a.decidedAt && !moved()) {
              <p role="status"><strong>You did not agree.</strong> {{ texts().not }}</p>
            }
          }
          @if (s.error; as e) {
            <p class="error-box" role="alert">{{ e }}</p>
          }
          <div class="actions">
            @if (a.offered && (!a.agreed || !a.everywhere)) {
              <button type="button" class="btn" [disabled]="s.busy" (click)="decide(true)">
                {{ a.agreed ? 'Agree for all my houses' : 'I agree' }}
              </button>
            }
            @if (a.agreed) {
              <button type="button" class="btn" [disabled]="s.busy" (click)="decide(false)">
                Stop it
              </button>
            } @else if (a.offered && (!a.decidedAt || moved())) {
              <button type="button" class="btn" [disabled]="s.busy" (click)="decide(false)">
                No, thank you
              </button>
            }
          </div>
        </section>
      }
    } @else if (settings() && s.away) {
      <section class="panel">
        <h3>{{ texts().title }}</h3>
        <p class="error-box" role="alert">What you chose could not be read.</p>
        <button
          type="button"
          class="btn small"
          (click)="bloc.add({ type: 'opened', kind: kind() })"
        >
          Try again
        </button>
      </section>
    }
  `,
  styles: `
    :host {
      display: contents;
    }
    .panel {
      padding: 16px;
    }
    h3 {
      margin: 0 0 4px;
    }
    p {
      margin: 0 0 12px;
      max-width: 70ch;
      overflow-wrap: anywhere;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
  `,
})
export class AiAgreement implements OnInit {
  protected readonly bloc = inject(AiAgreementBloc);

  readonly kind = input.required<GuestText>();
  /** In the settings it always shows. */
  readonly settings = input(false);
  /** The user decided, and it was saved. */
  readonly saved = output<void>();

  protected readonly texts = computed(() => TEXTS[this.kind()]);
  /** They agreed once, and not to what there is now. */
  protected readonly moved = computed(() => this.bloc.state().now?.outdated ?? false);
  private first: string | null | undefined;

  constructor() {
    effect(() => {
      const { now } = this.bloc.state();
      if (!now) return;
      if (this.first !== undefined && this.first !== now.decidedAt) {
        untracked(() => this.saved.emit());
      }
      this.first = now.decidedAt;
    });
  }

  ngOnInit(): void {
    this.bloc.add({ type: 'opened', kind: this.kind() });
  }

  protected decide(agreed: boolean): void {
    this.bloc.add({ type: 'decided', agreed });
  }
}
