// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable, resource } from '@angular/core';
import { Router } from '@angular/router';
import { Bloc } from '../core/bloc/bloc';
import { Me } from '../core/me';
import { incidentProblem, IncidentsRepository } from '../data/incidents.repository';
import type { IncidentSeverity, IncidentStatus } from '../data/models/incidents';
import type { User } from '../data/models/session';
import { UsersRepository } from '../data/users.repository';

export interface IncidentDetailState {
  slug: string;
  incidentId: string;
  commentBody: string;
  userQuery: string;
  userResults: User[];
  busy: boolean;
  syncing: boolean;
  problem: string | null;
}

export type IncidentDetailEvent =
  | { type: 'opened'; slug: string; incidentId: string }
  | { type: 'statusChanged'; status: IncidentStatus }
  | { type: 'severityChanged'; severity: IncidentSeverity }
  | { type: 'userQueryTyped'; value: string }
  | { type: 'usersLoaded'; users: User[] }
  | { type: 'assigneeChanged'; user: User | null }
  | { type: 'commentTyped'; value: string }
  | { type: 'commentSubmitted' }
  | { type: 'syncPressed' }
  | { type: 'deletePressed' }
  | { type: 'busySet'; busy: boolean; problem?: string | null }
  | { type: 'syncingSet'; syncing: boolean; problem?: string | null }
  | { type: 'commentCleared' };

@Injectable()
export class IncidentDetailBloc extends Bloc<IncidentDetailEvent, IncidentDetailState> {
  private readonly repo = inject(IncidentsRepository);
  private readonly users = inject(UsersRepository);
  private readonly me = inject(Me);
  private readonly router = inject(Router);

  readonly canEdit = this.me.canChangeWorkflows;
  readonly isAdmin = this.me.isAdmin;

  readonly incident = resource({
    params: () => this.state().incidentId || undefined,
    loader: ({ params }) => this.repo.get(params),
  });

  constructor() {
    super({
      slug: '',
      incidentId: '',
      commentBody: '',
      userQuery: '',
      userResults: [],
      busy: false,
      syncing: false,
      problem: null,
    });
  }

  protected reduce(state: IncidentDetailState, event: IncidentDetailEvent): IncidentDetailState {
    switch (event.type) {
      case 'opened':
        if (state.slug === event.slug && state.incidentId === event.incidentId) return state;
        return {
          ...state,
          slug: event.slug,
          incidentId: event.incidentId,
          problem: null,
          userQuery: '',
          userResults: [],
        };
      case 'commentTyped':
        return { ...state, commentBody: event.value, problem: null };
      case 'commentCleared':
        return { ...state, commentBody: '', busy: false, problem: null };
      case 'userQueryTyped':
        return { ...state, userQuery: event.value };
      case 'usersLoaded':
        return { ...state, userResults: event.users };
      case 'assigneeChanged':
        return { ...state, userQuery: '', userResults: [] };
      case 'busySet':
        return {
          ...state,
          busy: event.busy,
          problem: event.problem !== undefined ? event.problem : state.problem,
        };
      case 'syncingSet':
        return {
          ...state,
          syncing: event.syncing,
          problem: event.problem !== undefined ? event.problem : state.problem,
        };
      default:
        return state;
    }
  }

  protected override handle(event: IncidentDetailEvent, state: IncidentDetailState): void {
    if (event.type === 'userQueryTyped') {
      const q = event.value.trim();
      if (q.length < 2) {
        this.add({ type: 'usersLoaded', users: [] });
        return;
      }
      void this.users
        .search(q)
        .then((users) => this.add({ type: 'usersLoaded', users }))
        .catch(() => this.add({ type: 'usersLoaded', users: [] }));
      return;
    }
    if (event.type === 'statusChanged') {
      void this.patch({ status: event.status });
      return;
    }
    if (event.type === 'severityChanged') {
      void this.patch({ severity: event.severity });
      return;
    }
    if (event.type === 'assigneeChanged') {
      void this.patch({
        assigneeUserId: event.user?.userId ?? null,
        assigneeName: event.user?.name ?? null,
      });
      return;
    }
    if (event.type === 'commentSubmitted') {
      void this.postComment(state);
      return;
    }
    if (event.type === 'syncPressed') {
      void this.triggerSync(state);
      return;
    }
    if (event.type === 'deletePressed') {
      void this.remove(state);
    }
  }

  private async patch(fields: {
    status?: IncidentStatus;
    severity?: IncidentSeverity;
    assigneeUserId?: string | null;
    assigneeName?: string | null;
  }): Promise<void> {
    const current = this.incident.value();
    if (!current || this.state().busy) return;
    this.add({ type: 'busySet', busy: true, problem: null });
    try {
      await this.repo.update(current.id, { version: current.version, ...fields });
      this.incident.reload();
      this.add({ type: 'busySet', busy: false, problem: null });
    } catch (e) {
      this.add({
        type: 'busySet',
        busy: false,
        problem: incidentProblem(e, 'The incident could not be updated'),
      });
    }
  }

  private async postComment(state: IncidentDetailState): Promise<void> {
    const body = state.commentBody.trim();
    if (!body || state.busy || !state.incidentId) return;
    this.add({ type: 'busySet', busy: true, problem: null });
    try {
      await this.repo.addComment(state.incidentId, body);
      this.add({ type: 'commentCleared' });
      this.incident.reload();
    } catch (e) {
      this.add({
        type: 'busySet',
        busy: false,
        problem: incidentProblem(e, 'The comment could not be posted'),
      });
    }
  }

  private async triggerSync(state: IncidentDetailState): Promise<void> {
    if (!state.incidentId || state.syncing) return;
    this.add({ type: 'syncingSet', syncing: true, problem: null });
    try {
      await this.repo.sync(state.incidentId);
      this.incident.reload();
      this.add({ type: 'syncingSet', syncing: false, problem: null });
    } catch (e) {
      this.add({
        type: 'syncingSet',
        syncing: false,
        problem: incidentProblem(e, 'Sync with the external system failed'),
      });
    }
  }

  private async remove(state: IncidentDetailState): Promise<void> {
    if (!state.incidentId || state.busy) return;
    this.add({ type: 'busySet', busy: true, problem: null });
    try {
      await this.repo.delete(state.incidentId);
      void this.router.navigate(['/w', state.slug, 'incidents']);
    } catch (e) {
      this.add({
        type: 'busySet',
        busy: false,
        problem: incidentProblem(e, 'The incident could not be deleted'),
      });
    }
  }
}
