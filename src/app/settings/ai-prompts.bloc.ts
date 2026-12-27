// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable } from '@angular/core';
import type { Vertical } from '../ai/assist';
import { Bloc } from '../core/bloc/bloc';
import { Me } from '../core/me';
import { AssistRepository } from '../data/assist.repository';
import { AssistantRepository } from '../data/assistant.repository';
import {
  ASSISTANT_PRESETS,
  type AssistantFeedbackPage,
  type AssistantPreset,
  type AssistantPrompt,
  type VerticalAssistantInfo,
} from '../data/models/assistant';
import { problemMessage } from '../data/problem';

export const MAX_INSTRUCTIONS = 2000;
export const MAX_STARTERS = 6;

export interface AiPromptsState {
  loading: boolean;
  loadError: string | null;
  verticals: Vertical[];
  assistants: VerticalAssistantInfo[];
  prompts: AssistantPrompt[];
  picked: AssistantPreset;
  /** The edits of the picked vertical. */
  instructions: string;
  /** One question per line. */
  starters: string;
  ownStarters: boolean;
  dirty: boolean;
  saving: boolean;
  error: string | null;
  saved: string | null;
  ratings: AssistantFeedbackPage | null;
  ratingFilter: 'down' | 'up' | 'all';
  ratingPage: number;
}

export type AiPromptsEvent =
  | { type: 'opened' }
  | {
      type: 'loaded';
      verticals: Vertical[];
      assistants: VerticalAssistantInfo[];
      prompts: AssistantPrompt[];
    }
  | { type: 'loadFailed'; error: string }
  | { type: 'picked'; preset: AssistantPreset }
  | { type: 'edited'; instructions?: string; starters?: string; ownStarters?: boolean }
  | { type: 'reset' }
  | { type: 'saveClicked' }
  | { type: 'savedOk'; prompt: AssistantPrompt }
  | { type: 'saveFailed'; error: string }
  | { type: 'ratingsFiltered'; filter: 'down' | 'up' | 'all'; page: number }
  | { type: 'ratingsLoaded'; ratings: AssistantFeedbackPage };

/** The form of one vertical, from what fbmcp-c has saved and what fbmcp-assist ships. */
function form(state: AiPromptsState, preset: AssistantPreset): Partial<AiPromptsState> {
  const saved = state.prompts.find((p) => p.preset === preset);
  const shipped = state.verticals.find((v) => v.preset === preset)?.starters ?? [];
  return {
    picked: preset,
    instructions: saved?.instructions ?? '',
    starters: (saved?.starters ?? shipped).join('\n'),
    ownStarters: !!saved?.starters,
    dirty: false,
    error: null,
    saved: null,
  };
}

/**
 * Settings > AI prompts: per dashboard vertical, the module fbmcp-assist ships (read-only) and the installation's own
 * notes and starter questions (fbmcp-c). Operators and admins change them; everyone else reads them. Admins also see
 * how people rated the answers.
 */
@Injectable()
export class AiPromptsBloc extends Bloc<AiPromptsEvent, AiPromptsState> {
  private readonly assist = inject(AssistRepository);
  private readonly prompts = inject(AssistantRepository);
  private readonly me = inject(Me);

  readonly canEdit = computed(() => this.me.canChangeWorkflows());
  readonly vertical = computed(
    () => this.state().verticals.find((v) => v.preset === this.state().picked) ?? null,
  );
  readonly assistant = computed(
    () => this.state().assistants.find((a) => a.preset === this.state().picked) ?? null,
  );
  readonly analyticsTools = computed(
    () => this.assistant()?.tools.filter((t) => t.source === 'analytics') ?? [],
  );
  readonly crudTools = computed(
    () => this.assistant()?.tools.filter((t) => t.source === 'crud') ?? [],
  );
  readonly current = computed(
    () => this.state().prompts.find((p) => p.preset === this.state().picked) ?? null,
  );
  readonly starterList = computed(() =>
    this.state()
      .starters.split('\n')
      .map((q) => q.trim())
      .filter(Boolean),
  );
  readonly startersError = computed(() => {
    const list = this.starterList();
    if (!this.state().ownStarters) return null;
    if (list.length > MAX_STARTERS) return `At most ${MAX_STARTERS} questions.`;
    if (list.some((q) => q.length > 120)) return 'Each question at most 120 characters.';
    return null;
  });

