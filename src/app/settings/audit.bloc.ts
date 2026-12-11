// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { AuditRepository } from '../data/audit.repository';

export const PAGE_SIZE = 25;

export interface AuditState {
  /** The agent whose entries are open. */
  open: string | null;
  type: string;
  page: number;
  /** The entry shown as JSON, by sequence number. */
  raw: number | null;
  /** The agent whose chain is being resolved. */
  busy: string | null;
  error: string | null;
}

export type AuditEvent =
  | { type: 'agentPicked'; agentId: string }
  | { type: 'typePicked'; entryType: string }
  | { type: 'pageTurned'; page: number }
  | { type: 'rawToggled'; seq: number }
  | { type: 'resolveConfirmed'; agentId: string }
  | { type: 'resolveEnded'; error: string | null };

@Injectable()
export class AuditBloc extends Bloc<AuditEvent, AuditState> {
  private readonly audit = inject(AuditRepository);

  /** What the entries are asked by; opening an entry's JSON or resolving a chain does not change it. */
  private readonly asked = computed(
    () => {
      const { open, type, page } = this.state();
      return open ? { agentId: open, type, page } : undefined;
    },
    { equal: (a, b) => a?.agentId === b?.agentId && a?.type === b?.type && a?.page === b?.page },
  );

  readonly chains = resource({ loader: () => this.audit.chains() });
  readonly entries = resource({
    params: () => this.asked(),
    loader: ({ params }) =>
      this.audit.entries(params.agentId, params.page, PAGE_SIZE, params.type || undefined),
  });

  constructor() {
    super({ open: null, type: '', page: 1, raw: null, busy: null, error: null });
  }

  protected reduce(state: AuditState, event: AuditEvent): AuditState {
    switch (event.type) {
      case 'agentPicked': {
        const open = state.open === event.agentId ? null : event.agentId;
        return { ...state, open, type: '', page: 1, raw: null };
      }
      case 'typePicked':
        return { ...state, type: event.entryType, page: 1 };
      case 'pageTurned':
        return { ...state, page: event.page };
      case 'rawToggled':
        return { ...state, raw: state.raw === event.seq ? null : event.seq };
      case 'resolveConfirmed':
        return { ...state, busy: event.agentId, error: null };
      case 'resolveEnded':
        return { ...state, busy: null, error: event.error };
    }
  }

  protected override handle(event: AuditEvent): void {
    if (event.type === 'resolveConfirmed') void this.resolve(event.agentId);
  }

  private async resolve(agentId: string): Promise<void> {
    try {
      await this.audit.resolve(agentId);
      this.chains.reload();
      this.add({ type: 'resolveEnded', error: null });
    } catch {
      const error = `${agentId} could not be marked resolved. It needs the admin role.`;
      this.add({ type: 'resolveEnded', error });
    }
  }
}
