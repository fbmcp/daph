// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource, signal } from '@angular/core';
import { Access } from '../core/access';
import { Bloc } from '../core/bloc/bloc';
import { AlertsRepository } from '../data/alerts.repository';
import type { AlertSilence, CreateSilenceInput } from '../data/models/alerts';

export interface SilencesState {
  saving: boolean;
  error: string | null;
}

export type SilencesEvent =
  | { type: 'created'; input: CreateSilenceInput }
  | { type: 'ended'; id: string }
  | { type: 'patched'; patch: Partial<SilencesState> };

/** The maintenance windows in which alerts are kept quiet: part of the daily work with alerts. */
@Injectable()
export class SilencesBloc extends Bloc<SilencesEvent, SilencesState> {
  private readonly repo = inject(AlertsRepository);
  private readonly access = inject(Access);
  private readonly rev = signal(0);

  readonly canAct = computed(() => this.access.may('operations.manage'));

  private readonly list = resource({
    params: () => this.rev(),
    loader: () => this.repo.silences(false),
  });
  readonly failed = computed(() => !!this.list.error());
  readonly silences = computed<AlertSilence[]>(() =>
    this.list.hasValue() ? this.list.value() : [],
  );

  constructor() {
    super({ saving: false, error: null });
  }

  protected reduce(state: SilencesState, event: SilencesEvent): SilencesState {
    return event.type === 'patched' ? { ...state, ...event.patch } : state;
  }

  protected override handle(event: SilencesEvent): void {
    if (event.type === 'created') void this.run(() => this.repo.createSilence(event.input));
    else if (event.type === 'ended') void this.run(() => this.repo.deleteSilence(event.id));
  }

  private async run(change: () => Promise<unknown>): Promise<void> {
    this.add({ type: 'patched', patch: { saving: true, error: null } });
    try {
      await change();
      this.rev.update((v) => v + 1);
      this.add({ type: 'patched', patch: { saving: false } });
    } catch {
      this.add({
        type: 'patched',
        patch: { saving: false, error: 'The silence could not be changed. Please try again.' },
      });
    }
  }
}
