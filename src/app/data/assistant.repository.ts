// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { Api } from '../api/generated/api';
import {
  addAssistantFeedback,
  getAssistantBudget,
  listAssistantFeedback,
  listAssistantPrompts,
  storeAssistantBudget,
  storeAssistantPrompt,
} from '../api/generated/functions';
import type {
  AssistantBudget,
  AssistantFeedback,
  AssistantFeedbackPage,
  AssistantPreset,
  AssistantPrompt,
} from './models/assistant';

/** What the installation adds to the assistant, kept in fbmcp-c (`/assistant`): notes per vertical and answer ratings. */
@Injectable({ providedIn: 'root' })
export class AssistantRepository {
  private readonly api = inject(Api);

  async prompts(): Promise<AssistantPrompt[]> {
    return (await this.api.invoke(listAssistantPrompts)) as AssistantPrompt[];
  }

  /** Replaces a vertical's notes and starters (null: the shipped ones), only on top of the version that has `eTag`. */
  async storePrompt(
    preset: AssistantPreset,
    instructions: string,
    starters: string[] | null,
    eTag: string,
  ): Promise<AssistantPrompt> {
    return (await this.api.invoke(storeAssistantPrompt, {
      preset,
      'If-Match': eTag,
      body: { instructions, starters },
    })) as AssistantPrompt;
  }

  budget(): Promise<AssistantBudget> {
    return this.api.invoke(getAssistantBudget) as Promise<AssistantBudget>;
  }

  storeBudget(monthlyTokens: number): Promise<AssistantBudget> {
    return this.api.invoke(storeAssistantBudget, {
      body: { monthlyTokens },
    }) as Promise<AssistantBudget>;
  }

  async rate(feedback: AssistantFeedback): Promise<void> {
    await this.api.invoke(addAssistantFeedback, {
      body: {
        rating: feedback.rating,
        preset: feedback.preset ?? null,
        model: feedback.model ?? null,
        question: feedback.question,
        answer: feedback.answer ?? null,
        comment: feedback.comment ?? null,
      },
    });
  }

  async ratings(filter: {
    rating?: 'up' | 'down';
    preset?: string;
    page?: number;
  }): Promise<AssistantFeedbackPage> {
    return (await this.api.invoke(listAssistantFeedback, filter)) as AssistantFeedbackPage;
  }
}
