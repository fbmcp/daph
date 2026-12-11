// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { portalName } from '../core/brand';
import { PORTAL_CONFIG } from '../core/config';
import { Me } from '../core/me';
import type { ModelProfile } from '../ai/assist';
import { AiModelBloc, Place, PRESETS } from './ai-model.bloc';

const PROFILES: { id: ModelProfile | ''; label: string; hint: string }[] = [
  {
    id: '',
    label: 'Automatic',
    hint: 'Large for a cloud model, medium for a local one. "Check the model" suggests the right size.',
  },
  {
    id: 'small',
    label: 'Small',
    hint: 'For small local models (up to about 8B): short rules, a few summary tools, one tool at a time, the last 2 answers.',
  },
  {
    id: 'medium',
    label: 'Medium',
    hint: 'For capable local models: the full rules and every tool, the last 6 answers.',
  },
  {
    id: 'large',
    label: 'Large',
    hint: 'For large cloud models: everything at once, the last 20 answers, report sections drafted three at a time.',
  },
];

const PLACES: { id: Place; label: string; hint: string }[] = [
  {
    id: 'local',
    label: 'Local server',
    hint: 'A model server in this installation: llama.cpp, Ollama, vLLM or LM Studio. Questions stay here.',
  },
  {
    id: 'cloud',
    label: 'Cloud API',
    hint: 'Any service with the OpenAI chat API, for example OpenCode Go, OpenCode or OpenAI. Questions, and the numbers the model reads, are sent to it.',
  },
  {
    id: 'claude',
    label: 'Claude API',
    hint: "Anthropic's Claude API. Questions, and the numbers the model reads, are sent to Anthropic.",
  },
];

/**
 * The model that answers in AI mode, and whether AI mode is on. fbmcp-assist keeps both; admins change them here and
 * the next answer uses a change. The API key is write-only: daph never gets it back, only its last characters.
 * AI mode is off until a model is saved; switching it off wipes the saved address, model and key.
 */
