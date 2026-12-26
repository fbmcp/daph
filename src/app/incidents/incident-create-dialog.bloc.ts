// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Router } from '@angular/router';
import { Bloc } from '../core/bloc/bloc';
import { incidentProblem, IncidentsRepository } from '../data/incidents.repository';
import type {
  EntityIncidentBadge,
  IncidentEvidenceInput,
  IncidentSeverity,
} from '../data/models/incidents';
import type { User } from '../data/models/session';
import { UsersRepository } from '../data/users.repository';
import type { IncidentCreateDraft } from './incident-creator';
import { IncidentCreator } from './incident-creator';
import { evidenceKey, validateIncidentDraft } from './incidents-model';

export interface CreateIncidentState {
  workspaceSlug: string;
  title: string;
  description: string;
  severity: IncidentSeverity;
  assigneeUserId: string | null;
  assigneeName: string | null;
  userQuery: string;
  userResults: User[];
  syncToBridge: boolean;
  evidence: IncidentEvidenceInput[];
  pickerOpen: boolean;
  saving: boolean;
  problem: string | null;
}

export type CreateIncidentEvent =
  | { type: 'initialized'; draft: IncidentCreateDraft }
  | { type: 'titleChanged'; value: string }
  | { type: 'descriptionChanged'; value: string }
  | { type: 'severityChanged'; value: IncidentSeverity }
  | { type: 'syncToggled'; value: boolean }
  | { type: 'pickerToggled'; open?: boolean }
  | { type: 'evidenceAdded'; evidence: IncidentEvidenceInput }
  | { type: 'evidenceRemoved'; index: number }
  | { type: 'existingIncidentOpened'; incidentId: string }
  | { type: 'userQueryTyped'; value: string }
  | { type: 'usersLoaded'; users: User[] }
  | { type: 'assigneePicked'; user: User | null }
  | { type: 'submitted' }
  | { type: 'saveStarted' }
  | { type: 'saveFailed'; problem: string }
  | { type: 'cancelled' };

function emptyState(): CreateIncidentState {
  return {
    workspaceSlug: '',
    title: '',
    description: '',
    severity: 'high',
    assigneeUserId: null,
    assigneeName: null,
    userQuery: '',
    userResults: [],
    syncToBridge: true,
    evidence: [],
    pickerOpen: false,
    saving: false,
    problem: null,
  };
}

@Injectable()
export class IncidentCreateDialogBloc extends Bloc<CreateIncidentEvent, CreateIncidentState> {
  private readonly repo = inject(IncidentsRepository);
  private readonly users = inject(UsersRepository);
  private readonly creator = inject(IncidentCreator);
  private readonly router = inject(Router);

  readonly config = resource({
    params: () => this.state().workspaceSlug || undefined,
    loader: ({ params }) => this.repo.config(params).catch(() => null),
  });

  readonly summary = resource({
    params: () => this.state().workspaceSlug || undefined,
    loader: ({ params }) => this.repo.summary(params).catch(() => null),
  });

  /** Existing open incidents that already cover one of the attached entities (prevents duplicates). */
  readonly overlappingIncidents = computed((): EntityIncidentBadge[] => {
    const active = this.summary.value()?.activeByEntity ?? [];
    if (!active.length) return [];
    const entities = new Set(
      this.state()
        .evidence.map((e) => e.entity?.trim())
        .filter((v): v is string => !!v),
    );
    if (!entities.size) return [];
    const seen = new Set<string>();
    const matches: EntityIncidentBadge[] = [];
    for (const b of active) {
      if (entities.has(b.entity) && !seen.has(b.incidentId)) {
        seen.add(b.incidentId);
        matches.push(b);
      }
    }
    return matches;
  });

  constructor() {
    super(emptyState());
  }

  protected reduce(state: CreateIncidentState, event: CreateIncidentEvent): CreateIncidentState {
    switch (event.type) {
      case 'initialized': {
        const evidence = event.draft.evidence ? [...event.draft.evidence] : [];
        return {
          ...emptyState(),
          workspaceSlug: event.draft.workspaceSlug,
          title: event.draft.title ?? '',
          description: event.draft.description ?? '',
          severity: event.draft.severity ?? 'high',
          evidence,
          pickerOpen: evidence.length === 0,
        };
      }
      case 'titleChanged':
        return { ...state, title: event.value, problem: null };
      case 'descriptionChanged':
        return { ...state, description: event.value };
      case 'severityChanged':
        return { ...state, severity: event.value };
      case 'syncToggled':
        return { ...state, syncToBridge: event.value };
      case 'pickerToggled':
        return { ...state, pickerOpen: event.open ?? !state.pickerOpen };
      case 'evidenceAdded': {
        const key = evidenceKey(event.evidence);
        if (state.evidence.some((e) => evidenceKey(e) === key)) {
          return { ...state, pickerOpen: false };
        }
        return {
          ...state,
          evidence: [...state.evidence, event.evidence],
          title: state.title.trim() ? state.title : event.evidence.summary,
          pickerOpen: false,
        };
      }
      case 'evidenceRemoved':
        return {
          ...state,
          evidence: state.evidence.filter((_, i) => i !== event.index),
        };
      case 'userQueryTyped':
        return { ...state, userQuery: event.value };
      case 'usersLoaded':
        return { ...state, userResults: event.users };
      case 'assigneePicked':
        return {
          ...state,
          assigneeUserId: event.user?.userId ?? null,
          assigneeName: event.user?.name ?? null,
          userQuery: '',
          userResults: [],
        };
      case 'saveStarted':
        return { ...state, saving: true, problem: null };
      case 'saveFailed':
        return { ...state, saving: false, problem: event.problem };
      default:
        return state;
    }
  }

  protected override handle(event: CreateIncidentEvent, state: CreateIncidentState): void {
    if (event.type === 'cancelled') {
      this.creator.close();
      return;
    }
    if (event.type === 'existingIncidentOpened') {
      this.creator.close();
      void this.router.navigate(['/w', state.workspaceSlug, 'incidents', event.incidentId]);
      return;
    }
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
    if (event.type === 'submitted') {
      void this.submit(state);
    }
  }

  private async submit(state: CreateIncidentState): Promise<void> {
    if (state.saving) return;
    const problem = validateIncidentDraft(state.title);
    if (problem) {
      this.add({ type: 'saveFailed', problem });
      return;
    }
    this.add({ type: 'saveStarted' });
    try {
      const cfg = this.config.value();
      const created = await this.repo.create({
        workspaceSlug: state.workspaceSlug,
        title: state.title.trim(),
        description: state.description.trim(),
        severity: state.severity,
        assigneeUserId: state.assigneeUserId,
        assigneeName: state.assigneeName,
        syncToBridge: cfg?.mode === 'bridged' ? state.syncToBridge : false,
        evidence: state.evidence,
      });
      this.creator.close();
      void this.router.navigate(['/w', state.workspaceSlug, 'incidents', created.id]);
    } catch (e) {
      this.add({
        type: 'saveFailed',
        problem: incidentProblem(e, 'The incident could not be created'),
      });
    }
  }
}
