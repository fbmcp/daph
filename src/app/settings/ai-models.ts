// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { AssistService } from '../ai/assist';
import { guestMessages, ownHousesPortal, PORTAL_CONFIG } from '../core/config';
import { AiModelSettings } from './ai-model';
import { GuestAiSettings } from './guest-ai';

/**
 * Every model that this installation asks: the assistant's, and those that read guests' reviews and messages. Each part
 * reads and saves for itself, so one service that is away leaves the others usable.
 */
@Component({
  selector: 'app-ai-models-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [AiModelSettings, GuestAiSettings],
  template: `
    <h2>AI models</h2>
    <p class="muted">
      Any server with the OpenAI chat API can be used. Each kind of work has its own model and key.
    </p>
    @if (assistant) {
      <app-ai-model-settings />
    }
    @if (reviews) {
      <app-guest-ai-settings kind="reviews" />
    }
    @if (messages) {
      <app-guest-ai-settings kind="messages" />
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 32px;
    }
    h2,
    p {
      margin: 0;
    }
    h2 + p {
      margin-top: -24px;
    }
  `,
})
export class AiModelsSettings {
  private readonly config = inject(PORTAL_CONFIG);
  protected readonly assistant = inject(AssistService).configured;
  protected readonly reviews = ownHousesPortal(this.config);
  protected readonly messages = guestMessages(this.config);
}
