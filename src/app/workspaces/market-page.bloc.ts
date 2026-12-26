// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, effect, inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { Bloc } from '../core/bloc/bloc';
import { firstMarket, lastMarket, marketLink } from './shared/market';
import { WorkspaceStore } from './shared/workspace-store';

export type MarketPageEvent = { type: 'retryPressed' };

@Injectable()
export class MarketPageBloc extends Bloc<MarketPageEvent, object> {
  private readonly shared = inject(WorkspaceStore);

  private readonly first = computed(() => firstMarket(this.shared.workspaces(), lastMarket()));
  readonly failed = computed(() => !this.shared.list.hasValue() && !!this.shared.list.error());
  readonly empty = computed(() => this.shared.list.hasValue() && !this.first());

  constructor() {
    super({});
    const router = inject(Router);
    effect(() => {
      const ws = this.first();
      // The address in between is not kept, so Back leaves Market.
      if (ws) void router.navigate(marketLink(ws), { replaceUrl: true });
    });
  }

  protected reduce(state: object): object {
    return state;
  }

  protected override handle(): void {
    this.shared.refresh();
  }
}
