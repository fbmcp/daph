// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { Bloc } from '../core/bloc/bloc';

export interface SwitcherState {
  open: boolean;
}

export type SwitcherEvent =
  { type: 'buttonPressed' } | { type: 'closed' } | { type: 'workspacePicked'; slug: string };

@Injectable()
export class WorkspaceSwitcherBloc extends Bloc<SwitcherEvent, SwitcherState> {
  private readonly router = inject(Router);

  readonly open = computed(() => this.state().open);

  constructor() {
    super({ open: false });
  }

  protected reduce(state: SwitcherState, event: SwitcherEvent): SwitcherState {
    if (event.type === 'buttonPressed') return { open: !state.open };
    return state.open ? { open: false } : state;
  }

  protected override handle(event: SwitcherEvent): void {
    if (event.type === 'workspacePicked') void this.router.navigate(['/w', event.slug]);
  }
}
