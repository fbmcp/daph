// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { Injectable, signal } from '@angular/core';

/** The most answers kept; the least recently used goes first. */
export const MAX_CACHED = 64;

/**
 * The one cache of the repositories, keyed by the exact request: histogram bucket edges come from a fixed
 * ladder aligned to the epoch, so panning back and forth hits it. One cache means one answer to "is this
 * stale": `invalidate` forgets everything and `version` says so.
 */
@Injectable({ providedIn: 'root' })
export class RequestCache {
  private readonly entries = new Map<string, Promise<unknown>>();

  /** Bumped when cached aggregates may be stale (new data arrived); views that read it reload. */
  readonly version = signal(0);

  /** Forget cached answers, so the next read asks fbmcp-c again. */
  invalidate(): void {
    this.entries.clear();
    this.version.update((v) => v + 1);
  }

  /** Forget one answer, after a write changed it. */
  forget(key: string): void {
    this.entries.delete(key);
  }

  /** Forget every answer whose key starts with `prefix`. */
  forgetAll(prefix: string): void {
    for (const key of [...this.entries.keys()])
      if (key.startsWith(prefix)) this.entries.delete(key);
  }

  /** The answer of `load` for `key`, asked once; a failed one is forgotten. */
  read<T>(key: string, load: () => Promise<T>): Promise<T> {
    const hit = this.entries.get(key);
    if (hit) {
      // Most recently used goes last, so the oldest is evicted first.
      this.entries.delete(key);
      this.entries.set(key, hit);
      return hit as Promise<T>;
    }
    const answer = load();
    this.entries.set(key, answer);
    answer.catch(() => this.entries.delete(key));
    if (this.entries.size > MAX_CACHED) this.entries.delete(this.entries.keys().next().value!);
    return answer;
  }
}
