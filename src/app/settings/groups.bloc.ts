// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import {
  GroupDraft,
  groupChanges,
  groupProblem,
  groupRemoval,
  SharedGroup,
  sharedGroups,
} from '../core/shared-groups';
import { httpStatus, problemText } from '../data/problem';
import { WorkflowsRepository } from '../data/workflows.repository';

export interface GroupsState {
  draft: GroupDraft | null;
  problem: string | null;
  saving: boolean;
  message: { kind: 'ok' | 'error'; text: string } | null;
}

export type GroupsEvent =
  | { type: 'draftOpened'; group: SharedGroup | null }
  | { type: 'draftClosed' }
  | { type: 'nameTyped'; name: string }
  | { type: 'workflowToggled'; id: string; checked: boolean }
  | { type: 'savePressed' }
  | { type: 'deleteConfirmed'; group: SharedGroup }
  | { type: 'refused'; problem: string }
  | { type: 'writing' }
  | { type: 'written'; ok: boolean; text: string };

@Injectable()
export class GroupsBloc extends Bloc<GroupsEvent, GroupsState> {
  private readonly repo = inject(WorkflowsRepository);

  readonly list = resource({ loader: () => this.repo.workflows(true) });
  readonly workflows = computed(() => this.list.value() ?? []);
  readonly groups = computed(() => sharedGroups(this.workflows()));

  constructor() {
    super({ draft: null, problem: null, saving: false, message: null });
  }

  protected reduce(state: GroupsState, event: GroupsEvent): GroupsState {
    const draft = state.draft;
    switch (event.type) {
      case 'draftOpened': {
        const g = event.group;
        const opened = g
          ? { original: g.name, name: g.name, workflows: [...g.workflows] }
          : { original: null, name: '', workflows: [] };
        return { ...state, draft: opened, problem: null, message: null };
      }
      case 'draftClosed':
        return { ...state, draft: null, problem: null };
      case 'nameTyped':
        return draft ? { ...state, draft: { ...draft, name: event.name } } : state;
      case 'workflowToggled': {
        if (!draft) return state;
        const set = new Set(draft.workflows);
        if (event.checked) set.add(event.id);
        else set.delete(event.id);
        return { ...state, draft: { ...draft, workflows: [...set] } };
      }
      case 'savePressed':
      case 'deleteConfirmed':
        return state;
      case 'refused':
        return { ...state, problem: event.problem };
      case 'writing':
        return { ...state, saving: true, problem: null, message: null };
      case 'written':
        return {
          ...state,
          draft: event.ok ? null : state.draft,
          saving: false,
          message: { kind: event.ok ? 'ok' : 'error', text: event.text },
        };
    }
  }

  protected override handle(event: GroupsEvent, state: GroupsState): void {
    if (event.type === 'savePressed') this.save(state.draft);
    else if (event.type === 'deleteConfirmed') {
      const { name } = event.group;
      void this.write(groupRemoval(this.workflows(), name), `Group “${name}” deleted.`);
    }
  }

  private save(d: GroupDraft | null): void {
    if (!d) return;
    const name = d.name.trim();
    const problem = groupProblem(this.groups(), name, d.workflows, d.original);
    if (problem) return this.add({ type: 'refused', problem });
    const changes = groupChanges(this.workflows(), { ...d, name });
    if (!changes.size) return this.add({ type: 'draftClosed' });
    void this.write(changes, d.original ? `Group “${name}” saved.` : `Group “${name}” created.`);
  }

  private async write(changes: Map<string, string | null>, done: string): Promise<void> {
    this.add({ type: 'writing' });
    let saved = 0;
    const errors: string[] = [];
    for (const [id, group] of changes) {
      try {
        await this.repo.setGroup(id, group);
        saved++;
      } catch (e) {
        errors.push(`${id}: ${errorText(e)}`);
      }
    }
    this.list.reload();
    const ok = errors.length === 0;
    const text = ok
      ? `${done} ${saved} workflows updated.`
      : `${saved} of ${changes.size} workflows saved. ${errors.join('; ')}`;
    this.add({ type: 'written', ok, text });
  }
}

function errorText(e: unknown): string {
  const status = httpStatus(e);
  if (status === 403) return 'your role cannot change workflows';
  if (status === 412) return 'changed meanwhile; reload and try again';
  if (status === 400) return 'refused: ' + problemText(e);
  return 'could not save';
}
