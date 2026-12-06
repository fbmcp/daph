// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { DashboardDto } from '../api/generated/models';

/** Longest folder name fbmcp-c keeps. */
export const MAX_FOLDER = 40;

/** A folder name as it is stored: trimmed, spaces collapsed; null for none. */
export function cleanFolder(name: string | null | undefined): string | null {
  const v = (name ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_FOLDER).trim();
  return v === '' ? null : v;
}

export interface FolderGroup {
  /** null: dashboards in no folder. */
  folder: string | null;
  items: DashboardDto[];
}

/** Dashboards by folder: those in no folder first, then the folders A to Z, each in the list's order. */
export function groupByFolder(list: readonly DashboardDto[]): FolderGroup[] {
  const loose: DashboardDto[] = [];
  const named = new Map<string, DashboardDto[]>();
  for (const d of list) {
    const f = cleanFolder(d.folder);
    if (f === null) loose.push(d);
    else named.set(f, [...(named.get(f) ?? []), d]);
  }
  const groups: FolderGroup[] = [...named.entries()]
    .sort(([a], [b]) => a.localeCompare(b, undefined, { sensitivity: 'base' }))
    .map(([folder, items]) => ({ folder, items }));
  return loose.length > 0 ? [{ folder: null, items: loose }, ...groups] : groups;
}

/** The folders in use, A to Z. */
export function folderNames(list: readonly DashboardDto[]): string[] {
  return groupByFolder(list)
    .map((g) => g.folder)
    .filter((f): f is string => f !== null);
}
