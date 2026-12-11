// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable, resource } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { AgentsRepository } from '../data/agents.repository';
import { validAgentId } from './admin-model';

export interface AgentsState {
  /** The agent being changed; "+" while one is enrolled. */
  busy: string | null;
  error: string | null;
  enrolling: boolean;
}

export type AgentsEvent =
  | { type: 'enrollFormToggled' }
  | { type: 'enrollPressed'; id: string; displayName: string }
  | { type: 'togglePressed'; id: string; name: string; disabled: boolean }
  | { type: 'enrolled' }
  | { type: 'ended'; error: string | null };

@Injectable()
export class AgentsBloc extends Bloc<AgentsEvent, AgentsState> {
  private readonly agents = inject(AgentsRepository);

  readonly list = resource({ loader: () => this.agents.agents() });

  constructor() {
    super({ busy: null, error: null, enrolling: false });
  }

  protected reduce(state: AgentsState, event: AgentsEvent): AgentsState {
    switch (event.type) {
      case 'enrollFormToggled':
        return { ...state, enrolling: !state.enrolling };
      case 'enrollPressed':
        return validAgentId(event.id.trim())
          ? { ...state, busy: '+', error: null }
          : {
              ...state,
              error: 'An agent id has lowercase letters, digits and dashes, e.g. agent-7.',
            };
      case 'togglePressed':
        return { ...state, busy: event.id, error: null };
      case 'enrolled':
        return { busy: null, error: null, enrolling: false };
      case 'ended':
        return { ...state, busy: null, error: event.error };
    }
  }

  protected override handle(event: AgentsEvent, state: AgentsState): void {
    if (event.type === 'enrollPressed' && state.busy === '+')
      void this.enroll(event.id.trim(), event.displayName.trim() || null);
    else if (event.type === 'togglePressed') void this.toggle(event);
  }

  private async enroll(id: string, displayName: string | null): Promise<void> {
    try {
      await this.agents.enroll(id, displayName);
      this.add({ type: 'enrolled' });
      this.list.reload();
    } catch {
      const error = `${id} could not be enrolled. The id may be taken, or it needs the admin role.`;
      this.add({ type: 'ended', error });
    }
  }

  private async toggle(a: { id: string; name: string; disabled: boolean }): Promise<void> {
    try {
      await this.agents.setDisabled(a.id, !a.disabled);
      this.list.reload();
      this.add({ type: 'ended', error: null });
    } catch {
      const verb = a.disabled ? 'enabled' : 'disabled';
      const error = `${a.name} could not be ${verb}. Changing agents needs the admin role.`;
      this.add({ type: 'ended', error });
    }
  }
}
