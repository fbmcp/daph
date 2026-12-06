// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import type { DashboardDto } from '../api/generated/models';
import { cleanFolder, folderNames, groupByFolder, MAX_FOLDER } from './folders';

const d = (id: string, folder?: string | null) => ({ id, title: id, folder }) as DashboardDto;

describe('cleanFolder', () => {
  it('trims and collapses spaces', () => {
    expect(cleanFolder('  NOC   Athens ')).toBe('NOC Athens');
  });
  it('is null for nothing', () => {
    for (const v of [null, undefined, '', '   ']) expect(cleanFolder(v)).toBeNull();
  });
  it('is cut to the longest name', () => {
    expect(cleanFolder('x'.repeat(100))).toHaveLength(MAX_FOLDER);
  });
});

describe('groupByFolder', () => {
  const list = [d('a'), d('b', 'Zeta'), d('c', 'alpha'), d('e', 'Zeta'), d('f', null)];
  it('puts loose dashboards first, then folders A to Z', () => {
    const g = groupByFolder(list);
    expect(g.map((x) => x.folder)).toEqual([null, 'alpha', 'Zeta']);
    expect(g[0].items.map((x) => x.id)).toEqual(['a', 'f']);
    expect(g[2].items.map((x) => x.id)).toEqual(['b', 'e']);
  });
  it('has no loose group when every dashboard is filed', () => {
    expect(groupByFolder([d('a', 'X')]).map((x) => x.folder)).toEqual(['X']);
  });
  it('lists folder names', () => {
    expect(folderNames(list)).toEqual(['alpha', 'Zeta']);
  });
});
