// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, input, OnInit } from '@angular/core';
import type { GuestAiMode, GuestText } from '../data/models/guest-ai';
import { GuestAiAction, GuestAiBloc, GuestAiForm } from './guest-ai.bloc';

const TEXTS: Record<GuestText, { title: string; on: string; off: string; sent: string }> = {
  reviews: {
    title: 'Guests’ reviews',
    on: 'The AI sorts reviews by subject and drafts replies.',
    off: 'New reviews arrive, but nobody sorts them and no reply is drafted.',
    sent: 'Reviews',
  },
  messages: {
    title: 'Guests’ messages',
    on: 'The AI drafts answers to what guests ask.',
    off: 'Messages arrive, and no answer is drafted.',
    sent: 'Messages, and what the owner wrote about the house,',
  },
};

const MODES: { id: GuestAiMode; label: string }[] = [
  { id: 'off', label: 'Off' },
  { id: 'on', label: 'On' },
];

/** The AI that works with guests' reviews, or with their messages. The next piece of work follows a change. */
@Component({
  selector: 'app-guest-ai-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe],
  providers: [GuestAiBloc],
  template: `
    @let s = bloc.state();
    <div class="intro">
      <h3>{{ texts().title }}</h3>
      <p class="muted">
        It reads only the texts of owners who agreed themselves. A person always decides what is
        sent.
      </p>
    </div>

    <section class="panel pad">
      @if (s.choice; as c) {
        <div class="seg" role="radiogroup" [attr.aria-label]="'AI for ' + kind()">
          @for (m of modes; track m.id) {
            <button
              type="button"
              role="radio"
              [attr.aria-checked]="c.mode === m.id"
              [class.on]="c.mode === m.id"
              [disabled]="!!s.busy || (m.id !== 'off' && !s.model)"
              (click)="c.mode !== m.id && pick(m.id)"
            >
              {{ m.label }}
            </button>
          }
        </div>
        <p>{{ c.mode === 'off' ? texts().off : texts().on }}</p>
        @if (destination(); as d) {
          <p class="where">{{ d }}</p>
        } @else if (s.model && !c.ready) {
          <p [class.bad]="c.mode !== 'off'">There is no model for it yet. Enter one below.</p>
        }
        @if (c.updatedBy) {
          <p class="faint">
            Changed by {{ c.updatedBy }} on {{ c.updatedAt | date: 'd MMM y, HH:mm' }}
          </p>
        }
      } @else if (!s.choiceError) {
        <div class="skeleton"></div>
      }
      @if (s.choiceError; as e) {
        <div class="error-box" role="alert">{{ e }}</div>
      }
    </section>

    @if (s.modelError; as e) {
      <div class="error-box" role="alert">{{ e }}</div>
    } @else if (s.model; as now) {
      <form class="panel pad form" (submit)="$event.preventDefault(); run('save')">
        <label class="field">
          <span class="label">Address</span>
          <input
            class="input mono"
            type="url"
            spellcheck="false"
            autocomplete="off"
            placeholder="https://…/v1"
            [value]="s.form.baseUrl"
            (input)="edit({ baseUrl: text($event) })"
          />
          @if (s.fields['baseUrl']; as e) {
            <span class="bad">{{ e }}</span>
          }
        </label>

        <div class="field">
          <label class="label" [for]="kind() + '-key'">API key</label>
          <div class="row">
            <input
              [id]="kind() + '-key'"
              class="input mono grow"
              type="password"
              autocomplete="new-password"
              spellcheck="false"
              [placeholder]="
                now.saved && now.apiKeySet
                  ? 'Saved (' + (now.apiKeyHint ?? 'hidden') + '). Leave empty to keep it.'
                  : 'Paste the key'
              "
              [value]="s.form.apiKey"
              [disabled]="s.form.removeKey"
              (input)="edit({ apiKey: text($event) })"
            />
            @if (now.saved && now.apiKeySet) {
              <label class="check">
                <input
                  type="checkbox"
                  [checked]="s.form.removeKey"
                  (change)="edit({ removeKey: checked($event) })"
                />
                Remove the saved key
              </label>
            }
          </div>
          <span class="faint">Kept with the keys of this installation, never shown again.</span>
          @if (s.fields['apiKey']; as e) {
            <span class="bad">{{ e }}</span>
          }
        </div>

        <div class="field">
          <label class="label" [for]="kind() + '-model'">Model</label>
          <div class="row">
            <input
              [id]="kind() + '-model'"
              class="input mono grow"
              [attr.list]="kind() + '-names'"
              spellcheck="false"
              autocomplete="off"
              placeholder="the name the server knows"
              [value]="s.form.model"
              (input)="edit({ model: text($event) })"
            />
            <datalist [id]="kind() + '-names'">
              @for (m of s.names; track m) {
                <option [value]="m"></option>
              }
            </datalist>
            <button type="button" class="btn small" [disabled]="!!s.busy" (click)="run('names')">
              List models
            </button>
          </div>
          @if (s.names; as n) {
            <span class="faint">{{
              n.length
                ? n.length + ' models. Pick one in the field.'
                : 'The server did not list its models. Type the name.'
            }}</span>
          }
          @if (s.fields['model']; as e) {
            <span class="bad">{{ e }}</span>
          }
        </div>

        @if (kind() === 'reviews') {
          <label class="field">
            <span class="label">Model for replies</span>
            <input
              class="input mono"
              list="reviews-names"
              spellcheck="false"
              autocomplete="off"
              placeholder="the same model"
              [value]="s.form.replyModel"
              (input)="edit({ replyModel: text($event) })"
            />
            <span class="faint"
              >A second model of the same server, if replies need a better one.</span
            >
            @if (s.fields['replyModel']; as e) {
              <span class="bad">{{ e }}</span>
            }
          </label>
        }

        <details [open]="advancedWrong()">
          <summary>More settings</summary>
          <label class="field">
            <span class="label">Questions at the same time</span>
            <input
              class="input short"
              inputmode="numeric"
              placeholder="32"
              [value]="s.form.parallel"
              (input)="edit({ parallel: text($event) })"
            />
            @if (s.fields['parallel']; as e) {
              <span class="bad">{{ e }}</span>
            }
          </label>
          <label class="field">
            <span class="label">Extra tokens for thinking</span>
            <input
              class="input short"
              inputmode="numeric"
              placeholder="8000"
              [value]="s.form.thinkingTokens"
              (input)="edit({ thinkingTokens: text($event) })"
            />
            <span class="faint"
              >For a model that thinks before it answers. Enter 0 for one that does not.</span
            >
            @if (s.fields['thinkingTokens']; as e) {
              <span class="bad">{{ e }}</span>
            }
          </label>
          <label class="field">
            <span class="label">Name of the answer limit</span>
            <select class="input short" (change)="edit({ limitName: text($event) })">
              @for (l of limits; track l) {
                <option [value]="l" [selected]="l === s.form.limitName">{{ l }}</option>
              }
            </select>
            <span class="faint">Older servers know only max_tokens.</span>
            @if (s.fields['limitName']; as e) {
              <span class="bad">{{ e }}</span>
            }
          </label>
          <label class="field">
            <span class="label">Extra fields for each question</span>
            <input
              class="input mono"
              spellcheck="false"
              autocomplete="off"
              placeholder='{"temperature": 0}'
              [value]="s.form.options"
              (input)="edit({ options: text($event) })"
            />
            @if (s.fields['options']; as e) {
              <span class="bad">{{ e }}</span>
            }
          </label>
        </details>

        @if (s.error; as e) {
          <div class="error-box" role="alert">{{ e }}</div>
        }
        @if (s.result; as r) {
          <div [class.bad]="!r.ok" role="status">{{ r.message }}</div>
        }

        <div class="row">
          <button
            type="button"
            class="btn"
            title="Asks a made-up question. No guest’s text is sent."
            [disabled]="!!s.busy"
            (click)="run('try')"
          >
            {{ s.busy === 'try' ? 'Trying…' : 'Try it' }}
          </button>
          <button type="submit" class="btn primary" [disabled]="!!s.busy || !s.dirty">
            {{ s.busy === 'save' ? 'Saving…' : 'Save' }}
          </button>
          @if (now.saved) {
            <button type="button" class="btn danger" [disabled]="!!s.busy" (click)="remove()">
              {{ s.busy === 'remove' ? 'Deleting…' : 'Delete the saved model' }}
            </button>
          }
        </div>
        <span class="faint"
          >When the texts would go to another server, saving switches this AI off until you switch
          it on.</span
        >
      </form>
    } @else {
      <div class="skeleton" style="height: 220px"></div>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .pad {
      padding: 16px 20px;
      max-width: 640px;
      box-sizing: border-box;
    }
    .intro p {
      margin: 4px 0 0;
    }
    section p {
      margin: 10px 0 0;
    }
    .skeleton {
      height: 60px;
    }
    .form,
    details[open] {
      display: flex;
      flex-direction: column;
      gap: 18px;
    }
    .field {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin-top: 0;
      font-size: var(--fs-sm);
    }
    details .field {
      margin-top: 14px;
    }
    summary {
      cursor: pointer;
      font-size: var(--fs-sm);
      color: var(--fg-2);
    }
    .label {
      font-weight: var(--fw-medium);
    }
    .row {
      display: flex;
      gap: 8px;
      align-items: center;
      flex-wrap: wrap;
    }
    .grow {
      flex: 1 1 240px;
    }
    .short {
      max-width: 220px;
    }
    .check {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      color: var(--fg-2);
      font-size: var(--fs-sm);
    }
    .bad,
    .btn.danger {
      color: var(--danger);
    }
  `,
})
export class GuestAiSettings implements OnInit {
  readonly kind = input.required<GuestText>();
  protected readonly bloc = inject(GuestAiBloc);
  protected readonly modes = MODES;
  protected readonly limits = ['max_completion_tokens', 'max_tokens'];
  protected readonly texts = computed(() => TEXTS[this.kind()]);

