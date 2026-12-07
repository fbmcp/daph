// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable, Injector, signal } from '@angular/core';
import { OidcSecurityService } from 'angular-auth-oidc-client';
import { filter, firstValueFrom } from 'rxjs';
import { DashboardTile } from '../api/generated/models';
import { PORTAL_CONFIG } from '../core/config';
import { SseParser } from '../core/sse';
import { loadMockAssist } from '../mock/mock-loader';

/** Where answers come from: fbmcp-assist's GET /v1/info. */
export interface AssistInfo {
  /**
   * False while AI mode is off: no model is set up, or an admin switched it off. Then the other fields are empty.
   * Missing from older fbmcp-assist versions, which are always on.
   */
  enabled?: boolean;
  provider: string;
  model: string;
  /** True when questions, and the data the model reads, leave this installation. */
  cloud: boolean;
  maxToolRounds: number;
  /** Where questions go, for example "opencode.ai". Missing from older fbmcp-assist versions. */
  host?: string;
}

/** The model settings an admin changes (fbmcp-assist's GET/PUT /v1/settings). The key itself never comes back. */
export interface ModelSettings {
  /** False while AI mode is off. Switching off wipes the address, model and key. */
  enabled: boolean;
  provider: 'openai' | 'anthropic';
  baseUrl: string | null;
  model: string;
  cloud: boolean;
  apiKeySet: boolean;
  /** The key's last characters, for example "…dB6". */
  apiKeyHint: string | null;
  /** False while the service still uses its own configuration. */
  saved: boolean;
}

/** A change of the model settings. `apiKey`: omitted keeps the saved key, '' removes it. */
export interface ModelSettingsChange {
  provider: 'openai' | 'anthropic';
  baseUrl: string;
  model: string;
  cloud: boolean;
  apiKey?: string;
}

/** A refused change: a message per field (baseUrl, model, apiKey, provider). */
export class SettingsError extends Error {
  constructor(
    message: string,
    readonly fields: Record<string, string> = {},
  ) {
    super(message);
  }
}

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

/** The dashboard the user has open, so the model knows what is on it. */
export interface DashboardContext {
  title: string;
  /** `scope`: what the tile reads, for example "timeline · api-errors · last_7d". */
  tiles: { title: string; kind: string; scope?: string }[];
}

/** One event of an answer (fbmcp-assist docs/api.md). */
export type AssistEvent =
  | { type: 'step'; text: string }
  | { type: 'text'; delta: string }
  | { type: 'tile'; tile: DashboardTile }
  | { type: 'error'; message: string }
  | { type: 'done' };

/**
 * daph's client of fbmcp-assist. Without `assistUrl` there is no AI mode. With it, AI mode is on only while
 * fbmcp-assist says so: a model is set up and no admin switched it off. In mock mode a scripted assistant answers
 * from the demo data, so the mode can be tried without a model.
 */
@Injectable({ providedIn: 'root' })
export class AssistService {
  private readonly config = inject(PORTAL_CONFIG);
  private readonly injector = inject(Injector);

  /** Whether daph has an assistant service at all: then admins can set up a model and switch AI mode on. */
  readonly configured = (DAPH_ALLOW_MOCK && this.config.mock) || this.config.assistUrl !== '';

  private readonly on = signal(false);
  private checking: Promise<boolean> | null = null;

  /** Whether AI mode is on: Ask, the chat and "Ask about this tile" show only then. Off until `check()` says so. */
  readonly available = this.on.asReadonly();

  /** Asks fbmcp-assist, once per page load, whether AI mode is on, and updates `available`. */
  check(): Promise<boolean> {
    return (this.checking ??= this.load());
  }

  private async load(): Promise<boolean> {
    if (!this.configured) return false;
    try {
      const on = (await this.info()).enabled !== false;
      this.on.set(on);
      return on;
    } catch {
      // Not reachable: no AI mode now, ask again next time.
      this.on.set(false);
      this.checking = null;
      return false;
    }
  }

