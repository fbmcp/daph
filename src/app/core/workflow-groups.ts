// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// Pure helpers for the user's named workflow groups (docs/features/workflow-groups.md). A group is a label for the
// view: picking it picks its workflows, and the URL keeps the workflow ids.

import { WorkflowGroup } from '../api/generated/models';

/** The most workflows a group holds (fbmcp-c's limit, the same as a dashboard's workflow set). */
export const MAX_GROUP_WORKFLOWS = 20;
/** The fewest workflows a group holds. */
export const MIN_GROUP_WORKFLOWS = 2;
/** The longest name. */
export const MAX_GROUP_NAME = 40;
/** The most groups a user keeps. */
export const MAX_GROUPS = 50;

/**
 * The groups as this page can show them: each group's workflows that exist, in the order of `all`. A group with none
 * left is dropped. A workflow that was removed stays saved in the group, in case it comes back.
 */
export function shownGroups(
  groups: readonly WorkflowGroup[],
  all: readonly string[],
): WorkflowGroup[] {
  return groups
    .map((g) => ({ name: g.name, workflows: all.filter((w) => g.workflows.includes(w)) }))
    .filter((g) => g.workflows.length > 0);
}

/** The group whose workflows are exactly the picked ones, for the picker's button. None for "all" (empty). */
export function matchingGroup(
  selected: readonly string[],
  groups: readonly WorkflowGroup[],
): WorkflowGroup | null {
  if (!selected.length) return null;
  const on = new Set(selected);
  return (
    groups.find((g) => g.workflows.length === on.size && g.workflows.every((w) => on.has(w))) ??
    null
  );
}

/** How many of a group's workflows are on: "all", "some" or "none". An empty pick means every workflow is on. */
export function groupState(
  group: WorkflowGroup,
  selected: readonly string[],
): 'all' | 'some' | 'none' {
  if (!selected.length) return 'all';
  const n = group.workflows.filter((w) => selected.includes(w)).length;
  return n === group.workflows.length ? 'all' : n ? 'some' : 'none';
}

/**
 * Turns a group's workflows on (when not all are on) or off (when they all are), like ticking each one. Every
 * workflow on is all workflows again (an empty list); turning the last ones off is too.
 */
export function toggleGroup(
  selected: readonly string[],
  all: readonly string[],
  group: WorkflowGroup,
): string[] {
  const on = new Set(selected.length ? selected : all);
  const allOn = group.workflows.every((w) => on.has(w));
  for (const w of group.workflows) {
    if (allOn) on.delete(w);
    else on.add(w);
  }
  if (!on.size || all.every((w) => on.has(w))) return [];
  return all.filter((w) => on.has(w));
}

/** Picks exactly the group's workflows; all workflows (empty) when the group holds every one. */
export function onlyGroup(all: readonly string[], group: WorkflowGroup): string[] {
  return all.every((w) => group.workflows.includes(w))
    ? []
    : all.filter((w) => group.workflows.includes(w));
}

/** Why a group cannot be saved as it is, or null. `except` is the name of the group being edited. */
export function groupProblem(
  groups: readonly WorkflowGroup[],
  name: string,
  workflows: readonly string[],
  except: string | null = null,
): string | null {
  const n = name.trim();
  if (!n) return 'Give the group a name.';
  if (n.length > MAX_GROUP_NAME) return `A name has at most ${MAX_GROUP_NAME} characters.`;
  const key = n.toLowerCase();
  if (groups.some((g) => g.name.toLowerCase() === key && g.name !== except))
    return 'Another group has this name.';
  if (workflows.length < MIN_GROUP_WORKFLOWS)
    return `Pick at least ${MIN_GROUP_WORKFLOWS} workflows for a group.`;
  if (workflows.length > MAX_GROUP_WORKFLOWS)
    return `A group has at most ${MAX_GROUP_WORKFLOWS} workflows.`;
  if (except === null && groups.length >= MAX_GROUPS)
    return `You have ${MAX_GROUPS} groups, the most allowed. Delete one first.`;
  return null;
}

/** Adds a group at the end, or replaces the one named `replacing` where it stands. */
export function putGroup(
  groups: readonly WorkflowGroup[],
  group: WorkflowGroup,
  replacing: string | null = null,
): WorkflowGroup[] {
  const g = { name: group.name.trim(), workflows: [...new Set(group.workflows)] };
  const i = replacing === null ? -1 : groups.findIndex((x) => x.name === replacing);
  return i < 0 ? [...groups, g] : groups.map((x, j) => (j === i ? g : x));
}

/** The groups without the one with this name. */
export function removeGroup(groups: readonly WorkflowGroup[], name: string): WorkflowGroup[] {
  return groups.filter((g) => g.name !== name);
}
