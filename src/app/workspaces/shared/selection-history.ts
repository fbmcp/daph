// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, signal } from '@angular/core';

interface HistoryState<T> {
  entries: T[];
  index: number;
}

/**
 * Signal-backed linear undo/redo stack for dashboard selection history.
 * Supports deduplication, coalescing of consecutive text-input edits,
 * and reconciliation with external URL/browser history navigation.
 */
export class SelectionHistory<T> {
  private readonly store: ReturnType<typeof signal<HistoryState<T>>>;
  private lastCoalesceKey: string | null = null;

  readonly current = computed(() => {
    const s = this.store();
    return s.entries[s.index]!;
  });

  readonly canBack = computed(() => this.store().index > 0);
  readonly canForward = computed(() => {
    const s = this.store();
    return s.index < s.entries.length - 1;
  });
  readonly index = computed(() => this.store().index);
  readonly length = computed(() => this.store().entries.length);

  constructor(
    initial: T,
    private readonly equals: (a: T, b: T) => boolean,
    private readonly clone: (value: T) => T = (v) => v,
    private readonly maxEntries = 100,
  ) {
    this.store = signal<HistoryState<T>>({
      entries: [this.clone(initial)],
      index: 0,
    });
  }

  /** Pushes a new snapshot, discarding any forward redo branch. */
  push(next: T, coalesceKey?: string): boolean {
    const s = this.store();
    const cur = s.entries[s.index]!;
    if (this.equals(cur, next)) return false;

    const copy = this.clone(next);
    const head = s.entries.slice(0, s.index + 1);

    if (coalesceKey && this.lastCoalesceKey === coalesceKey && head.length >= 2) {
      const prev = head[head.length - 2]!;
      if (this.equals(prev, copy)) {
        head.pop();
        this.lastCoalesceKey = null;
        this.store.set({ entries: head, index: head.length - 1 });
        return true;
      }
      head[head.length - 1] = copy;
      this.store.set({ entries: head, index: head.length - 1 });
      return true;
    }

    head.push(copy);
    if (head.length > this.maxEntries) {
      head.splice(0, head.length - this.maxEntries);
    }
    this.lastCoalesceKey = coalesceKey ?? null;
    this.store.set({ entries: head, index: head.length - 1 });
    return true;
  }

  /** Steps one entry backward and returns the restored snapshot, or `null` at the start. */
  back(): T | null {
    const s = this.store();
    if (s.index <= 0) return null;
    const nextIndex = s.index - 1;
    this.lastCoalesceKey = null;
    this.store.set({ entries: s.entries, index: nextIndex });
    return this.clone(s.entries[nextIndex]!);
  }

  /** Steps one entry forward and returns the restored snapshot, or `null` at the end. */
  forward(): T | null {
    const s = this.store();
    if (s.index >= s.entries.length - 1) return null;
    const nextIndex = s.index + 1;
    this.lastCoalesceKey = null;
    this.store.set({ entries: s.entries, index: nextIndex });
    return this.clone(s.entries[nextIndex]!);
  }

  /**
   * Reconciles an externally observed state (e.g. Router navigation or browser Back/Forward):
   * no-ops if unchanged, moves the pointer if matching an adjacent entry, otherwise pushes.
   */
  syncExternal(next: T, coalesceKey?: string): void {
    const s = this.store();
    if (this.equals(s.entries[s.index]!, next)) return;

    if (s.index > 0 && this.equals(s.entries[s.index - 1]!, next)) {
      this.lastCoalesceKey = null;
      this.store.set({ entries: s.entries, index: s.index - 1 });
      return;
    }
    if (s.index < s.entries.length - 1 && this.equals(s.entries[s.index + 1]!, next)) {
      this.lastCoalesceKey = null;
      this.store.set({ entries: s.entries, index: s.index + 1 });
      return;
    }
    this.push(next, coalesceKey);
  }

  /** Clears all history and starts fresh from `initial` (e.g. on workspace switch). */
  reinitialize(initial: T): void {
    this.lastCoalesceKey = null;
    this.store.set({ entries: [this.clone(initial)], index: 0 });
  }
}