  async info(): Promise<AssistInfo> {
    if (DAPH_ALLOW_MOCK && this.config.mock) {
      if (!mockSettings.enabled)
        return { enabled: false, provider: '', model: '', cloud: false, maxToolRounds: 6 };
      return {
        enabled: true,
        provider: 'demo',
        model: 'scripted demo assistant',
        cloud: false,
        maxToolRounds: 6,
        host: 'this browser',
      };
    }
    const res = await fetch(`${this.config.assistUrl}/v1/info`, {
      headers: { Authorization: `Bearer ${await this.token()}` },
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`The assistant is not reachable (HTTP ${res.status}).`);
    return (await res.json()) as AssistInfo;
  }

  /** Asks a question; the answer streams back as events. Aborting the signal stops it. */
  async *chat(
    messages: ChatMessage[],
    dashboard: DashboardContext | null,
    conversationId: string,
    signal: AbortSignal,
  ): AsyncGenerator<AssistEvent> {
    if (DAPH_ALLOW_MOCK && this.config.mock) {
      const m = await loadMockAssist();
      yield* m.answer(this.injector, messages, signal);
      return;
    }
    const res = await fetch(`${this.config.assistUrl}/v1/chat`, {
      method: 'POST',
      headers: {
        Accept: 'text/event-stream',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${await this.token()}`,
      },
      body: JSON.stringify({ messages, dashboard, conversationId }),
      signal,
      cache: 'no-store',
    });
    if (!res.ok || !res.body) {
      yield { type: 'error', message: await problem(res) };
      return;
    }
    const parser = new SseParser();
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        for (const msg of parser.push(value)) {
          const e = toEvent(msg.event, msg.data);
          if (e) yield e;
          if (e?.type === 'done' || e?.type === 'error') return;
        }
      }
    } finally {
      reader.releaseLock();
    }
    yield { type: 'error', message: 'The answer stopped before it was complete.' };
  }

  /** The model settings. Admins only; fbmcp-assist checks the role. */
  async settings(): Promise<ModelSettings> {
    if (DAPH_ALLOW_MOCK && this.config.mock) return { ...mockSettings };
    const res = await this.send('GET', '/v1/settings');
    if (!res.ok) throw await settingsError(res);
    return (await res.json()) as ModelSettings;
  }

  /** Saves a change; the next answer uses it. While AI mode is off, this switches it on. */
  async saveSettings(change: ModelSettingsChange): Promise<ModelSettings> {
    const saved = await this.putSettings(change);
    this.on.set(saved.enabled);
    this.checking = Promise.resolve(saved.enabled);
    return saved;
  }

  /**
   * Switches AI mode off for everyone. fbmcp-assist stops running answers, closes its connections to the model
   * and wipes the saved address, model and API key. It stays off until an admin saves a model again.
   */
  async disable(): Promise<ModelSettings> {
    let off: ModelSettings;
    if (DAPH_ALLOW_MOCK && this.config.mock) {
      mockSettings = { ...mockOff };
      off = { ...mockSettings };
    } else {
      const res = await this.send('DELETE', '/v1/settings');
      if (!res.ok) throw await settingsError(res);
      off = (await res.json()) as ModelSettings;
    }
    this.on.set(false);
    this.checking = Promise.resolve(false);
    return off;
  }

  private async putSettings(change: ModelSettingsChange): Promise<ModelSettings> {
    if (DAPH_ALLOW_MOCK && this.config.mock) {
      mockSettings = {
        ...change,
        enabled: true,
        baseUrl: change.provider === 'anthropic' ? change.baseUrl || null : change.baseUrl,
        apiKeySet: change.apiKey === undefined ? mockSettings.apiKeySet : change.apiKey !== '',
        apiKeyHint:
          change.apiKey === undefined
            ? mockSettings.apiKeyHint
            : change.apiKey.length >= 8
              ? '…' + change.apiKey.slice(-4)
              : null,
        saved: true,
      };
      return { ...mockSettings };
    }
    const res = await this.send('PUT', '/v1/settings', change);
    if (!res.ok) throw await settingsError(res);
    return (await res.json()) as ModelSettings;
  }

  /** Asks the model of a change (not saved) for a one-word answer. */
  async testSettings(change: ModelSettingsChange): Promise<{ ok: boolean; message: string }> {
    if (DAPH_ALLOW_MOCK && this.config.mock)
      return { ok: true, message: 'The demo assistant answers without a model.' };
    const res = await this.send('POST', '/v1/settings/test', change);
    if (!res.ok) throw await settingsError(res);
    return (await res.json()) as { ok: boolean; message: string };
  }

  /** The models the server of a change offers that can call tools. Empty when it does not say. */
  async listModels(change: ModelSettingsChange): Promise<string[]> {
    if (DAPH_ALLOW_MOCK && this.config.mock) return ['demo-small', 'demo-large'];
    const res = await this.send('POST', '/v1/settings/models', change);
    if (!res.ok) throw await settingsError(res);
    return ((await res.json()) as { models: string[] }).models;
  }

  private async send(method: string, path: string, body?: unknown): Promise<Response> {
    return fetch(`${this.config.assistUrl}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${await this.token()}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
    });
  }

  /** The user's access token, once signed in. */
  private async token(): Promise<string> {
    const oidc = this.injector.get(OidcSecurityService);
    await firstValueFrom(oidc.isAuthenticated$.pipe(filter((a) => a.isAuthenticated)));
    return firstValueFrom(oidc.getAccessToken());
  }
}

/** One SSE message as an event; unknown events are skipped, so the server can add new ones. */
export function toEvent(event: string, data: string): AssistEvent | null {
  let d: Record<string, unknown>;
  try {
    d = JSON.parse(data) as Record<string, unknown>;
  } catch {
    return null;
  }
  switch (event) {
    case 'step':
      return { type: 'step', text: String(d['text'] ?? '') };
    case 'text':
      return { type: 'text', delta: String(d['delta'] ?? '') };
    case 'tile':
      return { type: 'tile', tile: d as unknown as DashboardTile };
    case 'error':
      return { type: 'error', message: String(d['message'] ?? 'The answer failed.') };
    case 'done':
      return { type: 'done' };
    default:
      return null;
  }
}

/** Mock mode after "Switch AI mode off": nothing left. */
const mockOff: ModelSettings = {
  enabled: false,
  provider: 'openai',
  baseUrl: null,
  model: '',
  cloud: false,
  apiKeySet: false,
  apiKeyHint: null,
  saved: true,
};

/**
 * The demo assistant's settings (mock mode), kept while the page is open. The demo starts on: it is scripted in the
 * browser, with no model and no key.
 */
let mockSettings: ModelSettings = {
  enabled: true,
  provider: 'openai',
  baseUrl: 'http://localhost:8081/v1',
  model: 'local',
  cloud: false,
  apiKeySet: false,
  apiKeyHint: null,
  saved: false,
};

/** A refused settings change, with the message of each field. */
async function settingsError(res: Response): Promise<SettingsError> {
  if (res.status === 403) return new SettingsError('Only admins can change the AI model.');
  if (res.status === 400) {
    try {
      const p = (await res.json()) as { errors?: Record<string, string[]> };
      const fields = Object.fromEntries(
        Object.entries(p.errors ?? {}).map(([k, v]) => [
          k.charAt(0).toLowerCase() + k.slice(1),
          v[0] ?? '',
        ]),
      );
      return new SettingsError('Some settings need a change.', fields);
    } catch {
      // Not JSON: fall through.
    }
  }
  return new SettingsError(await problem(res));
}

/** A short reason for a refused request: the validation problem's first error, or the status. */
async function problem(res: Response): Promise<string> {
  if (res.status === 401 || res.status === 403) return 'The assistant did not accept your sign-in.';
  try {
    const p = (await res.json()) as { title?: string; errors?: Record<string, string[]> };
    const first = Object.values(p.errors ?? {})[0]?.[0];
    if (first) return first;
    if (p.title) return p.title;
  } catch {
    // Not JSON: fall through.
  }
  return `The assistant answered with HTTP ${res.status}.`;
}
