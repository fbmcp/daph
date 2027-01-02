// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable, signal } from '@angular/core';
import { filter, firstValueFrom } from 'rxjs';
import type { DashboardTile } from '../data/dashboard-types';
import type {
  ActionProposal,
  ActionResult,
  AssistantPreset,
  RealEstateDomain,
  VerticalAssistantInfo,
} from '../data/models/assistant';
import { PORTAL_CONFIG } from '../core/config';
import { Session } from '../core/session';
import { SseParser } from '../core/sse';

/** Where answers come from: fbmcp-assist's GET /v1/info. */
export interface AssistInfo {
  /**
   * False while AI mode is off: no model is set up, or an admin switched it off. Then the other fields are empty.
   * Missing from older fbmcp-assist versions, which are always on.
   */
  enabled?: boolean;
  model: string;
  /** True when questions, and the data the model reads, leave this installation. */
  cloud: boolean;
  maxToolRounds: number;
  /** Where questions go, for example "opencode.ai". */
  host: string;
  /** The model profile in use: small, medium or large. Missing from older versions (medium). */
  profile?: ModelProfile;
  /** Each user's daily token limit; 0 for none. */
  dailyTokens?: number;
  /** Per-vertical dedicated MCP assistants and their analytics/CRUD capabilities. */
  assistants?: VerticalAssistantInfo[];
}

/** How much the model is given at once: small local models get short rules, few tools and one call at a time. */
export type ModelProfile = 'small' | 'medium' | 'large';

/** A dashboard vertical as fbmcp-assist ships it: its prompt module (read-only) and starter questions. */
export interface Vertical {
  preset: string;
  title: string;
  module: string;
  starters: string[];
}

/** One step of a model check (Administration > AI models). */
export interface ModelCheckStep {
  id: string;
  label: string;
  ok: boolean;
  detail: string;
  seconds: number;
}

/** A model check: what the model managed, and the profile it suggests ('' when it cannot read data with tools). */
export interface ModelCheck {
  steps: ModelCheckStep[];
  suggestedProfile: ModelProfile | '';
  summary: string;
}

/** One user's use of one model on one UTC day. */
export interface AiUsageRow {
  day: string;
  userId: string;
  userName: string;
  model: string;
  questions: number;
  inputTokens: number;
  outputTokens: number;
}

/**
 * Where the user is, sent with a question: the workspace's vertical and name, its workflows and what the page shows.
 * The vertical picks the prompt module and the installation's notes.
 */
export interface ScopeContext {
  preset?: string;
  /** The part of a vertical: the assistant reads the property market, never the user's own houses. */
  domain?: RealEstateDomain;
  workspace?: string;
  workflows?: string[];
  range?: string;
  from?: string;
  to?: string;
  /** The page's filters in words, for example "school = A; grade 5–10". */
  filters?: string;
  entity?: string;
}

/** What /v1/chat is asked for: an answer (chat), a report outline, one report section, or a rewritten paragraph. */
export type ChatMode = 'chat' | 'outline' | 'section' | 'rewrite';

/** The report section to write (mode "section"). */
export interface SectionRequest {
  reportTitle?: string;
  heading: string;
  ask?: string;
  /** The other headings of the report, so the section does not repeat them. */
  others?: string[];
}

/** A proposed report outline. */
export interface ReportOutline {
  title: string;
  sections: { heading: string; ask: string }[];
}

/** What a question carries besides the conversation. */
export interface ChatExtras {
  scope?: ScopeContext | null;
  /** End of the newest ingested data (ISO-8601 UTC, from DataClock), so relative timeframes anchor to the data clock. */
  dataClock?: string;
  mode?: ChatMode;
  section?: SectionRequest;
}

/** The model settings an admin changes (fbmcp-assist's GET/PUT /v1/settings). The key itself never comes back. */
export interface ModelSettings {
  /** False while AI mode is off. Switching off wipes the address, model and key. */
  enabled: boolean;
  baseUrl: string | null;
  model: string;
  cloud: boolean;
  apiKeySet: boolean;
  /** The key's last characters, for example "…dB6". */
  apiKeyHint: string | null;
  /** False while the service still uses its own configuration. */
  saved: boolean;
  /** The profile an admin chose; '' chooses from where the model runs. Missing from older versions. */
  profile?: ModelProfile | '';
  /** The profile in use. */
  resolvedProfile?: ModelProfile;
  /** Fields that go along with each question, as JSON; '' sends none. */
  options?: string;
}