  /** Where the texts go, or would go when the AI is switched on; null: unknown, or nowhere. */
  protected readonly destination = computed(() => {
    const { choice, model } = this.bloc.state();
    if (!choice || !model?.hosts.length) return null;
    const verb = choice.mode === 'off' ? 'would go' : 'go';
    const hosts = model.hosts.join(' and ');
    return model.ownServers
      ? `${this.texts().sent} ${verb} to this installation’s own servers (${hosts}).`
      : `${this.texts().sent} ${verb} to ${hosts}.`;
  });

  /** A refused field must not stay hidden. */
  protected readonly advancedWrong = computed(() =>
    ['parallel', 'thinkingTokens', 'limitName', 'options'].some((f) => this.bloc.state().fields[f]),
  );

  ngOnInit(): void {
    this.bloc.add({ type: 'opened', kind: this.kind() });
  }

  protected pick(mode: GuestAiMode): void {
    const { model } = this.bloc.state();
    // Nobody switches it on without having seen where the texts go.
    if (mode === 'on' && !model) return;
    if (
      mode === 'on' &&
      model?.hosts.length &&
      !model.ownServers &&
      !confirm(
        `${this.texts().sent} will be sent to ${model.hosts.join(' and ')}. Each owner is asked, and only the texts of those who agree are sent. The list of suppliers has to name this company first. Switch it on?`,
      )
    )
      return;
    this.bloc.add({ type: 'picked', mode });
  }

  protected remove(): void {
    if (
      confirm(
        'Delete the saved address, model and API key? The AI for these texts is switched off. To use the same server again, you enter them again.',
      )
    )
      this.run('remove');
  }

  protected run(action: GuestAiAction): void {
    this.bloc.add({ type: 'started', action });
  }

  protected edit(edit: Partial<GuestAiForm>): void {
    this.bloc.add({ type: 'edited', edit });
  }

  protected text(e: Event): string {
    return (e.target as HTMLInputElement | HTMLSelectElement).value;
  }

  protected checked(e: Event): boolean {
    return (e.target as HTMLInputElement).checked;
  }
}