  constructor() {
    super({
      loading: true,
      loadError: null,
      verticals: [],
      assistants: [],
      prompts: [],
      picked: 'monitoring',
      instructions: '',
      starters: '',
      ownStarters: false,
      dirty: false,
      saving: false,
      error: null,
      saved: null,
      ratings: null,
      ratingFilter: 'down',
      ratingPage: 1,
    });
  }

  protected reduce(state: AiPromptsState, event: AiPromptsEvent): AiPromptsState {
    switch (event.type) {
      case 'opened':
        return state;
      case 'loaded': {
        const next = {
          ...state,
          loading: false,
          verticals: event.verticals,
          assistants: event.assistants,
          prompts: event.prompts,
        };
        return { ...next, ...form(next, state.picked) };
      }
      case 'loadFailed':
        return { ...state, loading: false, loadError: event.error };
      case 'picked':
        return { ...state, ...form(state, event.preset) };
      case 'edited':
        return {
          ...state,
          instructions: event.instructions ?? state.instructions,
          starters: event.starters ?? state.starters,
          ownStarters: event.ownStarters ?? state.ownStarters,
          dirty: true,
          saved: null,
          error: null,
        };
      case 'reset': {
        const shipped = state.verticals.find((v) => v.preset === state.picked)?.starters ?? [];
        return {
          ...state,
          instructions: '',
          starters: shipped.join('\n'),
          ownStarters: false,
          dirty: true,
          saved: null,
        };
      }
      case 'saveClicked':
        return { ...state, saving: true, error: null, saved: null };
      case 'savedOk':
        return {
          ...state,
          saving: false,
          dirty: false,
          prompts: state.prompts.map((p) => (p.preset === event.prompt.preset ? event.prompt : p)),
          saved: 'Saved. The next question in these dashboards uses it.',
        };
      case 'saveFailed':
        return { ...state, saving: false, error: event.error };
      case 'ratingsFiltered':
        return { ...state, ratingFilter: event.filter, ratingPage: event.page };
      case 'ratingsLoaded':
        return { ...state, ratings: event.ratings };
    }
  }

  protected override handle(event: AiPromptsEvent): void {
    switch (event.type) {
      case 'opened':
        void this.load();
        break;
      case 'saveClicked':
        void this.save();
        break;
      case 'picked':
      case 'ratingsFiltered':
      case 'loaded':
        if (this.me.isAdmin()) void this.loadRatings();
        break;
    }
  }

  private async load(): Promise<void> {
    try {
      const [verticals, prompts, info] = await Promise.all([
        this.assist.verticals(),
        this.prompts.prompts(),
        this.assist.info().catch(() => null),
      ]);
      this.add({
        type: 'loaded',
        verticals,
        assistants: info?.assistants ?? [],
        prompts,
      });
    } catch (e) {
      this.add({ type: 'loadFailed', error: problemMessage(e, 'The prompts could not be read.') });
    }
  }

  private async save(): Promise<void> {
    const s = this.state();
    const current = this.current();
    if (!current) return;
    try {
      const prompt = await this.prompts.storePrompt(
        s.picked,
        s.instructions.slice(0, MAX_INSTRUCTIONS),
        s.ownStarters ? this.starterList() : null,
        current.eTag,
      );
      this.add({ type: 'savedOk', prompt });
    } catch (e) {
      this.add({
        type: 'saveFailed',
        error: problemMessage(e, 'Not saved.', {
          412: 'Someone else saved these notes in the meantime. Reload the page and apply your change again.',
          403: 'Only operators and admins can change the prompts.',
        }),
      });
    }
  }

  private async loadRatings(): Promise<void> {
    const s = this.state();
    try {
      const ratings = await this.prompts.ratings({
        preset: s.picked,
        page: s.ratingPage,
        ...(s.ratingFilter === 'all' ? {} : { rating: s.ratingFilter }),
      });
      this.add({ type: 'ratingsLoaded', ratings });
    } catch {
      // Ratings are a help, not the page: leave them out when fbmcp-c cannot give them.
    }
  }
}

export { ASSISTANT_PRESETS };
