// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { SelectionHistory } from './selection-history';

interface DummyState {
  entity?: string;
  q: string;
}

const eq = (a: DummyState, b: DummyState) => a.entity === b.entity && a.q === b.q;
const clone = (s: DummyState): DummyState => ({ ...s });

describe('SelectionHistory', () => {
  it('tracks pushed selections and supports back/forward navigation', () => {
    const h = new SelectionHistory<DummyState>({ q: '' }, eq, clone);
    expect(h.canBack()).toBe(false);
    expect(h.canForward()).toBe(false);
    expect(h.current()).toEqual({ q: '' });

    expect(h.push({ entity: 'ATM-1', q: '' })).toBe(true);
    expect(h.push({ entity: 'ATM-2', q: '' })).toBe(true);
    expect(h.canBack()).toBe(true);
    expect(h.canForward()).toBe(false);
    expect(h.length()).toBe(3);

    expect(h.back()).toEqual({ entity: 'ATM-1', q: '' });
    expect(h.canBack()).toBe(true);
    expect(h.canForward()).toBe(true);

    expect(h.back()).toEqual({ q: '' });
    expect(h.canBack()).toBe(false);
    expect(h.canForward()).toBe(true);
    expect(h.back()).toBeNull();

    expect(h.forward()).toEqual({ entity: 'ATM-1', q: '' });
    expect(h.forward()).toEqual({ entity: 'ATM-2', q: '' });
    expect(h.canForward()).toBe(false);
    expect(h.forward()).toBeNull();
  });

  it('ignores duplicate consecutive states and clears redo branch on new push', () => {
    const h = new SelectionHistory<DummyState>({ q: '' }, eq, clone);
    h.push({ entity: 'ATM-1', q: '' });
    expect(h.push({ entity: 'ATM-1', q: '' })).toBe(false);
    expect(h.length()).toBe(2);

    h.back();
    expect(h.canForward()).toBe(true);

    h.push({ entity: 'ATM-3', q: '' });
    expect(h.canForward()).toBe(false);
    expect(h.length()).toBe(2);
    expect(h.current()).toEqual({ entity: 'ATM-3', q: '' });
  });

  it('coalesces consecutive edits with the same coalesceKey and pops if reverted to previous', () => {
    const h = new SelectionHistory<DummyState>({ q: '' }, eq, clone);
    h.push({ q: 'e' }, 'q');
    h.push({ q: 'er' }, 'q');
    h.push({ q: 'err' }, 'q');
    expect(h.length()).toBe(2);
    expect(h.current()).toEqual({ q: 'err' });

    expect(h.back()).toEqual({ q: '' });
    expect(h.forward()).toEqual({ q: 'err' });

    // Clearing back to '' while coalescing pops back to the initial entry without duplicating.
    const h2 = new SelectionHistory<DummyState>({ q: '' }, eq, clone);
    h2.push({ q: 'a' }, 'q');
    h2.push({ q: '' }, 'q');
    expect(h2.length()).toBe(1);
    expect(h2.canBack()).toBe(false);
  });

  it('reconciles external browser navigation against adjacent history entries', () => {
    const h = new SelectionHistory<DummyState>({ q: '' }, eq, clone);
    h.push({ entity: 'ATM-1', q: '' });
    h.push({ entity: 'ATM-2', q: '' });

    h.syncExternal({ entity: 'ATM-1', q: '' });
    expect(h.index()).toBe(1);
    expect(h.canForward()).toBe(true);

    h.syncExternal({ entity: 'ATM-2', q: '' });
    expect(h.index()).toBe(2);
    expect(h.canForward()).toBe(false);

    h.syncExternal({ entity: 'ATM-9', q: '' });
    expect(h.index()).toBe(3);
    expect(h.current()).toEqual({ entity: 'ATM-9', q: '' });
  });

  it('caps history length at maxEntries and supports reinitialize', () => {
    const h = new SelectionHistory<DummyState>({ q: '' }, eq, clone, 3);
    h.push({ entity: '1', q: '' });
    h.push({ entity: '2', q: '' });
    h.push({ entity: '3', q: '' });
    expect(h.length()).toBe(3);
    expect(h.back()).toEqual({ entity: '2', q: '' });
    expect(h.back()).toEqual({ entity: '1', q: '' });
    expect(h.canBack()).toBe(false);

    h.reinitialize({ q: '' });
    expect(h.length()).toBe(1);
    expect(h.canBack()).toBe(false);
    expect(h.canForward()).toBe(false);
  });
});
