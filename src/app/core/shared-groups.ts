// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// Pure helpers for shared workflow groups: the `dataset.group` label on each workflow. A group is a filter on the
// dashboards, not a workspace; the workflow config is the source of truth (docs/features/dashboards.md).

import type { WorkflowDto } from '../api/generated/models';
import { datasetOf } from './dataset';

/** A shared group with its workflows, sorted by name. */
export interface SharedGroup {
  name: string;
  workflows: string[];
}

/** The longest group name the workflow schema accepts. */
export const MAX_SHARED_GROUP_NAME = 64;

/** A workflow's group label, trimmed; null when it has none. */
export function workflowGroup(w: { dataset?: unknown }): string | null {
  const g = datasetOf(w as never).group;
  return typeof g === 'string' && g.trim() ? g.trim() : null;
}

/** Every shared group a workflow list defines, with the workflows in each. Workflows without a group are left out. */
export function sharedGroups(workflows: readonly WorkflowDto[]): SharedGroup[] {
  const byName = new Map<string, string[]>();
  for (const w of workflows) {
    const name = workflowGroup(w);
    if (!name) continue;
    const ids = byName.get(name);
    if (ids) ids.push(w.id);
    else byName.set(name, [w.id]);
  }
  return [...byName.entries()]
    .map(([name, ids]) => ({ name, workflows: [...ids].sort((a, b) => a.localeCompare(b)) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * Why a group draft cannot be saved, or null. `except` is the name of the group being edited, so a rename that only
 * changes case stays valid.
 */
export function groupProblem(
  groups: readonly SharedGroup[],
  name: string,
  workflows: readonly string[],
  except: string | null = null,
): string | null {
  const n = name.trim();
  if (!n) return 'Give the group a name.';
  if (n.length > MAX_SHARED_GROUP_NAME)
    return `A name has at most ${MAX_SHARED_GROUP_NAME} characters.`;
  if (groups.some((g) => g.name.toLowerCase() === n.toLowerCase() && g.name !== except))
    return 'Another group has this name.';
  if (!workflows.length) return 'Pick at least one workflow.';
  return null;
}

/** The group a user is editing: `original` is the saved name, or null for a new group. */
export interface GroupDraft {
  original: string | null;
  name: string;
  workflows: readonly string[];
}

/**
 * The workflows whose `dataset.group` changes when the draft is saved, and their new value. Editing a group unnamed
 * the members the draft dropped; adding a workflow that was in another group moves it.
 */
export function groupChanges(
  all: readonly WorkflowDto[],
  draft: GroupDraft,
): Map<string, string | null> {
  const current = new Map(all.map((w) => [w.id, workflowGroup(w)]));
  const target = new Map(current);
  if (draft.original !== null) {
    for (const [id, name] of current) if (name === draft.original) target.set(id, null);
  }
  const name = draft.name.trim();
  for (const id of new Set(draft.workflows)) {
    if (current.has(id)) target.set(id, name);
  }
  return new Map([...target].filter(([id, name]) => current.get(id) !== name));
}

/** The changes that delete a group: every member becomes ungrouped. */
export function groupRemoval(
  all: readonly WorkflowDto[],
  name: string,
): Map<string, string | null> {
  return new Map(all.filter((w) => workflowGroup(w) === name).map((w) => [w.id, null] as const));
}
