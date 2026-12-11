// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import {
  ModelCheck,
  ModelProfile,
  ModelSettings,
  ModelSettingsChange,
  SettingsError,
} from '../ai/assist';
import { AssistRepository } from '../data/assist.repository';
import { Bloc } from '../core/bloc/bloc';
import { Me } from '../core/me';

/** Where the model runs. Each is one provider, with or without "questions leave this installation". */
export type Place = 'local' | 'cloud' | 'claude';
export type AiAction = 'save' | 'test' | 'models' | 'off' | 'check';

/** Addresses to fill in with one click. */
export const PRESETS: Record<Place, { label: string; url: string }[]> = {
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

export interface AiModelState {
  /** The saved settings (admins only); null until read. */
  current: ModelSettings | null;
  loading: boolean;
  loadError: string | null;
  place: Place;
  baseUrl: string;
  apiKey: string;
  removeKey: boolean;
  model: string;
  /** '' chooses from where the model runs. */
  profile: ModelProfile | '';
  dirty: boolean;
  models: string[];
  modelsNote: string | null;
  busy: AiAction | null;
  error: string | null;
  fields: Record<string, string>;
  result: { ok: boolean; message: string } | null;
  /** The last model check, until the form changes. */
  check: ModelCheck | null;
}

type Edit = Partial<Pick<AiModelState, 'baseUrl' | 'apiKey' | 'removeKey' | 'model' | 'profile'>>;

export type AiModelEvent =
  | { type: 'opened' }
  | { type: 'loaded'; settings: ModelSettings }
  | { type: 'loadFailed'; error: string }
  | { type: 'placePicked'; place: Place }
  | { type: 'edited'; edit: Edit }
  | { type: 'started'; action: AiAction }
  | { type: 'shown'; settings: ModelSettings; message: string }
  | { type: 'tested'; result: { ok: boolean; message: string } }
  | { type: 'listed'; models: string[] }
  | { type: 'checked'; check: ModelCheck }
  | { type: 'failed'; error: string | null; fields: Record<string, string> }
  | { type: 'ended' };

/** Saved settings put in the form. */
function show(state: AiModelState, s: ModelSettings): AiModelState {
  return {
    ...state,
    current: s,
    place: s.provider === 'anthropic' ? 'claude' : s.cloud ? 'cloud' : 'local',
    baseUrl: s.baseUrl ?? '',
    model: s.model,
    profile: s.profile ?? '',
    apiKey: '',
    removeKey: false,
    dirty: false,
  };
}

const untouched = { dirty: true, result: null, error: null, fields: {}, check: null };

@Injectable()
export class AiModelBloc extends Bloc<AiModelEvent, AiModelState> {
  private readonly assist = inject(AssistRepository);
  private readonly me = inject(Me);

  /** What non-admins see: the model in use. */
  readonly info = resource({ loader: () => this.assist.info() });

  /** Whether AI mode is on: from the settings for admins, from /v1/info for everyone else. */
  readonly status = computed(() => {
    const current = this.state().current;
    if (current) return { on: current.enabled };
    if (this.me.known() && !this.me.isAdmin() && this.info.hasValue())
      return { on: this.info.value().enabled !== false };
    return null;
  });

  constructor() {
    super({
      current: null,
      loading: true,
      loadError: null,
      place: 'local',
      baseUrl: '',
      apiKey: '',
      removeKey: false,
      model: '',
      profile: '',
      dirty: false,
      models: [],
      modelsNote: null,
      busy: null,
      error: null,
      fields: {},
      result: null,
      check: null,
    });
  }

  protected reduce(state: AiModelState, event: AiModelEvent): AiModelState {
    switch (event.type) {
      case 'opened':
        return state;
      case 'loaded':
        return { ...show(state, event.settings), loading: false };
      case 'loadFailed':
        return { ...state, loading: false, loadError: event.error };
      case 'placePicked':
        if (event.place === state.place) return state;
        // A new place starts from its first address; a cloud address is not a local one.
        return {
          ...state,
          ...untouched,
          place: event.place,
          baseUrl: PRESETS[event.place][0]?.url ?? '',
          model: '',
          models: [],
          modelsNote: null,
        };
      case 'edited':
        return { ...state, ...event.edit, ...untouched };
      case 'started':
        return {
          ...state,
          busy: event.action,
          error: null,
          fields: {},
          result: null,
          check: event.action === 'check' ? null : state.check,
        };
      case 'checked':
        return { ...state, check: event.check };
      case 'shown':
        return { ...show(state, event.settings), result: { ok: true, message: event.message } };
      case 'tested':
        return { ...state, result: event.result };
      case 'listed':
        return {
          ...state,
          models: event.models,
          modelsNote: event.models.length
            ? `${event.models.length} models that can call tools. Pick one in the Model field.`
            : 'The server did not list its models. Type the name.',
        };
      case 'failed':
        return { ...state, error: event.error, fields: event.fields };
      case 'ended':
        return { ...state, busy: null };
    }
  }

  protected override handle(event: AiModelEvent): void {
    if (event.type === 'opened') void this.load();
    else if (event.type === 'started') void this.run(event.action);
  }

  private async load(): Promise<void> {
    try {
      this.add({ type: 'loaded', settings: await this.assist.settings() });
    } catch (e) {
      const error = e instanceof Error ? e.message : 'The assistant is not reachable.';
      this.add({ type: 'loadFailed', error });
    }
  }

  private change(): ModelSettingsChange {
    const { place, baseUrl, model, removeKey, apiKey, profile } = this.state();
    const key = apiKey.trim();
    return {
      provider: place === 'claude' ? 'anthropic' : 'openai',
      baseUrl: place === 'claude' ? '' : baseUrl.trim(),
      model: model.trim(),
      cloud: place !== 'local',
      profile,
      ...(removeKey ? { apiKey: '' } : key ? { apiKey: key } : {}),
    };
  }

  private async run(action: AiAction): Promise<void> {
    try {
      if (action === 'save') {
        const settings = await this.assist.saveSettings(this.change());
        this.add({ type: 'shown', settings, message: 'Saved. The next answer uses this model.' });
      } else if (action === 'off') {
        const settings = await this.assist.disable();
        const message = 'AI mode is off. The saved API key is deleted.';
        this.add({ type: 'shown', settings, message });
      } else if (action === 'check') {
        this.add({ type: 'checked', check: await this.assist.checkModel(this.change()) });
      } else if (action === 'test') {
        this.add({ type: 'tested', result: await this.assist.testSettings(this.change()) });
      } else {
        this.add({ type: 'listed', models: await this.assist.listModels(this.change()) });
      }
    } catch (e) {
      if (e instanceof SettingsError && Object.keys(e.fields).length)
        this.add({ type: 'failed', error: null, fields: e.fields });
      else {
        const error = e instanceof Error ? e.message : 'The assistant did not answer.';
        this.add({ type: 'failed', error, fields: {} });
      }
    } finally {
      this.add({ type: 'ended' });
    }
  }
}
