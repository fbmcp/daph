// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import type { Run } from '../data/models/runs';
import { httpStatus } from '../data/problem';
import { RunsRepository } from '../data/runs.repository';

const POLL_MS = 4000;
const RETRY_MS = 30_000;

/**
 * The runs that are ingesting now. fbmcp-c's work stream says nothing about the runs an agent starts by itself, so
 * this asks every few seconds, once for the whole app, only while something shows them and the tab is visible.
 */
@Injectable({ providedIn: 'root' })
export class ActiveRunsService {
  private readonly repo = inject(RunsRepository);

  readonly runs = signal<readonly Run[]>([]);

  private viewers = 0;
  /** Which start is current: an answer that arrives after a stop does not go on asking. */
  private turn = 0;
  private timer?: ReturnType<typeof setTimeout>;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  /** Keeps asking until `ref` is destroyed. */
  watch(ref: DestroyRef): void {
    if (this.viewers++ === 0) void this.poll(++this.turn);
    ref.onDestroy(() => {
      if (--this.viewers === 0) this.stop();
    });
  }

  private stop(): void {
    this.turn++;
    clearTimeout(this.timer);
  }

  private async poll(turn: number): Promise<void> {
    let wait = POLL_MS;
    if (!document.hidden) {
      try {
        const runs = await this.repo.active();
        if (turn !== this.turn) return;
        this.runs.set(runs);
      } catch (e) {
        if (turn !== this.turn) return;
        // Not knowing is not "ingesting".
        this.runs.set([]);
        // Signed out, not allowed, or not licensed (402): asking again would not help.
        if ([401, 402, 403].includes(httpStatus(e) ?? 0)) return;
        wait = RETRY_MS;
      }
    }
    this.timer = setTimeout(() => void this.poll(turn), wait);
  }
}
