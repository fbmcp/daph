// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { AssistService, ChatMessage, DashboardContext, ModelSettingsChange } from '../ai/assist';

/** AI mode: the answers and the model settings of fbmcp-assist. `AssistService` is the transport. */
@Injectable({ providedIn: 'root' })
export class AssistRepository {
  private readonly assist = inject(AssistService);

  info() {
    return this.assist.info();
  }

  chat(
    messages: ChatMessage[],
    dashboard: DashboardContext | null,
    conversationId: string,
    signal: AbortSignal,
  ) {
    return this.assist.chat(messages, dashboard, conversationId, signal);
  }

  settings() {
    return this.assist.settings();
  }

  saveSettings(change: ModelSettingsChange) {
    return this.assist.saveSettings(change);
  }

  disable() {
    return this.assist.disable();
  }

  testSettings(change: ModelSettingsChange) {
    return this.assist.testSettings(change);
  }

  listModels(change: ModelSettingsChange) {
    return this.assist.listModels(change);
  }
}
