// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject, input } from '@angular/core';
import type { Draft } from '../data/models/messages';
import { MessagesBloc } from './messages.bloc';
import { WARNINGS } from './messages-model';

/** The answer the AI suggests. It goes nowhere by itself: the owner copies it to the box and sends it. */
@Component({
  selector: 'app-suggested-answer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @let s = draft();
    @if (s.status === 'writing') {
      <p class="faint small">An answer is being suggested. You do not have to wait for it.</p>
    } @else if (s.status === 'limit') {
      <p class="muted small">
        Your AI limit for this month is used up, so no answer is suggested and nothing is marked as
        urgent. Please read new messages yourself until next month.
      </p>
    } @else {
      <section class="draft" aria-label="Suggested answer">
        @if (s.text; as text) {
          <p class="muted small">Suggested by the AI. Check it before you send it.</p>
          <p class="suggested">{{ text }}</p>
          @if (s.english) {
            <p class="small"><span class="eyebrow">In English</span> {{ s.english }}</p>
          }
        } @else {
          <p><strong>You need to answer this one.</strong></p>
        }
        @if (s.questions.length) {
          <ul class="small">
            @for (q of s.questions; track $index) {
              <li>
                {{ q.asks }}:
                @if (q.fact) {
                  <span class="muted">you wrote “{{ q.fact }}”</span>
                } @else {
                  <strong>only you can answer this</strong>
                }
              </li>
            }
          </ul>
        }
        @for (w of s.warnings; track w) {
          <p class="small bad">{{ warnings[w] }}</p>
        }
        @if (s.text; as text) {
          @if (bloc.state().written[id()] === text) {
            <p class="faint small">It is in the box below. You can change it there.</p>
          } @else {
            <button
              type="button"
              class="btn small"
              (click)="bloc.add({ type: 'draftUsed', id: id(), text })"
            >
              {{
                (bloc.state().written[id()] ?? '').trim()
                  ? 'Replace your answer with this one'
                  : 'Use this answer'
              }}
            </button>
          }
        }
      </section>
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
    .small {
      font-size: var(--fs-sm);
    }
    .bad {
      color: var(--danger);
    }
    .draft {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--sp-2);
      padding: var(--sp-3) var(--sp-4);
      border: 1px dashed var(--line-strong);
      border-radius: var(--r-lg);
      overflow-wrap: anywhere;
    }
    .suggested {
      white-space: pre-line;
    }
    .draft ul {
      margin: 0;
      padding-left: 1.2em;
    }
  `,
})
export class SuggestedAnswer {
  protected readonly bloc = inject(MessagesBloc);

  /** The conversation it answers. */
  readonly id = input.required<string>();
  readonly draft = input.required<Draft>();

  protected readonly warnings = WARNINGS;
}
