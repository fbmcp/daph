// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { pickerLabel, toggleAll } from './workflow-picker';
import { togglePick } from './workflow-picker.bloc';

const all = ['a', 'b', 'c'];

describe('pickerLabel', () => {
  it('names all, one, or how many', () => {
    expect(pickerLabel([])).toBe('All workflows');
    expect(pickerLabel(['b'])).toBe('b');
    expect(pickerLabel(['a', 'c'])).toBe('2 workflows');
  });
});

describe('togglePick', () => {
  it('turning one off from all keeps the others', () => {
    expect(togglePick([], all, 'b')).toEqual(['a', 'c']);
  });
  it('adds and removes in the configured order', () => {
    expect(togglePick(['c'], all, 'a')).toEqual(['a', 'c']);
    expect(togglePick(['a', 'c'], all, 'c')).toEqual(['a']);
  });
  it('is all again when every one is on, or none is', () => {
    expect(togglePick(['a', 'b'], all, 'c')).toEqual([]);
    expect(togglePick(['a'], all, 'a')).toEqual([]);
  });
});

describe('toggleAll', () => {
  it('unticking all leaves only the first workflow', () => {
    expect(toggleAll([], all)).toEqual(['a']);
  });
  it('ticking all from any pick is all again', () => {
    expect(toggleAll(['b', 'c'], all)).toEqual([]);
  });
  it('with one workflow there is nothing to untick', () => {
    expect(toggleAll([], ['a'])).toEqual([]);
  });
});