/** A change of the model settings. `apiKey`: omitted keeps the saved key, '' removes it. */
export interface ModelSettingsChange {
  baseUrl: string;
  model: string;
  cloud: boolean;
  apiKey?: string;
  /** Omitted keeps the saved profile; '' chooses automatically. */
  profile?: ModelProfile | '';
  /** Omitted keeps the saved fields; '' sends none. */
  options?: string;
}

/** A refused change: a message per field (baseUrl, model, apiKey, profile, options). */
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

/** One event of an answer. */
export type AssistEvent =
  | { type: 'step'; text: string }
  | { type: 'text'; delta: string }
  | { type: 'tile'; tile: DashboardTile }
  | { type: 'proposal'; proposal: ActionProposal }
  | { type: 'outline'; outline: ReportOutline }
  | { type: 'section'; text: string; tiles: string[]; sources: string[] }
  | { type: 'error'; message: string }
  | { type: 'done'; inputTokens?: number; outputTokens?: number; notice?: string };

/**
 * daph's client of fbmcp-assist. Without `assistUrl` there is no AI mode. With it, AI mode is on only while
 * fbmcp-assist says so: a model is set up and no admin switched it off.
 */
@Injectable({ providedIn: 'root' })
export class AssistService {
  private readonly config = inject(PORTAL_CONFIG);
  private readonly session = inject(Session);

  /** Whether daph has an assistant service at all: then admins can set up a model and switch AI mode on. */
  readonly configured = this.config.assistUrl !== '';

  private readonly on = signal(false);

  private checking: Promise<boolean> | null = null;

  /** Whether AI mode is on. The boards and the reports, its only places, ask with `check()`; off until then. */
  readonly available = this.on.asReadonly();

  /** Asks fbmcp-assist, once per page load, whether AI mode is on, and updates `available`. */
  check(): Promise<boolean> {
    return (this.checking ??= this.load());
  }

