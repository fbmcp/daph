// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import type { WorkflowDto } from '../api/generated/models';
import {
  groupChanges,
  groupProblem,
  groupRemoval,
  sharedGroups,
  workflowGroup,
} from './shared-groups';

function wf(id: string, group?: string | null): WorkflowDto {
  return {
    id,
    description: null,
    latestRevision: 1,
    updatedAt: '2026-12-01T00:00:00Z',
    dataset: group === undefined ? null : { group },
  } as unknown as WorkflowDto;
}

describe('shared-groups', () => {
  it('reads a trimmed group label, or null', () => {
    expect(workflowGroup(wf('a', '  Ops  '))).toBe('Ops');
    expect(workflowGroup(wf('b', ''))).toBeNull();
    expect(workflowGroup(wf('c', null))).toBeNull();
    expect(workflowGroup(wf('d'))).toBeNull();
  });

  it('collects the workflows of each group, sorted', () => {
    const groups = sharedGroups([wf('z', 'Ops'), wf('a', 'Ops'), wf('b', 'Hardware'), wf('c')]);
    expect(groups).toEqual([
      { name: 'Hardware', workflows: ['b'] },
      { name: 'Ops', workflows: ['a', 'z'] },
    ]);
  });

  it('refuses an empty, too long, duplicate or memberless draft', () => {
    const groups = [{ name: 'Ops', workflows: ['a'] }];
    expect(groupProblem(groups, '  ', ['a'])).toBe('Give the group a name.');
    expect(groupProblem(groups, 'x'.repeat(65), ['a'])).toContain('at most 64');
    expect(groupProblem(groups, 'ops', ['a'])).toBe('Another group has this name.');
    expect(groupProblem(groups, 'Ops', ['a'], 'Ops')).toBeNull();
    expect(groupProblem(groups, 'New', [])).toBe('Pick at least one workflow.');
  });

  it('renames a group and moves workflows without touching unchanged ones', () => {
    const all = [wf('a', 'Ops'), wf('b', 'Ops'), wf('c', 'Hardware'), wf('d')];
    const changes = groupChanges(all, {
      original: 'Ops',
      name: 'Operations',
      workflows: ['a', 'c'],
    });
    expect([...changes]).toEqual([
      ['a', 'Operations'],
      ['b', null],
      ['c', 'Operations'],
    ]);
  });

  it('creates a group without changing workflows that already have that name', () => {
    const all = [wf('a'), wf('b')];
    expect([...groupChanges(all, { original: null, name: 'Ops', workflows: ['a', 'b'] })]).toEqual([
      ['a', 'Ops'],
      ['b', 'Ops'],
    ]);
    expect([
      ...groupChanges([wf('a', 'Ops')], { original: 'Ops', name: 'Ops', workflows: ['a'] }),
    ]).toEqual([]);
  });

  it('deletes a group by ungrouping its members', () => {
    const all = [wf('a', 'Ops'), wf('b', 'Hardware'), wf('c', 'Ops')];
    expect([...groupRemoval(all, 'Ops')]).toEqual([
      ['a', null],
      ['c', null],
    ]);
  });
});
