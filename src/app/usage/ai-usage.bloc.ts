// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource, signal } from '@angular/core';
import type { AiUsageRow } from '../ai/assist';
import { Bloc } from '../core/bloc/bloc';
import { AssistRepository } from '../data/assist.repository';
import { AssistantRepository } from '../data/assistant.repository';

/** One user's assistant use over the shown days. */
export interface AiUserUsage {
  userName: string;
  models: string[];
  questions: number;
  tokens: number;
  today: number;
}

export interface AiUsageState {
  days: 7 | 30 | 90;
  saving: boolean;
  /** How saving the budget went. */
  message: { ok: boolean; text: string } | null;
}

export type AiUsageEvent =
  | { type: 'daysPicked'; days: 7 | 30 | 90 }
  | { type: 'budgetSaved'; tokens: number }
  | { type: 'answered'; message: AiUsageState['message'] };

/** The largest budget fbmcp-c takes. */
export const MAX_BUDGET = 1_000_000_000_000;

/** Sums the rows per user, most tokens first. */
export function perUser(rows: readonly AiUsageRow[], today: string): AiUserUsage[] {
  const users = new Map<string, AiUserUsage>();
  for (const r of rows) {
    const u = users.get(r.userId) ?? {
      userName: r.userName,
      models: [],
      questions: 0,
      tokens: 0,
      today: 0,
    };
    const tokens = r.inputTokens + r.outputTokens;
    u.questions += r.questions;
    u.tokens += tokens;
    if (r.day === today) u.today += tokens;
    if (!u.models.includes(r.model)) u.models.push(r.model);
    users.set(r.userId, u);
  }
  return [...users.values()].sort((a, b) => b.tokens - a.tokens);
}

/** The assistant's questions and tokens per user (fbmcp-assist's /v1/usage), for admins on the Usage page. */
@Injectable()
export class AiUsageBloc extends Bloc<AiUsageEvent, AiUsageState> {
  private readonly assist = inject(AssistRepository);
  private readonly settings = inject(AssistantRepository);
  private readonly saves = signal(0);
  readonly configured = this.assist.configured;

  readonly rows = resource({
    params: () => (this.configured ? { days: this.state().days } : undefined),
    loader: ({ params }) => this.assist.usage(params.days),
  });
  readonly info = resource({
    params: () => (this.configured ? {} : undefined),
    loader: () => this.assist.info(),
  });
  /** The month's budget of the whole installation. */
  readonly budget = resource({
    params: () => (this.configured ? { saves: this.saves() } : undefined),
    loader: () => this.settings.budget(),
  });
  readonly users = computed(() =>
    this.rows.hasValue() ? perUser(this.rows.value(), new Date().toISOString().slice(0, 10)) : [],
  );
  readonly total = computed(() => this.users().reduce((s, u) => s + u.tokens, 0));

  constructor() {
    super({ days: 30, saving: false, message: null });
  }

  protected reduce(state: AiUsageState, event: AiUsageEvent): AiUsageState {
    switch (event.type) {
      case 'daysPicked':
        return { ...state, days: event.days };
      case 'budgetSaved':
        return { ...state, saving: true, message: null };
      case 'answered':
        return { ...state, saving: false, message: event.message };
    }
  }

  protected override handle(event: AiUsageEvent): void {
    if (event.type === 'budgetSaved') void this.save(event.tokens);
  }

  private async save(tokens: number): Promise<void> {
    if (!Number.isInteger(tokens) || tokens < 0 || tokens > MAX_BUDGET) {
      const text = 'Enter a whole number of tokens, 0 or more.';
      this.add({ type: 'answered', message: { ok: false, text } });
      return;
    }
    try {
      await this.settings.storeBudget(tokens);
      this.saves.update((v) => v + 1);
      const text = tokens === 0 ? 'Saved. The assistant is paused.' : 'Saved.';
      this.add({ type: 'answered', message: { ok: true, text } });
    } catch {
      const text = 'The budget could not be saved. Please try again.';
      this.add({ type: 'answered', message: { ok: false, text } });
    }
  }
}
