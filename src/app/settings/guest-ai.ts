// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import type { GuestAiMode, GuestText } from '../data/models/guest-ai';
import { GuestAiBloc } from './guest-ai.bloc';

const TEXTS: Record<GuestText, { title: string; on: string; off: string }> = {
  reviews: {
    title: 'Reviews',
    on: 'The AI sorts reviews by subject and drafts replies.',
    off: 'New reviews arrive, but nobody sorts them and no reply is drafted.',
  },
  messages: {
    title: 'Messages',
    on: 'The AI drafts answers to what guests ask.',
    off: 'Messages arrive, and no answer is drafted.',
  },
};

const MODES: { id: GuestAiMode; label: string }[] = [
  { id: 'off', label: 'Off' },
  { id: 'local', label: 'Local' },
];

/** Whether AI works with what guests write. Each service keeps its own choice; its next piece of work follows it. */
@Component({
  selector: 'app-guest-ai-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe],
  providers: [GuestAiBloc],
  template: `
    <h2>AI for guests</h2>
    <p class="muted">
      Whether AI reads what guests write. It counts for all owners. With Local, the texts stay on
      this installation's own servers. An owner always decides what is sent.
    </p>
    @for (r of bloc.state().rows; track r.kind) {
      @let t = texts[r.kind];
      <section class="panel">
        <h3>{{ t.title }}</h3>
        @if (r.choice; as c) {
          <div class="seg" role="radiogroup" [attr.aria-label]="'AI for ' + r.kind">
            @for (m of modes; track m.id) {
              <button
                type="button"
                role="radio"
                [attr.aria-checked]="c.mode === m.id"
                [class.on]="c.mode === m.id"
                [disabled]="r.saving"
                (click)="c.mode !== m.id && bloc.add({ type: 'picked', kind: r.kind, mode: m.id })"
              >
                {{ m.label }}
              </button>
            }
          </div>
          <p>{{ c.mode === 'off' ? t.off : t.on }}</p>
          @if (c.mode !== 'off' && !c.ready) {
            <p class="bad">This installation has no model for it, so nothing is read or drafted.</p>
          }
          @if (c.updatedBy) {
            <p class="faint">
              Changed by {{ c.updatedBy }} on {{ c.updatedAt | date: 'd MMM y, HH:mm' }}
            </p>
          }
        } @else if (!r.error) {
          <div class="skeleton"></div>
        }
        @if (r.error; as e) {
          <div class="error-box" role="alert">{{ e }}</div>
        }
      </section>
    }
  `,
  styles: `
    section {
      margin-top: 16px;
      padding: 16px 20px;
    }
    .bad {
      color: var(--danger);
    }
    h3 {
      margin: 0 0 10px;
    }
    p {
      margin: 10px 0 0;
    }
    .skeleton {
      height: 60px;
    }
  `,
})
export class GuestAiSettings {
  protected readonly bloc = inject(GuestAiBloc);
  protected readonly texts = TEXTS;
  protected readonly modes = MODES;

  constructor() {
    this.bloc.add({ type: 'opened' });
  }
}
