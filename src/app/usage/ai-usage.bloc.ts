// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import type { AiUsageRow } from '../ai/assist';
import { Bloc } from '../core/bloc/bloc';
import { AssistRepository } from '../data/assist.repository';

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
}

export type AiUsageEvent = { type: 'daysPicked'; days: 7 | 30 | 90 };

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
  readonly configured = this.assist.configured;

  readonly rows = resource({
    params: () => (this.configured ? { days: this.state().days } : undefined),
    loader: ({ params }) => this.assist.usage(params.days),
  });
  readonly info = resource({
    params: () => (this.configured ? {} : undefined),
    loader: () => this.assist.info(),
  });
  readonly users = computed(() =>
    this.rows.hasValue() ? perUser(this.rows.value(), new Date().toISOString().slice(0, 10)) : [],
  );
  readonly total = computed(() => this.users().reduce((s, u) => s + u.tokens, 0));

  constructor() {
    super({ days: 30 });
  }

  protected reduce(state: AiUsageState, event: AiUsageEvent): AiUsageState {
    return { ...state, days: event.days };
  }
}
