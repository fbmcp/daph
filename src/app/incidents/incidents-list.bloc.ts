// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Router } from '@angular/router';
import { Bloc } from '../core/bloc/bloc';
import { Access } from '../core/access';
import { IncidentsRepository } from '../data/incidents.repository';
import type { IncidentListFilter } from '../data/models/incidents';
import { IncidentCreator } from './incident-creator';
import { summaryKpis } from './incidents-model';

export interface IncidentsListState {
  slug: string;
  status: string;
  severity: string;
  entity: string;
  q: string;
}

export type IncidentsListEvent =
  | {
      type: 'synced';
      slug: string;
      status: string;
      severity: string;
      entity: string;
      q: string;
    }
  | { type: 'filterChanged'; patch: Partial<Omit<IncidentsListState, 'slug'>> }
  | { type: 'kpiPicked'; id: string }
  | { type: 'createPressed' }
  | { type: 'refreshPressed' };

@Injectable()
export class IncidentsListBloc extends Bloc<IncidentsListEvent, IncidentsListState> {
  private readonly repo = inject(IncidentsRepository);
  private readonly access = inject(Access);
  private readonly router = inject(Router);
  private readonly creator = inject(IncidentCreator);

  readonly canEdit = computed(() => this.access.may('operations.manage'));

  readonly summary = resource({
    params: () => this.state().slug || undefined,
    loader: ({ params }) => this.repo.summary(params),
  });

  readonly config = resource({
    params: () => this.state().slug || undefined,
    loader: ({ params }) => this.repo.config(params).catch(() => null),
  });

  readonly items = resource({
    params: () => {
      const s = this.state();
      if (!s.slug) return undefined;
      const filter: IncidentListFilter = { workspace: s.slug };
      if (s.status) filter.status = s.status;
      if (s.severity) filter.severity = s.severity;
      if (s.entity) filter.entity = s.entity;
      if (s.q.trim()) filter.q = s.q.trim();
      return filter;
    },
    loader: ({ params }) => this.repo.list(params),
  });

  readonly kpis = computed(() => {
    const s = this.summary.value();
    return s ? summaryKpis(s) : [];
  });

  constructor() {
    super({ slug: '', status: '', severity: '', entity: '', q: '' });
  }

  protected reduce(state: IncidentsListState, event: IncidentsListEvent): IncidentsListState {
    switch (event.type) {
      case 'synced':
        if (
          state.slug === event.slug &&
          state.status === event.status &&
          state.severity === event.severity &&
          state.entity === event.entity &&
          state.q === event.q
        ) {
          return state;
        }
        return {
          slug: event.slug,
          status: event.status,
          severity: event.severity,
          entity: event.entity,
          q: event.q,
        };
      case 'filterChanged':
        return { ...state, ...event.patch };
      default:
        return state;
    }
  }

  protected override handle(event: IncidentsListEvent, state: IncidentsListState): void {
    if (event.type === 'filterChanged') {
      this.syncUrl(state);
      return;
    }
    if (event.type === 'kpiPicked') {
      if (event.id === 'open') {
        this.add({ type: 'filterChanged', patch: { status: 'open', severity: '' } });
      } else if (event.id === 'urgent') {
        this.add({ type: 'filterChanged', patch: { severity: 'critical', status: '' } });
      }
      return;
    }
    if (event.type === 'createPressed') {
      this.creator.open({ workspaceSlug: state.slug });
      return;
    }
    if (event.type === 'refreshPressed') {
      void this.repo.summary(state.slug, true).then(() => this.summary.reload());
      this.items.reload();
    }
  }

  private syncUrl(state: IncidentsListState): void {
    const queryParams: Record<string, string | null> = {
      status: state.status || null,
      severity: state.severity || null,
      entity: state.entity || null,
      q: state.q.trim() || null,
    };
    void this.router.navigate([], {
      queryParams,
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }
}
