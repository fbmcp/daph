// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpClient } from '@angular/common/http';
import { computed, inject, Injectable, resource } from '@angular/core';
import { Router } from '@angular/router';
import { Bloc } from '../core/bloc/bloc';
import { DataClock } from '../core/data-clock';
import { Access } from '../core/access';
import { incidentProblem, IncidentsRepository } from '../data/incidents.repository';
import type {
  IncidentEvidence,
  IncidentEvidenceInput,
  IncidentSeverity,
  IncidentStatus,
} from '../data/models/incidents';
import type { Row } from '../data/models/records';
import type { User } from '../data/models/session';
import { UsersRepository } from '../data/users.repository';
import type { WorkspaceDef } from '../workspaces/shared/workspace-resolver';
import { buildDeepLinkQuery, resolveEvidenceScope, type EvidenceScope } from './incidents-model';

export interface IncidentDetailState {
  workspace: WorkspaceDef | null;
  slug: string;
  incidentId: string;
  commentBody: string;
  userQuery: string;
  userResults: User[];
  pickerOpen: boolean;
  selectedEvidenceId: string | null;
  eventsOpen: boolean;
  openRowId: string | null;
  busy: boolean;
  syncing: boolean;
  problem: string | null;
}

export type IncidentDetailEvent =
  | { type: 'opened'; workspace: WorkspaceDef; incidentId: string }
  | { type: 'statusChanged'; status: IncidentStatus }
  | { type: 'severityChanged'; severity: IncidentSeverity }
  | { type: 'userQueryTyped'; value: string }
  | { type: 'usersLoaded'; users: User[] }
  | { type: 'assigneeChanged'; user: User | null }
  | { type: 'commentTyped'; value: string }
  | { type: 'commentSubmitted' }
  | { type: 'pickerToggled'; open?: boolean }
  | { type: 'evidenceAdded'; evidence: IncidentEvidenceInput }
  | { type: 'evidenceRemoved'; evidenceId: string }
  | { type: 'evidenceSelected'; evidenceId: string }
  | { type: 'eventsToggled' }
  | { type: 'rowOpened'; rowId: string }
  | { type: 'rowClosed' }
  | { type: 'rowPinned'; row: Row }
  | { type: 'syncPressed' }
  | { type: 'deletePressed' }
  | { type: 'busySet'; busy: boolean; problem?: string | null }
  | { type: 'syncingSet'; syncing: boolean; problem?: string | null }
  | { type: 'commentCleared' };

@Injectable()
export class IncidentDetailBloc extends Bloc<IncidentDetailEvent, IncidentDetailState> {
  private readonly repo = inject(IncidentsRepository);
  private readonly users = inject(UsersRepository);
  private readonly access = inject(Access);
  private readonly router = inject(Router);
  private readonly clock = inject(DataClock);
  readonly hasTelemetry = !!inject(HttpClient, { optional: true });

  readonly canEdit = computed(() => this.access.may('operations.manage'));
  readonly canDelete = computed(() => this.access.may('alerting.manage'));

  readonly incident = resource({
    params: () => this.state().incidentId || undefined,
    loader: ({ params }) => this.repo.get(params),
  });

  /** The currently selected linked evidence item (defaults to the first one). */
  readonly activeEvidence = computed((): IncidentEvidence | null => {
    const list = this.incident.value()?.evidence ?? [];
    if (!list.length) return null;
    const picked = this.state().selectedEvidenceId;
    return (picked ? list.find((e) => e.id === picked) : null) ?? list[0]!;
  });

  /** Resolved `fbmcp-c` query scope for `activeEvidence`, used to render live matching events. */
  readonly activeScope = computed((): EvidenceScope | null => {
    const ev = this.activeEvidence();
    if (!ev) return null;
    const fallbackWorkflows = this.state().workspace?.workflows.map((w) => w.dto.id) ?? [];
    return resolveEvidenceScope(ev, fallbackWorkflows, this.clock.at());
  });

  constructor() {
    super({
      workspace: null,
      slug: '',
      incidentId: '',
      commentBody: '',
      userQuery: '',
      userResults: [],
      pickerOpen: false,
      selectedEvidenceId: null,
      eventsOpen: true,
      openRowId: null,
      busy: false,
      syncing: false,
      problem: null,
    });
  }

  protected reduce(state: IncidentDetailState, event: IncidentDetailEvent): IncidentDetailState {
    switch (event.type) {
      case 'opened':
        if (state.slug === event.workspace.slug && state.incidentId === event.incidentId) {
          return { ...state, workspace: event.workspace };
        }
        return {
          ...state,
          workspace: event.workspace,
          slug: event.workspace.slug,
          incidentId: event.incidentId,
          problem: null,
          userQuery: '',
          userResults: [],
          pickerOpen: false,
          selectedEvidenceId: null,
          eventsOpen: true,
          openRowId: null,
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
      case 'pickerToggled':
        return { ...state, pickerOpen: event.open ?? !state.pickerOpen, problem: null };
      case 'evidenceSelected':
        return { ...state, selectedEvidenceId: event.evidenceId, eventsOpen: true };
      case 'eventsToggled':
        return { ...state, eventsOpen: !state.eventsOpen };
      case 'rowOpened':
        return { ...state, openRowId: event.rowId };
      case 'rowClosed':
        return { ...state, openRowId: null };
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
    if (event.type === 'evidenceAdded') {
      void this.attachEvidence(state, event.evidence);
      return;
    }
    if (event.type === 'evidenceRemoved') {
      void this.removeEvidence(state, event.evidenceId);
      return;
    }
    if (event.type === 'rowPinned') {
      const r = event.row;
      const snippet = (r.raw || '').slice(0, 120);
      void this.attachEvidence(state, {
        kind: 'record',
        workflowId: r.workflow,
        entity: r.terminal ?? null,
        recordId: String(r.id),
        timeFrom: r.ts ?? null,
        summary: snippet || `Event #${r.id}`,
        deepLinkQuery: buildDeepLinkQuery({
          workflows: r.workflow ? [r.workflow] : [],
          entity: r.terminal ?? undefined,
          row: String(r.id),
        }),
      });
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

  private async attachEvidence(
    state: IncidentDetailState,
    evidence: IncidentEvidenceInput,
  ): Promise<void> {
    if (!state.incidentId || state.busy) return;
    this.add({ type: 'busySet', busy: true, problem: null });
    try {
      const created = await this.repo.addEvidence(state.incidentId, evidence);
      this.add({ type: 'pickerToggled', open: false });
      this.add({ type: 'evidenceSelected', evidenceId: created.id });
      this.incident.reload();
      this.add({ type: 'busySet', busy: false, problem: null });
    } catch (e) {
      this.add({
        type: 'busySet',
        busy: false,
        problem: incidentProblem(e, 'The event scope could not be linked'),
      });
    }
  }

  private async removeEvidence(state: IncidentDetailState, evidenceId: string): Promise<void> {
    if (!state.incidentId || state.busy) return;
    this.add({ type: 'busySet', busy: true, problem: null });
    try {
      await this.repo.deleteEvidence(state.incidentId, evidenceId);
      this.incident.reload();
      this.add({ type: 'busySet', busy: false, problem: null });
    } catch (e) {
      this.add({
        type: 'busySet',
        busy: false,
        problem: incidentProblem(e, 'The linked evidence could not be removed'),
      });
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