@Component({
  selector: 'app-ai-model-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [AiModelBloc],
  template: `
    <div class="intro">
      <h2>AI model</h2>
      <p class="muted">
        The model that answers in AI mode. fbmcp-assist keeps this setting for everyone; the next
        answer uses a change.
      </p>
    </div>

    @if (status(); as s) {
      <section class="panel pad status" [class.off]="!s.on" aria-live="polite">
        <div class="state">
          <span class="dot" aria-hidden="true"></span>
          <strong>AI mode is {{ s.on ? 'on' : 'off' }}</strong>
        </div>
        <p class="muted">
          @if (s.on) {
            Everyone can ask questions and keep the answers as tiles.
          } @else if (isAdmin()) {
            Nobody can ask questions. Choose a model below and save it to switch AI mode on.
          } @else {
            Nobody can ask questions. An admin can switch AI mode on here.
          }
        </p>
        @if (s.on && isAdmin()) {
          <button type="button" class="btn danger" [disabled]="busy()" (click)="switchOff()">
            {{ busy() === 'off' ? 'Switching off…' : 'Switch AI mode off' }}
          </button>
        }
      </section>
    }

    @if (!me.known() || (isAdmin() && loading())) {
      <div class="skeleton" style="height: 220px"></div>
    } @else if (!isAdmin()) {
      <section class="panel pad">
        @if (info.value(); as i) {
          @if (i.enabled !== false) {
            <dl>
              <dt class="muted">Model</dt>
              <dd class="mono">{{ i.model }}</dd>
              <dt class="muted">Runs</dt>
              <dd>{{ i.cloud ? 'Outside this installation' : 'In this installation' }}</dd>
            </dl>
          }
        }
        <p class="muted">Only admins can change the AI model.</p>
      </section>
    } @else if (loadError(); as e) {
      <div class="error-box">{{ e }}</div>
    } @else {
      <form class="panel pad form" (submit)="$event.preventDefault(); save()">
        <div class="field">
          <span class="label">Where the model runs</span>
          <div class="seg" role="radiogroup" aria-label="Where the model runs">
            @for (p of places; track p.id) {
              <button
                type="button"
                role="radio"
                [attr.aria-checked]="place() === p.id"
                [class.on]="place() === p.id"
                (click)="choose(p.id)"
              >
                {{ p.label }}
              </button>
            }
          </div>
          <span class="faint">{{ placeHint() }}</span>
        </div>

        @if (place() !== 'claude') {
          <label class="field">
            <span class="label">Address</span>
            <input
              class="input mono"
              type="url"
              spellcheck="false"
              autocomplete="off"
              [placeholder]="place() === 'local' ? 'http://localhost:8081/v1' : 'https://…/v1'"
              [value]="baseUrl()"
              (input)="edit({ baseUrl: text($event) })"
            />
            <span class="presets">
              @for (p of presets(); track p.url) {
                <button type="button" class="btn ghost small" (click)="edit({ baseUrl: p.url })">
                  {{ p.label }}
                </button>
              }
            </span>
            @if (fieldError('baseUrl'); as e) {
              <span class="bad">{{ e }}</span>
            }
          </label>
        }

        <div class="field">
          <label class="label" for="ai-key">API key</label>
          <div class="row">
            <input
              id="ai-key"
              class="input mono grow"
              type="password"
              autocomplete="new-password"
              spellcheck="false"
              [placeholder]="keyPlaceholder()"
              [value]="apiKey()"
              [disabled]="removeKey()"
              (input)="edit({ apiKey: text($event) })"
            />
            @if (current()?.apiKeySet) {
              <label class="check">
                <input
                  type="checkbox"
                  [checked]="removeKey()"
                  (change)="edit({ removeKey: checked($event) })"
                />
                Remove the saved key
              </label>
            }
          </div>
          <span class="faint">
            Stored only in fbmcp-assist, never shown again.
            @if (place() === 'local') {
              Local servers usually need none.
            }
          </span>
          @if (fieldError('apiKey'); as e) {
            <span class="bad">{{ e }}</span>
          }
        </div>

        <div class="field">
          <label class="label" for="ai-model">Model</label>
          <div class="row">
            <input
              id="ai-model"
              class="input mono grow"
              list="ai-models"
              spellcheck="false"
              autocomplete="off"
              [placeholder]="place() === 'claude' ? 'claude-opus-5-5' : 'the name the server knows'"
              [value]="model()"
              (input)="edit({ model: text($event) })"
            />
            <datalist id="ai-models">
              @for (m of models(); track m) {
                <option [value]="m"></option>
              }
            </datalist>
            @if (place() !== 'claude') {
              <button type="button" class="btn small" [disabled]="busy()" (click)="loadModels()">
                List models
              </button>
            }
          </div>
          @if (modelsNote(); as n) {
            <span class="faint">{{ n }}</span>
          }
          @if (fieldError('model'); as e) {
            <span class="bad">{{ e }}</span>
          }
        </div>

        <div class="field">
          <span class="label">Model size</span>
          <div class="seg" role="radiogroup" aria-label="Model size">
            @for (p of profiles; track p.id) {
              <button
                type="button"
                role="radio"
                [attr.aria-checked]="profile() === p.id"
                [class.on]="profile() === p.id"
                (click)="edit({ profile: p.id })"
              >
                {{ p.label }}
              </button>
            }
          </div>
          <span class="faint">{{ profileHint() }}</span>
          @if (fieldError('profile'); as e) {
            <span class="bad">{{ e }}</span>
          }
        </div>

        @if (check(); as c) {
          <div class="check-box" role="status">
            <ul>
              @for (s of c.steps; track s.id) {
                <li>
                  <span class="mark" [class.okm]="s.ok" aria-hidden="true">{{
                    s.ok ? '✓' : '✕'
                  }}</span>
                  <strong>{{ s.label }}</strong> <span class="muted">{{ s.detail }}</span>
                </li>
              }
            </ul>
            <p>{{ c.summary }}</p>
            @if (c.suggestedProfile && c.suggestedProfile !== profile()) {
              <button
                type="button"
                class="btn small"
                (click)="edit({ profile: c.suggestedProfile })"
              >
                Use {{ c.suggestedProfile }}
              </button>
            }
          </div>
        }

        @if (fieldError('provider'); as e) {
          <div class="error-box">{{ e }}</div>
        }
        @if (error(); as e) {
          <div class="error-box">{{ e }}</div>
        }
        @if (result(); as r) {
          <div [class.ok]="r.ok" [class.bad]="!r.ok" role="status">{{ r.message }}</div>
        }

        <div class="actions">
          <button type="button" class="btn" [disabled]="busy()" (click)="test()">
            {{ busy() === 'test' ? 'Trying…' : 'Try it' }}
          </button>
          <button
            type="button"
            class="btn"
            [disabled]="busy()"
            title="Asks the model to read a made-up number with a tool and checks the answer"
            (click)="runCheck()"
          >
            {{ busy() === 'check' ? 'Checking…' : 'Check the model' }}
          </button>
          <button
            type="submit"
            class="btn primary"
            [disabled]="busy() || (!dirty() && current()?.enabled !== false)"
          >
            {{
              busy() === 'save'
                ? 'Saving…'
                : current()?.enabled === false
                  ? 'Save and switch AI mode on'
                  : 'Save'
            }}
          </button>
          @if (current(); as c) {
            @if (c.enabled) {
              <span class="faint">
                {{ c.saved ? 'Changed in ' + portal + '.' : 'From fbmcp-assist’s configuration.' }}
              </span>
            }
          }
        </div>
      </form>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .intro p {
      margin: 4px 0 0;
    }
    .pad {
      padding: 16px 20px;
    }
    .form {
      display: flex;
      flex-direction: column;
      gap: 18px;
      max-width: 640px;
    }
    .field {
      display: flex;
      flex-direction: column;
      gap: 6px;
      font-size: var(--fs-sm);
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
    .presets {
      display: flex;
      gap: 4px;
      flex-wrap: wrap;
      margin-left: -10px;
    }
    .check {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      color: var(--fg-2);
    }
    .actions {
      display: flex;
      gap: 8px;
      align-items: center;
      flex-wrap: wrap;
    }
    .bad {
      color: var(--danger);
    }
    .check-box {
      padding: 12px 14px;
      border: 1px solid var(--line);
      border-radius: 10px;
      font-size: var(--fs-sm);
    }
    .check-box ul {
      list-style: none;
      margin: 0 0 8px;
      padding: 0;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .check-box p {
      margin: 0 0 8px;
    }
    .mark {
      display: inline-block;
      width: 1.2em;
      color: var(--danger);
    }
    .mark.okm {
      color: var(--ok, var(--fg-2));
    }
    .ok {
      color: var(--fg-2);
    }
    dl {
      display: grid;
      grid-template-columns: max-content 1fr;
      gap: 6px 16px;
      margin: 0 0 12px;
    }
    dd {
      margin: 0;
    }
    .status {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 8px;
      max-width: 640px;
    }
    .status p {
      margin: 0;
    }
    .state {
      display: flex;
      align-items: center;
      gap: 8px;
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--ok, #2e9d5b);
    }
    .status.off .dot {
      background: var(--fg-3, #999);
    }
    .btn.danger {
      color: var(--danger);
    }
  `,
})
export class AiModelSettings {
  protected readonly portal = portalName(inject(PORTAL_CONFIG).brand);
  private readonly bloc = inject(AiModelBloc);
  protected readonly me = inject(Me);
  protected readonly isAdmin = this.me.isAdmin;

