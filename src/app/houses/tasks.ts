// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// What the Tasks page says, as pure functions over fbmcp-crud's answers.

import type { MaintenanceTask } from '../data/models/houses';
import { FieldSpec } from './fields';
import { addDays } from './words';

/** How far back the page lists what was done. */
export const DONE_DAYS = 30;

export interface TaskGroup {
  id: 'overdue' | 'week' | 'later' | 'done';
  title: string;
  tasks: MaintenanceTask[];
}

const isDone = (t: MaintenanceTask): boolean => t.status === 'done';

/** The tasks by when they are due, without the empty groups; what was done comes last, the latest first. */
export function taskGroups(tasks: readonly MaintenanceTask[], today: string): TaskGroup[] {
  const open = tasks
    .filter((t) => !isDone(t))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.title.localeCompare(b.title));
  const week = addDays(today, 7);
  const groups: TaskGroup[] = [
    { id: 'overdue', title: 'Overdue', tasks: open.filter((t) => t.dueDate < today) },
    {
      id: 'week',
      title: 'Next 7 days',
      tasks: open.filter((t) => t.dueDate >= today && t.dueDate < week),
    },
    { id: 'later', title: 'Later', tasks: open.filter((t) => t.dueDate >= week) },
    {
      id: 'done',
      title: `Done in the last ${DONE_DAYS} days`,
      tasks: tasks
        .filter(isDone)
        .sort((a, b) => (b.completedOn ?? '').localeCompare(a.completedOn ?? '')),
    },
  ];
  return groups.filter((g) => g.tasks.length);
}

/** The page's first sentence. */
export function tasksVerdict(groups: readonly TaskGroup[]): string {
  const n = (id: TaskGroup['id']): number => groups.find((g) => g.id === id)?.tasks.length ?? 0;
  const are = (count: number): string => `${count} ${count === 1 ? 'task is' : 'tasks are'}`;
  const overdue = n('overdue');
  const week = n('week');
  if (overdue && week) return `${are(overdue)} overdue and ${week} more due in the next 7 days.`;
  if (overdue) return `${are(overdue)} overdue.`;
  if (week) return `${are(week)} due in the next 7 days.`;
  return n('later') ? 'Nothing is due in the next 7 days.' : 'There is nothing to do.';
}

/** Which house a new record is for: the first field of its form on a page of all houses. */
export function houseField(
  houses: readonly { id: string; name: string; currency?: string }[],
  withCurrency = false,
): FieldSpec {
  return {
    key: 'house',
    label: 'House',
    type: 'select',
    wide: true,
    options: houses.map((h) => h.id),
    names: Object.fromEntries(
      houses.map((h) => [h.id, withCurrency ? `${h.name} (${h.currency})` : h.name]),
    ),
  };
}

/** The house a new record starts with: the only one, or none picked yet. */
export const firstHouse = (houses: readonly { id: string }[]): string =>
  houses.length === 1 ? houses[0]!.id : '';
