// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { effect, inject, Injectable, resource, signal, untracked } from '@angular/core';
import { ResolveFn } from '@angular/router';
import { SummaryTotalDto } from '../api/generated/models';
import { DataService } from './data';

const DAY = 86_400;

/**
 * Data whose newest event is at most this old counts as live: the pages keep using the real time. Older data
 * (a feed that stopped, an archive of last year's logs) moves the pages' "now" to the end of that data.
 */
export const LIVE_SLACK = 3600;

/**
 * The newest event in summary totals, epoch seconds; null without any. It reads `lastTs`, and for rows without it
 * the last second of their `day`.
 */
export function newestEvent(totals: readonly SummaryTotalDto[]): number | null {
  let newest = -Infinity;
  for (const r of totals) {
    if (Number(r.matched) <= 0) continue;
    const ts = r.lastTs
      ? Date.parse(r.lastTs) / 1000
      : r.day
        ? Date.parse(r.day + 'T00:00:00Z') / 1000 + DAY - 1
        : NaN;
    if (ts > newest) newest = ts;
  }
  return newest > -Infinity ? newest : null;
}

/**
 * The time the pages count back from, epoch seconds: the real time `now` while data is live, else the end of the
 * newest data (the second after its newest event, so it stays on that event's day). With no data at all it is `now`.
 */
export function dataNow(newest: number | null | undefined, now: number): number {
  if (newest === null || newest === undefined || !Number.isFinite(newest)) return now;
  if (newest >= now - LIVE_SLACK) return now;
  return Math.floor(newest) + 1;
}

/** "the last 24 hours", or, when the pages count back from older data, "the 24 hours up to 31 Dec 2025". */
export function last24hName(at: number, now: number): string {
  if (at >= now) return 'the last 24 hours';
  const day = new Date((at - 1) * 1000).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return `the 24 hours up to ${day}`;
}

/**
 * Where the newest ingested data is. Every page that shows "the last 24 hours", "the last 30 days" or compares with
 * the usual day counts back from `at()`, so an archive of 2025 logs opens on 2025, not on empty days.
 */
@Injectable({ providedIn: 'root' })
export class DataClock {
  private readonly data = inject(DataService);

  private readonly totals = resource({
    params: () => ({ v: this.data.version() }),
    loader: () => this.data.totals({ By: 'day' }),
  });

  /** The newest event, epoch seconds: undefined until read once, null with no data. Kept while it is read again. */
  readonly newest = signal<number | null | undefined>(undefined);

  private waiting: (() => void)[] = [];

  constructor() {
    effect(() => {
      const s = this.totals.status();
      if (s === 'resolved' || s === 'local') {
        const n = newestEvent(this.totals.value() ?? []);
        untracked(() => this.newest.set(n));
      } else if (s === 'error') {
        // Without the totals the pages fall back to the real time; they show their own error.
        untracked(() => this.newest.update((n) => (n === undefined ? null : n)));
      } else return;
      untracked(() => {
        const w = this.waiting;
        this.waiting = [];
        w.forEach((f) => f());
      });
    });
  }

  /** The pages' "now" at the real time `now` (epoch seconds; default: the current time). */
  at(now = Math.floor(Date.now() / 1000)): number {
    return dataNow(this.newest(), now);
  }

  /** True when the pages show older data than the real time. */
  anchored(now = Math.floor(Date.now() / 1000)): boolean {
    return this.at(now) < now;
  }

  /** Resolves once the newest data is known, so a page opens on the right days without a second load. */
  ready(): Promise<true> {
    if (this.newest() !== undefined) return Promise.resolve(true);
    return new Promise((resolve) => this.waiting.push(() => resolve(true)));
  }
}

/** Route resolver: the page opens once the newest data is known. */
export const dataClockReady: ResolveFn<true> = () => inject(DataClock).ready();
