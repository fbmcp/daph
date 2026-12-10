// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  resource,
  signal,
} from '@angular/core';
import { AssistService, ModelSettings, ModelSettingsChange, SettingsError } from '../ai/assist';
import { Api } from '../api/generated/api';
import { AuthApi } from '../auth-api/auth-api';
import { getMe } from '../auth-api/generated/functions';
import { portalName } from '../core/brand';
import { PORTAL_CONFIG } from '../core/config';

/** Where the model runs. Each is one provider, with or without "questions leave this installation". */
type Place = 'local' | 'cloud' | 'claude';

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

/** Addresses to fill in with one click. */
const PRESETS: Record<Place, { label: string; url: string }[]> = {
  local: [
    { label: 'llama-server', url: 'http://localhost:8081/v1' },
    { label: 'Ollama', url: 'http://localhost:11434/v1' },
    { label: 'LM Studio', url: 'http://localhost:1234/v1' },
  ],
  cloud: [
    { label: 'OpenCode Go', url: 'https://opencode.ai/inference/go/openai/v1' },
    { label: 'OpenCode', url: 'https://opencode.ai/inference/openai/v1' },
    { label: 'OpenAI', url: 'https://api.openai.com/v1' },
  ],
  claude: [],
};

/**
 * The model that answers in AI mode, and whether AI mode is on. fbmcp-assist keeps both; admins change them here and
 * the next answer uses a change. The API key is write-only: daph never gets it back, only its last characters.
 * AI mode is off until a model is saved; switching it off wipes the saved address, model and key.
 */
