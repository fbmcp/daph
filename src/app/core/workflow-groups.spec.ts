// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { pickerLabel } from '../workflow-picker/workflow-picker';
import {
  groupProblem,
  groupState,
  matchingGroup,
  onlyGroup,
  putGroup,
  removeGroup,
  shownGroups,
  toggleGroup,
} from './workflow-groups';

const all = ['a', 'b', 'c', 'd'];
const hw = { name: 'Hardware errors', workflows: ['a', 'b'] };

describe('shownGroups', () => {
  it('keeps the known workflows in configured order and drops empty groups', () => {
    const groups = [
      { name: 'Mixed', workflows: ['c', 'gone', 'a'] },
      { name: 'Gone', workflows: ['x', 'y'] },
    ];
    expect(shownGroups(groups, all)).toEqual([{ name: 'Mixed', workflows: ['a', 'c'] }]);
  });
});

describe('matchingGroup', () => {
  it('finds the group that is exactly the pick, in any order', () => {
    expect(matchingGroup(['b', 'a'], [hw])).toBe(hw);
    expect(matchingGroup(['a'], [hw])).toBeNull();
    expect(matchingGroup(['a', 'b', 'c'], [hw])).toBeNull();
  });
  it('never matches all workflows', () => {
    expect(matchingGroup([], [hw])).toBeNull();
  });
  it('names the button after the group', () => {
    expect(pickerLabel(['a', 'b'], 'All workflows', 'Hardware errors')).toBe('Hardware errors');
    expect(pickerLabel([], 'All workflows', 'Hardware errors')).toBe('All workflows');
  });
});

describe('groupState', () => {
  it('says how many of the group are on', () => {
    expect(groupState(hw, [])).toBe('all');
    expect(groupState(hw, ['a', 'b', 'c'])).toBe('all');
    expect(groupState(hw, ['b'])).toBe('some');
    expect(groupState(hw, ['c'])).toBe('none');
  });
});

describe('toggleGroup', () => {
  it('turns the group on next to what is picked', () => {
    expect(toggleGroup(['c'], all, hw)).toEqual(['a', 'b', 'c']);
    expect(toggleGroup(['a'], all, hw)).toEqual(['a', 'b']);
  });
  it('turns the group off when all of it is on', () => {
    expect(toggleGroup(['a', 'b', 'c'], all, hw)).toEqual(['c']);
    expect(toggleGroup([], all, hw)).toEqual(['c', 'd']);
  });
  it('is all again when every one is on, or none is', () => {
    expect(toggleGroup(['c', 'd'], all, hw)).toEqual([]);
    expect(toggleGroup(['a', 'b'], all, hw)).toEqual([]);
  });
});

describe('onlyGroup', () => {
  it('picks exactly the group, or all when it holds every workflow', () => {
    expect(onlyGroup(all, hw)).toEqual(['a', 'b']);
    expect(onlyGroup(['a', 'b'], hw)).toEqual([]);
  });
});

describe('groupProblem', () => {
  it('accepts a new named group of 2 or more', () => {
    expect(groupProblem([hw], 'Network', ['c', 'd'])).toBeNull();
  });
  it('needs a name that no other group has, ignoring case', () => {
    expect(groupProblem([], '  ', ['a', 'b'])).toMatch(/name/);
    expect(groupProblem([hw], 'hardware ERRORS', ['c', 'd'])).toMatch(/Another group/);
    expect(groupProblem([], 'x'.repeat(41), ['a', 'b'])).toMatch(/40/);
  });
  it('lets a group keep its own name when edited', () => {
    expect(groupProblem([hw], 'Hardware errors', ['a', 'b'], 'Hardware errors')).toBeNull();
  });
  it('needs 2 to 20 workflows', () => {
    expect(groupProblem([], 'One', ['a'])).toMatch(/at least 2/);
    const many = Array.from({ length: 21 }, (_, i) => `w${i}`);
    expect(groupProblem([], 'Many', many)).toMatch(/at most 20/);
  });
});

describe('putGroup and removeGroup', () => {
  it('adds at the end, replaces in place, and removes by name', () => {
    const net = { name: 'Network', workflows: ['c', 'd'] };
    const two = putGroup([hw], { name: ' Network ', workflows: ['c', 'd', 'c'] });
    expect(two).toEqual([hw, net]);
    expect(
      putGroup(two, { name: 'Hardware', workflows: ['a', 'b', 'c'] }, 'Hardware errors'),
    ).toEqual([{ name: 'Hardware', workflows: ['a', 'b', 'c'] }, net]);
    expect(removeGroup(two, 'Hardware errors')).toEqual([net]);
  });
});
