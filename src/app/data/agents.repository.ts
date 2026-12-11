// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { Api } from '../api/generated/api';
import {
  createAgent,
  createCredential,
  disableAgent,
  enableAgent,
  getAgent,
  listAgents,
  listCredentials,
  revokeCredential,
} from '../api/generated/functions';
import type { Agent, Credential } from './models/fleet';

/** The ingestion agents and their tokens. Never cached: they are live. */
@Injectable({ providedIn: 'root' })
export class AgentsRepository {
  private readonly api = inject(Api);

  agents(): Promise<Agent[]> {
    return this.api.invoke(listAgents);
  }

  agent(agentId: string): Promise<Agent> {
    return this.api.invoke(getAgent, { agentId });
  }

  async enroll(id: string, displayName: string | null): Promise<void> {
    await this.api.invoke(createAgent, { body: { id, displayName } });
  }

  async setDisabled(agentId: string, disabled: boolean): Promise<void> {
    await this.api.invoke(disabled ? disableAgent : enableAgent, { agentId });
  }

  tokens(agentId: string): Promise<Credential[]> {
    return this.api.invoke(listCredentials, { agentId });
  }

  /** The new token's secret: fbmcp-c shows it only in this answer. */
  async makeToken(agentId: string, name: string, expiresAt: string | null): Promise<string> {
    const made = await this.api.invoke(createCredential, {
      agentId,
      body: { name, expiresAt },
    });
    return made.token;
  }

  async revokeToken(credentialId: string): Promise<void> {
    await this.api.invoke(revokeCredential, { credentialId });
  }
}