  private async load(): Promise<boolean> {
    if (!this.configured) return false;
    try {
      const info = await this.info();
      const on = info.enabled !== false;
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
    const res = await this.send('GET', '/v1/info');
    if (!res.ok) throw new Error(`The assistant is not reachable (HTTP ${res.status}).`);
    return (await res.json()) as AssistInfo;
  }

  /** Asks a question; the answer streams back as events. Aborting the signal stops it. */
  async *chat(
    messages: ChatMessage[],
    dashboard: DashboardContext | null,
    conversationId: string,
    signal: AbortSignal,
    extras: ChatExtras = {},
  ): AsyncGenerator<AssistEvent> {
    const body = {
      messages,
      dashboard,
      conversationId,
      ...(extras.scope ? { scope: extras.scope } : {}),
      ...(extras.dataClock ? { dataClock: extras.dataClock } : {}),
      ...(extras.mode && extras.mode !== 'chat' ? { mode: extras.mode } : {}),
      ...(extras.section ? { section: extras.section } : {}),
    };
    const res = await this.session.fetch(`${this.config.assistUrl}/v1/chat`, {
      method: 'POST',
      headers: {
        Accept: 'text/event-stream',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
      signal,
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
    const res = await this.send('DELETE', '/v1/settings');
    if (!res.ok) throw await settingsError(res);
    const off = (await res.json()) as ModelSettings;
    this.on.set(false);
    this.checking = Promise.resolve(false);
    return off;
  }

  private async putSettings(change: ModelSettingsChange): Promise<ModelSettings> {
    const res = await this.send('PUT', '/v1/settings', change);
    if (!res.ok) throw await settingsError(res);
    return (await res.json()) as ModelSettings;
  }

  /** Asks the model of a change (not saved) for a one-word answer. */
  async testSettings(change: ModelSettingsChange): Promise<{ ok: boolean; message: string }> {
    const res = await this.send('POST', '/v1/settings/test', change);
    if (!res.ok) throw await settingsError(res);
    return (await res.json()) as { ok: boolean; message: string };
  }

  /** Tries the model of a change on a stand-in tool and suggests a profile. Nothing is saved. */
  async checkModel(change: ModelSettingsChange): Promise<ModelCheck> {
    const res = await this.send('POST', '/v1/settings/check', change);
    if (!res.ok) throw await settingsError(res);
    return (await res.json()) as ModelCheck;
  }

  /** Confirms and executes a pending CRUD action proposed by a vertical assistant. */
  async confirmAction(actionId: string): Promise<ActionResult> {
    const res = await this.send('POST', `/v1/actions/${encodeURIComponent(actionId)}/confirm`);
    if (!res.ok) {
      return { ok: false, summary: '', error: await problem(res) };
    }
    return (await res.json()) as ActionResult;
  }

  /** Cancels a pending CRUD action proposed by a vertical assistant. */
  async cancelAction(actionId: string): Promise<ActionResult> {
    const res = await this.send('POST', `/v1/actions/${encodeURIComponent(actionId)}/cancel`);
    if (!res.ok) {
      return { ok: false, summary: '', error: await problem(res) };
    }
    return (await res.json()) as ActionResult;
  }

  /** The shipped prompt module and starter questions of each vertical. */
  async verticals(): Promise<Vertical[]> {
    const res = await this.send('GET', '/v1/verticals');
    if (!res.ok) throw new Error(await problem(res));
    return (await res.json()) as Vertical[];
  }

  /** Questions and tokens per user, model and day (admins). */
  async usage(days = 30): Promise<AiUsageRow[]> {
    const res = await this.send('GET', `/v1/usage?days=${days}`);
    if (!res.ok) throw new Error(await problem(res));
    return (await res.json()) as AiUsageRow[];
  }

  /** The models the server of a change offers that can call tools. Empty when it does not say. */
  async listModels(change: ModelSettingsChange): Promise<string[]> {
    const res = await this.send('POST', '/v1/settings/models', change);
    if (!res.ok) throw await settingsError(res);
    return ((await res.json()) as { models: string[] }).models;
  }

  private async send(method: string, path: string, body?: unknown): Promise<Response> {
    return this.session.fetch(`${this.config.assistUrl}${path}`, {
      method,
      ...(body === undefined
        ? {}
        : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
    });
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
    case 'proposal': {
      const actionId = String(d['actionId'] ?? '');
      if (!actionId) return null;
      const rawChanges =
        d['changes'] && typeof d['changes'] === 'object' && !Array.isArray(d['changes'])
          ? (d['changes'] as Record<string, unknown>)
          : {};
      const changes = Object.fromEntries(
        Object.entries(rawChanges).map(([k, v]) => [k, String(v ?? '')]),
      );
      return {
        type: 'proposal',
        proposal: {
          actionId,
          vertical: String(d['vertical'] ?? ''),
          tool: String(d['tool'] ?? ''),
          summary: String(d['summary'] ?? ''),
          ...(d['target'] ? { target: String(d['target']) } : {}),
          changes,
          destructive: Boolean(d['destructive']),
          status: 'pending',
        },
      };
    }
    case 'outline': {
      const sections = Array.isArray(d['sections'])
        ? (d['sections'] as Record<string, unknown>[])
        : [];
      return {
        type: 'outline',
        outline: {
          title: String(d['title'] ?? ''),
          sections: sections.map((x) => ({
            heading: String(x['heading'] ?? ''),
            ask: String(x['ask'] ?? ''),
          })),
        },
      };
    }
    case 'section':
      return {
        type: 'section',
        text: String(d['text'] ?? ''),
        tiles: Array.isArray(d['tiles']) ? (d['tiles'] as unknown[]).map(String) : [],
        sources: Array.isArray(d['sources']) ? (d['sources'] as unknown[]).map(String) : [],
      };
    case 'error':
      return { type: 'error', message: String(d['message'] ?? 'The answer failed.') };
    case 'done': {
      const usage = (d['usage'] ?? {}) as Record<string, unknown>;
      return {
        type: 'done',
        inputTokens: Number(usage['inputTokens'] ?? 0),
        outputTokens: Number(usage['outputTokens'] ?? 0),
        ...(d['notice'] ? { notice: String(d['notice']) } : {}),
      };
    }
    default:
      return null;
  }
}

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
  if (res.status === 429) {
    try {
      const p = (await res.json()) as { detail?: string };
      if (p.detail) return p.detail;
    } catch {
      // Not JSON: fall through.
    }
    return 'Too many questions at once. Wait a minute and ask again.';
  }
  try {
    const p = (await res.json()) as {
      title?: string;
      detail?: string;
      errors?: Record<string, string[]>;
    };
    const first = Object.values(p.errors ?? {})[0]?.[0];
    if (first) return first;
    if (p.detail) return p.detail;
    if (p.title) return p.title;
  } catch {
    // Not JSON: fall through.
  }
  return `The assistant answered with HTTP ${res.status}.`;
}
