// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable } from '@angular/core';
import { Subject } from 'rxjs';
import type { WorkflowGroup } from '../data/models/workflows';
import { Bloc } from '../core/bloc/bloc';
import { WorkflowGroupStore } from '../core/workflow-group-store';
import {
  groupProblem,
  MAX_GROUP_WORKFLOWS,
  matchingGroup,
  MIN_GROUP_WORKFLOWS,
  onlyGroup,
  putGroup,
  removeGroup,
  shownGroups,
  toggleGroup,
} from '../core/workflow-groups';

/**
 * Turns one workflow on or off. "All" (an empty list) counts as every workflow on, so turning one off from there
 * keeps the others. Turning off the last one, or turning on the last missing one, is all workflows again.
 */
export function togglePick(
  selected: readonly string[],
  all: readonly string[],
  id: string,
): string[] {
  const on = new Set(selected.length ? selected : all);
  if (on.has(id)) on.delete(id);
  else on.add(id);
  if (!on.size || all.every((w) => on.has(w))) return [];
  return all.filter((w) => on.has(w));
}

export interface PickerState {
  /** Every workflow there is. */
  workflows: readonly string[];
  /** The picked ones; empty for all. The page owns them. */
  selected: readonly string[];
  open: boolean;
  query: string;
  /** The "Save as group" form is open. */
  naming: boolean;
  /** The name of the group being renamed or deleted. */
  editing: string | null;
  draft: string;
  replace: boolean;
  problem: string | null;
}

export type PickerEvent =
  | { type: 'inputsChanged'; workflows: readonly string[]; selected: readonly string[] }
  | { type: 'buttonPressed' }
  | { type: 'closed' }
  | { type: 'queryTyped'; query: string }
  | { type: 'draftTyped'; draft: string }
  | { type: 'replaceSet'; replace: boolean }
  | { type: 'newStarted' }
  | { type: 'editStarted'; group: string }
  | { type: 'cancelled' }
  | { type: 'refused'; problem: string | null }
  | { type: 'newSaved' }
  | { type: 'editSaved'; group: WorkflowGroup }
  | { type: 'removePressed'; group: string }
  | { type: 'groupToggled'; group: WorkflowGroup }
  | { type: 'groupOnlyPicked'; group: WorkflowGroup }
  | { type: 'workflowToggled'; id: string }
  | { type: 'onlyPicked'; id: string }
  | { type: 'picked'; workflows: string[] };

const NO_FORM = { naming: false, editing: null, draft: '', replace: false, problem: null };

/** The picker's menu. The picked workflows are the page's: every new choice goes out on `changes`. */
@Injectable()
export class WorkflowPickerBloc extends Bloc<PickerEvent, PickerState> {
  private readonly groupStore = inject(WorkflowGroupStore);

  readonly changes = new Subject<string[]>();
  readonly saving = this.groupStore.saving;
  readonly loadError = this.groupStore.error;

  private readonly workflows = computed(() => this.state().workflows);
  private readonly selected = computed(() => this.state().selected);
  private readonly query = computed(() => this.state().query.trim().toLowerCase());

  /** The user's groups, with only the workflows this page knows. */
  private readonly known = computed(() => shownGroups(this.groupStore.groups(), this.workflows()));
  readonly matched = computed(() => matchingGroup(this.selected(), this.known()));
  readonly shown = computed(() => {
    const q = this.query();
    return q ? this.workflows().filter((w) => w.toLowerCase().includes(q)) : this.workflows();
  });
  readonly groups = computed(() => {
    const q = this.query();
    return q ? this.known().filter((g) => g.name.toLowerCase().includes(q)) : this.known();
  });
  /** The picked workflows can become a new group: 2-20 of them, and no group is exactly them. */
  readonly canSave = computed(() => {
    const n = this.selected().length;
    return n >= MIN_GROUP_WORKFLOWS && n <= MAX_GROUP_WORKFLOWS && !this.matched();
  });

  constructor() {
    super({ workflows: [], selected: [], open: false, query: '', ...NO_FORM });
    void this.groupStore.load();
  }

  protected reduce(state: PickerState, event: PickerEvent): PickerState {
    switch (event.type) {
      case 'inputsChanged':
        return { ...state, workflows: event.workflows, selected: event.selected };
      case 'buttonPressed':
        return { ...state, open: !state.open };
      case 'closed':
        // Drops a half-written group name too.
        return { ...state, ...NO_FORM, open: false };
      case 'queryTyped':
        return { ...state, query: event.query };
      case 'draftTyped':
        return { ...state, draft: event.draft };
      case 'replaceSet':
        return { ...state, replace: event.replace };
      case 'newStarted':
        return { ...state, ...NO_FORM, naming: true };
      case 'editStarted':
        return { ...state, ...NO_FORM, editing: event.group, draft: event.group };
      case 'cancelled':
        return { ...state, ...NO_FORM };
      case 'refused':
        return { ...state, problem: event.problem };
      case 'newSaved':
      case 'editSaved':
      case 'removePressed':
        return state.problem === null ? state : { ...state, problem: null };
      case 'groupOnlyPicked':
      case 'onlyPicked':
        return { ...state, open: false };
      case 'groupToggled':
      case 'workflowToggled':
      case 'picked':
        return state;
    }
  }

  protected override handle(event: PickerEvent, state: PickerState): void {
    const { selected, workflows } = state;
    switch (event.type) {
      case 'groupToggled':
        this.changes.next(toggleGroup(selected, workflows, event.group));
        break;
      case 'groupOnlyPicked':
        this.changes.next(onlyGroup(workflows, event.group));
        break;
      case 'workflowToggled':
        this.changes.next(togglePick(selected, workflows, event.id));
        break;
      case 'onlyPicked':
        this.changes.next(workflows.length === 1 ? [] : [event.id]);
        break;
      case 'picked':
        this.changes.next(event.workflows);
        break;
      case 'newSaved':
        this.saveNew(state);
        break;
      case 'editSaved':
        this.saveEdit(state, event.group);
        break;
      case 'removePressed':
        void this.commit((list) => removeGroup(list, event.group));
        break;
    }
  }

  private saveNew(state: PickerState): void {
    const group = { name: state.draft.trim(), workflows: [...state.selected] };
    const problem = groupProblem(this.groupStore.groups(), group.name, group.workflows);
    if (problem) return this.add({ type: 'refused', problem });
    void this.commit((list) => putGroup(list, group));
  }

  private saveEdit(state: PickerState, shown: WorkflowGroup): void {
    // The saved group, not the one shown: it may also hold workflows this page does not know.
    const saved = this.groupStore.groups().find((x) => x.name === shown.name) ?? shown;
    const workflows = state.replace ? [...state.selected] : saved.workflows;
    const group = { name: state.draft.trim(), workflows };
    const problem = groupProblem(this.groupStore.groups(), group.name, workflows, shown.name);
    if (problem) return this.add({ type: 'refused', problem });
    void this.commit((list) => putGroup(list, group, shown.name));
  }

  private async commit(change: (groups: WorkflowGroup[]) => WorkflowGroup[]): Promise<void> {
    if (await this.groupStore.save(change)) this.add({ type: 'cancelled' });
    else this.add({ type: 'refused', problem: this.groupStore.error() });
  }
}
