// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// Undo and redo as a value, for a BLoC to keep in its state. Every function is pure.

export interface History<T> {
  readonly past: readonly T[];
  readonly present: T;
  readonly future: readonly T[];
  /** The key of the last recorded step, while the next step with it may still merge into it. */
  readonly key: string | null;
}

export const MAX_STEPS = 100;

export function historyOf<T>(present: T): History<T> {
  return { past: [], present, future: [], key: null };
}

/** Equality of two states of one shape, deep enough for plain view state. */
const same = <T>(a: T, b: T) => JSON.stringify(a) === JSON.stringify(b);

/**
 * `next` as a new step; what could be redone is dropped. Consecutive steps with the same `key`, such as the letters
 * typed into one field, are one step, and typing back to where it started removes it.
 */
export function record<T>(history: History<T>, next: T, key: string | null = null): History<T> {
  if (same(history.present, next)) return history;
  const merge = key !== null && history.key === key && history.past.length > 0;
  if (merge && same(history.past[history.past.length - 1]!, next)) {
    return { past: history.past.slice(0, -1), present: next, future: [], key: null };
  }
  const past = merge ? history.past : [...history.past, history.present].slice(1 - MAX_STEPS);
  return { past, present: next, future: [], key };
}

export function undo<T>(history: History<T>): History<T> {
  if (!history.past.length) return history;
  return {
    past: history.past.slice(0, -1),
    present: history.past[history.past.length - 1]!,
    future: [history.present, ...history.future],
    key: null,
  };
}

export function redo<T>(history: History<T>): History<T> {
  if (!history.future.length) return history;
  return {
    past: [...history.past, history.present],
    present: history.future[0]!,
    future: history.future.slice(1),
    key: null,
  };
}
