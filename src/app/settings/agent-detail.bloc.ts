// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { AgentsRepository } from '../data/agents.repository';

export interface AgentDetailState {
  agentId: string | null;
  /** A token that was just made: shown once. */
  fresh: string | null;
  copied: boolean;
  busy: boolean;
  error: string | null;
}

export type AgentDetailEvent =
  | { type: 'opened'; agentId: string }
  | { type: 'makePressed'; name: string; expiresAt: string | null }
  | { type: 'made'; token: string }
  | { type: 'freshDismissed' }
  | { type: 'revokeConfirmed'; id: string }
  | { type: 'copyPressed'; token: string }
  | { type: 'copied' }
  | { type: 'ended'; error: string | null };

const NONE = { fresh: null, copied: false, busy: false, error: null };

@Injectable()
export class AgentDetailBloc extends Bloc<AgentDetailEvent, AgentDetailState> {
  private readonly agents = inject(AgentsRepository);

  private readonly agentId = computed(() => this.state().agentId ?? undefined);

  readonly agent = resource({
    params: () => this.agentId(),
    loader: ({ params }) => this.agents.agent(params),
  });
  readonly creds = resource({
    params: () => this.agentId(),
    loader: ({ params }) => this.agents.tokens(params),
  });

  constructor() {
    super({ agentId: null, ...NONE });
  }

  protected reduce(state: AgentDetailState, event: AgentDetailEvent): AgentDetailState {
    switch (event.type) {
      case 'opened':
        return state.agentId === event.agentId ? state : { agentId: event.agentId, ...NONE };
      case 'makePressed':
        return event.name.trim()
          ? { ...state, busy: true, error: null }
          : { ...state, error: 'Give the token a name first, such as the machine it is for.' };
      case 'made':
        return { ...state, fresh: event.token, copied: false, busy: false };
      case 'freshDismissed':
        return { ...state, fresh: null };
      case 'revokeConfirmed':
        return { ...state, busy: true, error: null };
      case 'copyPressed':
        return state;
      case 'copied':
        return { ...state, copied: true };
      case 'ended':
        return { ...state, busy: false, error: event.error };
    }
  }

  protected override handle(event: AgentDetailEvent, state: AgentDetailState): void {
    if (event.type === 'makePressed' && state.busy)
      void this.make(state.agentId!, event.name.trim(), event.expiresAt);
    else if (event.type === 'revokeConfirmed') void this.revoke(event.id);
    else if (event.type === 'copyPressed') void this.copy(event.token);
  }

  private async make(agentId: string, name: string, expiresAt: string | null): Promise<void> {
    try {
      this.add({ type: 'made', token: await this.agents.makeToken(agentId, name, expiresAt) });
      this.creds.reload();
    } catch {
      const error = 'The token could not be made. Making tokens needs the admin role.';
      this.add({ type: 'ended', error });
    }
  }

  private async revoke(id: string): Promise<void> {
    try {
      await this.agents.revokeToken(id);
      this.creds.reload();
      this.add({ type: 'ended', error: null });
    } catch {
      const error = 'The token could not be revoked. Revoking tokens needs the admin role.';
      this.add({ type: 'ended', error });
    }
  }

  private async copy(token: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(token);
      this.add({ type: 'copied' });
    } catch {
      // Clipboard access can be refused; the token stays on screen to select by hand.
    }
  }
}
