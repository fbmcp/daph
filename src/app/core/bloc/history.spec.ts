// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { historyOf, MAX_STEPS, record, redo, undo } from './history';

describe('history', () => {
  it('walks back and forward through the recorded steps', () => {
    let h = historyOf({ n: 0 });
    h = record(record(h, { n: 1 }), { n: 2 });
    expect(undo(h).present).toEqual({ n: 1 });
    expect(undo(undo(h)).present).toEqual({ n: 0 });
    expect(redo(undo(h)).present).toEqual({ n: 2 });
    expect(redo(h)).toBe(h);
    expect(undo(historyOf(1)).present).toBe(1);
  });

  it('ignores a step that changes nothing and drops the redo steps of a new one', () => {
    const h = record(historyOf('a'), 'b');
    expect(record(h, 'b')).toBe(h);
    expect(record(undo(h), 'c').future).toEqual([]);
  });

  it('merges the steps of one key', () => {
    let h = record(historyOf(''), 'a', 'search');
    h = record(h, 'ab', 'search');
    expect(h.past).toEqual(['']);
    expect(undo(h).present).toBe('');
    expect(record(h, '', 'search').past).toEqual([]);
  });

  it('keeps a limited number of steps', () => {
    let h = historyOf(0);
    for (let i = 1; i <= MAX_STEPS + 5; i++) h = record(h, i);
    expect(h.past.length).toBe(MAX_STEPS - 1);
  });
});