@Component({
  selector: 'app-ai-model-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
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

    @if (!me.hasValue() || (isAdmin() && loading())) {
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
              (input)="baseUrl.set(text($event)); touched()"
            />
            <span class="presets">
              @for (p of presets(); track p.url) {
                <button
                  type="button"
                  class="btn ghost small"
                  (click)="baseUrl.set(p.url); touched()"
                >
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
              (input)="apiKey.set(text($event)); touched()"
            />
            @if (current()?.apiKeySet) {
              <label class="check">
                <input
                  type="checkbox"
                  [checked]="removeKey()"
                  (change)="removeKey.set(checked($event)); touched()"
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
              (input)="model.set(text($event)); touched()"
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
      font-size: 13px;
    }
    .label {
      font-weight: 500;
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
  private readonly assist = inject(AssistService);
  private readonly api = inject(Api);
  private readonly auth = inject(AuthApi);

  protected readonly places = PLACES;

  protected readonly me = resource({ loader: () => this.auth.invoke(getMe) });
  protected readonly isAdmin = computed(
    () => this.me.hasValue() && this.me.value().roles.includes('admin'),
  );
  /** What non-admins see: the model in use. */
  protected readonly info = resource({ loader: () => this.assist.info() });

  /** Whether AI mode is on: from the settings for admins, from /v1/info for everyone else. */
  protected readonly status = computed(() => {
    const c = this.current();
    if (c) return { on: c.enabled };
    if (this.me.hasValue() && !this.isAdmin() && this.info.hasValue())
      return { on: this.info.value().enabled !== false };
    return null;
  });

  protected readonly current = signal<ModelSettings | null>(null);
  protected readonly loading = signal(true);
  protected readonly loadError = signal<string | null>(null);

  protected readonly place = signal<Place>('local');
  protected readonly baseUrl = signal('');
  protected readonly apiKey = signal('');
  protected readonly removeKey = signal(false);
  protected readonly model = signal('');
  protected readonly dirty = signal(false);

  protected readonly models = signal<string[]>([]);
  protected readonly modelsNote = signal<string | null>(null);
  protected readonly busy = signal<'save' | 'test' | 'models' | 'off' | null>(null);
  protected readonly error = signal<string | null>(null);
  protected readonly fields = signal<Record<string, string>>({});
  protected readonly result = signal<{ ok: boolean; message: string } | null>(null);

  protected readonly placeHint = computed(() => PLACES.find((p) => p.id === this.place())!.hint);
  protected readonly presets = computed(() => PRESETS[this.place()]);
  protected readonly keyPlaceholder = computed(() => {
    const c = this.current();
    if (c?.apiKeySet) return `Saved (${c.apiKeyHint ?? 'hidden'}). Leave empty to keep it.`;
    return this.place() === 'local' ? 'None' : 'Paste the key';
  });

  constructor() {
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      this.show(await this.assist.settings());
    } catch (e) {
      this.loadError.set(e instanceof Error ? e.message : 'The assistant is not reachable.');
    } finally {
      this.loading.set(false);
    }
  }

  /** Puts saved settings in the form. */
  private show(s: ModelSettings): void {
    this.current.set(s);
    this.place.set(s.provider === 'anthropic' ? 'claude' : s.cloud ? 'cloud' : 'local');
    this.baseUrl.set(s.baseUrl ?? '');
    this.model.set(s.model);
    this.apiKey.set('');
    this.removeKey.set(false);
    this.dirty.set(false);
  }

  protected choose(p: Place): void {
    if (p === this.place()) return;
    this.place.set(p);
    // A new place starts from its first address; a cloud address is not a local one.
    this.baseUrl.set(PRESETS[p][0]?.url ?? '');
    this.model.set('');
    this.models.set([]);
    this.modelsNote.set(null);
    this.touched();
  }

  protected touched(): void {
    this.dirty.set(true);
    this.result.set(null);
    this.error.set(null);
    this.fields.set({});
  }

  protected fieldError(name: string): string | null {
    return this.fields()[name] || null;
  }

  private change(): ModelSettingsChange {
    const key = this.apiKey().trim();
    return {
      provider: this.place() === 'claude' ? 'anthropic' : 'openai',
      baseUrl: this.place() === 'claude' ? '' : this.baseUrl().trim(),
      model: this.model().trim(),
      cloud: this.place() !== 'local',
      ...(this.removeKey() ? { apiKey: '' } : key ? { apiKey: key } : {}),
    };
  }

  protected async save(): Promise<void> {
    await this.run('save', async () => {
      this.show(await this.assist.saveSettings(this.change()));
      this.result.set({ ok: true, message: 'Saved. The next answer uses this model.' });
    });
  }

  /** Switches AI mode off for everyone, after asking. fbmcp-assist wipes the saved key. */
  protected async switchOff(): Promise<void> {
    if (
      !confirm(
        'Switch AI mode off for everyone? Running answers stop, the connection to the model closes, and the saved address, model and API key are deleted. To switch it on again, you enter them again.',
      )
    ) {
      return;
    }
    await this.run('off', async () => {
      this.show(await this.assist.disable());
      this.result.set({ ok: true, message: 'AI mode is off. The saved API key is deleted.' });
    });
  }

  protected async test(): Promise<void> {
    await this.run('test', async () =>
      this.result.set(await this.assist.testSettings(this.change())),
    );
  }

  protected async loadModels(): Promise<void> {
    await this.run('models', async () => {
      const list = await this.assist.listModels(this.change());
      this.models.set(list);
      this.modelsNote.set(
        list.length
          ? `${list.length} models that can call tools. Pick one in the Model field.`
          : 'The server did not list its models. Type the name.',
      );
    });
  }

  private async run(
    kind: 'save' | 'test' | 'models' | 'off',
    work: () => Promise<void>,
  ): Promise<void> {
    this.busy.set(kind);
    this.error.set(null);
    this.fields.set({});
    this.result.set(null);
    try {
      await work();
    } catch (e) {
      if (e instanceof SettingsError && Object.keys(e.fields).length) {
        this.fields.set(e.fields);
      } else {
        this.error.set(e instanceof Error ? e.message : 'The assistant did not answer.');
      }
    } finally {
      this.busy.set(null);
    }
  }

  protected text(e: Event): string {
    return (e.target as HTMLInputElement).value;
  }

  protected checked(e: Event): boolean {
    return (e.target as HTMLInputElement).checked;
  }
}