  protected readonly places = PLACES;
  protected readonly info = this.bloc.info;
  protected readonly status = this.bloc.status;
  protected readonly current = computed(() => this.bloc.state().current);
  protected readonly loading = computed(() => this.bloc.state().loading);
  protected readonly loadError = computed(() => this.bloc.state().loadError);
  protected readonly place = computed(() => this.bloc.state().place);
  protected readonly baseUrl = computed(() => this.bloc.state().baseUrl);
  protected readonly apiKey = computed(() => this.bloc.state().apiKey);
  protected readonly removeKey = computed(() => this.bloc.state().removeKey);
  protected readonly model = computed(() => this.bloc.state().model);
  protected readonly dirty = computed(() => this.bloc.state().dirty);
  protected readonly models = computed(() => this.bloc.state().models);
  protected readonly modelsNote = computed(() => this.bloc.state().modelsNote);
  protected readonly busy = computed(() => this.bloc.state().busy);
  protected readonly error = computed(() => this.bloc.state().error);
  protected readonly fields = computed(() => this.bloc.state().fields);
  protected readonly result = computed(() => this.bloc.state().result);
  protected readonly profile = computed(() => this.bloc.state().profile);
  protected readonly check = computed(() => this.bloc.state().check);
  protected readonly profiles = PROFILES;
  protected readonly profileHint = computed(
    () => PROFILES.find((p) => p.id === this.profile())!.hint,
  );

  protected readonly placeHint = computed(() => PLACES.find((p) => p.id === this.place())!.hint);
  protected readonly presets = computed(() => PRESETS[this.place()]);
  protected readonly keyPlaceholder = computed(() => {
    const c = this.current();
    if (c?.apiKeySet) return `Saved (${c.apiKeyHint ?? 'hidden'}). Leave empty to keep it.`;
    return this.place() === 'local' ? 'None' : 'Paste the key';
  });

  constructor() {
    this.bloc.add({ type: 'opened' });
  }

  protected choose(place: Place): void {
    this.bloc.add({ type: 'placePicked', place });
  }

  protected edit(edit: {
    baseUrl?: string;
    apiKey?: string;
    removeKey?: boolean;
    model?: string;
    profile?: ModelProfile | '';
  }) {
    this.bloc.add({ type: 'edited', edit });
  }

  protected fieldError(name: string): string | null {
    return this.fields()[name] || null;
  }

  protected save(): void {
    this.bloc.add({ type: 'started', action: 'save' });
  }

  protected runCheck(): void {
    this.bloc.add({ type: 'started', action: 'check' });
  }

  /** Switches AI mode off for everyone, after asking. fbmcp-assist wipes the saved key. */
  protected switchOff(): void {
    if (
      confirm(
        'Switch AI mode off for everyone? Running answers stop, the connection to the model closes, and the saved address, model and API key are deleted. To switch it on again, you enter them again.',
      )
    )
      this.bloc.add({ type: 'started', action: 'off' });
  }

  protected test(): void {
    this.bloc.add({ type: 'started', action: 'test' });
  }

  protected loadModels(): void {
    this.bloc.add({ type: 'started', action: 'models' });
  }

  protected text(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }

  protected checked(e: Event): boolean {
    return (e.target as HTMLInputElement).checked;
  }
}
