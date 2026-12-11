// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Subject } from 'rxjs';
import { Bloc } from '../core/bloc/bloc';
import type { DashboardDto } from '../data/dashboard-types';
import { DashboardsRepository } from '../data/dashboards.repository';
import { UsersRepository } from '../data/users.repository';
import { DashboardStore } from './dashboard-store';

export interface Row {
  userId: string;
  name: string;
  access: 'view' | 'edit';
}

export interface ShareState {
  dashboard: DashboardDto | null;
  everyone: boolean;
  query: string;
  rows: Row[];
  saving: boolean;
  error: string | null;
}

export type ShareEvent =
  | { type: 'opened'; dashboard: DashboardDto }
  | { type: 'loaded'; everyone: boolean; rows: Row[] }
  | { type: 'everyoneSet'; everyone: boolean }
  | { type: 'queryTyped'; query: string }
  | { type: 'personAdded'; userId: string; name: string }
  | { type: 'personRemoved'; userId: string }
  | { type: 'accessSet'; userId: string; access: string }
  | { type: 'savePressed' }
  | { type: 'saveEnded'; error: string | null };

@Injectable()
export class ShareBloc extends Bloc<ShareEvent, ShareState> {
  private readonly repo = inject(DashboardsRepository);
  private readonly people = inject(UsersRepository);
  private readonly dashboards = inject(DashboardStore);

  /** Fires when the sharing is saved. */
  readonly saved = new Subject<void>();

  private readonly id = computed(() => this.state().dashboard?.id);
  private readonly current = resource({
    params: () => this.id(),
    loader: async ({ params }) => {
      const shares = await this.repo.shares(params);
      this.add({
        type: 'loaded',
        everyone: this.state().dashboard?.visibility === 'everyone',
        rows: shares.map((s) => ({
          userId: s.userId,
          name: s.name ?? s.userId,
          access: s.access === 'edit' ? 'edit' : 'view',
        })),
      });
      return true;
    },
  });
  readonly loading = computed(() => this.current.isLoading());
  readonly loadError = computed(() => !!this.current.error());

  private readonly search = computed(() => this.state().query.trim() || undefined);
  private readonly users = resource({
    params: () => this.search(),
    loader: ({ params }) => this.people.search(params),
  });
  readonly searching = computed(() => this.users.isLoading());
  /** People who match and are not in the list yet. */
  readonly candidates = computed(() => {
    const taken = new Set(this.state().rows.map((r) => r.userId));
    return (this.users.hasValue() ? this.users.value() : []).filter((u) => !taken.has(u.userId));
  });

  constructor() {
    super({ dashboard: null, everyone: false, query: '', rows: [], saving: false, error: null });
  }

  protected reduce(state: ShareState, event: ShareEvent): ShareState {
    switch (event.type) {
      case 'opened':
        return event.dashboard === state.dashboard
          ? state
          : { ...state, dashboard: event.dashboard };
      case 'loaded':
        return { ...state, everyone: event.everyone, rows: event.rows };
      case 'everyoneSet':
        return { ...state, everyone: event.everyone };
      case 'queryTyped':
        return { ...state, query: event.query };
      case 'personAdded': {
        const row: Row = { userId: event.userId, name: event.name, access: 'view' };
        return { ...state, rows: [...state.rows, row], query: '' };
      }
      case 'personRemoved':
        return { ...state, rows: state.rows.filter((r) => r.userId !== event.userId) };
      case 'accessSet': {
        const access = event.access === 'edit' ? 'edit' : 'view';
        const rows = state.rows.map((r) => (r.userId === event.userId ? { ...r, access } : r));
        return { ...state, rows: rows as Row[] };
      }
      case 'savePressed':
        return { ...state, saving: true, error: null };
      case 'saveEnded':
        return { ...state, saving: false, error: event.error };
    }
  }

  protected override handle(event: ShareEvent): void {
    if (event.type === 'savePressed') void this.save();
  }

  private async save(): Promise<void> {
    const { rows, everyone } = this.state();
    const ok =
      (await this.dashboards.setShares(
        rows.map((r) => ({ userId: r.userId, access: r.access })),
      )) && (await this.dashboards.setVisibility(everyone ? 'everyone' : 'private'));
    this.add({
      type: 'saveEnded',
      error: ok ? null : (this.dashboards.error() ?? 'It could not be saved.'),
    });
    if (ok) this.saved.next();
  }
}
