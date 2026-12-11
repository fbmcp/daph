// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable, Injector, signal } from '@angular/core';
import { Router } from '@angular/router';
import type { ScopeContext } from './assist';

/** The question an "Explain" button asks about a finding. */
export function explainQuestion(text: string, why?: string | null): string {
  const what = [text.trim().replace(/\.$/, ''), why?.trim().replace(/\.$/, '')]
    .filter(Boolean)
    .join('. ');
  return `Explain: ${what}. What is behind it, and what should I check first?`;
}

/**
 * Asks the assistant from anywhere (the command bar, "Explain this" buttons) and opens the chat of the page that is
 * showing. The chat's code loads only on the first question.
 */
@Injectable({ providedIn: 'root' })
export class AskPanel {
  private readonly injector = inject(Injector);
  private readonly router = inject(Router);

  /** True while a question waits for the page's chat column to open; the workspace page opens it and clears this. */
  readonly wantOpen = signal(false);

  /** The scope of the workspace page that is showing, set by that page; null elsewhere. */
  readonly pageScope = signal<ScopeContext | null>(null);

  /** Sends `question` in `scope` (else the showing page's) and asks the page to show its chat. */
  async ask(question: string, scope?: ScopeContext | null): Promise<void> {
    const { ChatBloc } = await import('./chat.bloc');
    const chat = this.injector.get(ChatBloc);
    chat.add({ type: 'scoped', scope: scope === undefined ? this.pageScope() : scope });
    chat.add({ type: 'asked', question, dashboard: null });
    this.wantOpen.set(true);
  }

  /** Sends `question` to the chat beside the custom boards, with no workspace scope, and goes there. */
  async askOnBoards(question: string): Promise<void> {
    const { ChatBloc } = await import('./chat.bloc');
    const chat = this.injector.get(ChatBloc);
    chat.add({ type: 'scoped', scope: null });
    chat.add({ type: 'asked', question, dashboard: null });
    await this.router.navigate(['/dashboards'], { queryParams: { ask: 1 } });
  }
}
