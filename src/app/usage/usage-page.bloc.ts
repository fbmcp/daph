// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable, resource } from '@angular/core';
import { Router } from '@angular/router';
import { Bloc } from '../core/bloc/bloc';
import { UsageRepository } from '../data/usage.repository';

export const RANGES = [
  { id: '7d', label: '7 days', days: 7 },
  { id: '30d', label: '30 days', days: 30 },
  { id: '90d', label: '90 days', days: 90 },
] as const;

export type RangeId = (typeof RANGES)[number]['id'];

export interface UsageState {
  /** From the URL: the range preset and the user picked. */
  range: RangeId;
  user: string | undefined;
}

export type UsageEvent =
  | { type: 'urlRead'; range: string | undefined; user: string | undefined }
  | { type: 'picked'; query: Record<string, string | null> };

@Injectable()
export class UsagePageBloc extends Bloc<UsageEvent, UsageState> {
  private readonly repo = inject(UsageRepository);
  private readonly router = inject(Router);

  readonly usage = resource({
    params: () => this.state(),
    loader: ({ params }) => {
      const days = RANGES.find((r) => r.id === params.range)!.days;
      const to = new Date();
      const from = new Date(to.getTime() - days * 86_400_000);
      return this.repo.usage(from, to, params.user);
    },
  });

  constructor() {
    super({ range: '30d', user: undefined });
  }

  protected reduce(state: UsageState, event: UsageEvent): UsageState {
    if (event.type !== 'urlRead') return state;
    const range = RANGES.find((r) => r.id === event.range)?.id ?? '30d';
    return range === state.range && event.user === state.user ? state : { range, user: event.user };
  }

  protected override handle(event: UsageEvent): void {
    if (event.type === 'picked')
      void this.router.navigate([], { queryParams: event.query, queryParamsHandling: 'merge' });
  }
}
