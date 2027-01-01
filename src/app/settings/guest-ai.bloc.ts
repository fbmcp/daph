// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { GuestAiRepository } from '../data/guest-ai.repository';
import type { GuestAiChoice, GuestAiMode, GuestText } from '../data/models/guest-ai';

export interface GuestAiRow {
  kind: GuestText;
  /** Null until it was read. */
  choice: GuestAiChoice | null;
  saving: boolean;
  error: string | null;
}

export interface GuestAiState {
  rows: GuestAiRow[];
}

export type GuestAiEvent =
  | { type: 'opened' }
  | { type: 'picked'; kind: GuestText; mode: GuestAiMode }
  | { type: 'answered'; kind: GuestText; choice: GuestAiChoice }
  | { type: 'failed'; kind: GuestText; error: string };

@Injectable()
export class GuestAiBloc extends Bloc<GuestAiEvent, GuestAiState> {
  private readonly repo = inject(GuestAiRepository);

  constructor() {
    super({ rows: [] });
  }

  protected reduce(state: GuestAiState, event: GuestAiEvent): GuestAiState {
    if (event.type === 'opened')
      return {
        rows: this.repo.kinds.map((kind) => ({ kind, choice: null, saving: false, error: null })),
      };
    const change: Partial<GuestAiRow> =
      event.type === 'picked'
        ? { saving: true, error: null }
        : event.type === 'answered'
          ? { saving: false, choice: event.choice }
          : { saving: false, error: event.error };
    return { rows: state.rows.map((r) => (r.kind === event.kind ? { ...r, ...change } : r)) };
  }

  protected override handle(event: GuestAiEvent): void {
    if (event.type === 'opened')
      for (const kind of this.repo.kinds)
        void this.ask(kind, this.repo.read(kind), 'This setting could not be read.');
    else if (event.type === 'picked')
      void this.ask(
        event.kind,
        this.repo.save(event.kind, event.mode),
        'The change could not be saved. Please try again.',
      );
  }

  private async ask(kind: GuestText, answer: Promise<GuestAiChoice>, error: string): Promise<void> {
    try {
      this.add({ type: 'answered', kind, choice: await answer });
    } catch {
      this.add({ type: 'failed', kind, error });
    }
  }
}
