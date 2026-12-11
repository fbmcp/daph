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
 * this asks every few seconds, once for the whole app, and not while the tab is hidden.
 */
@Injectable({ providedIn: 'root' })
export class ActiveRunsService {
  private readonly repo = inject(RunsRepository);

  readonly runs = signal<readonly Run[]>([]);

  private started = false;
  private timer?: ReturnType<typeof setTimeout>;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.started = false;
      clearTimeout(this.timer);
    });
  }

  start(): void {
    if (this.started) return;
    this.started = true;
    void this.poll();
  }

  private async poll(): Promise<void> {
    let wait = POLL_MS;
    if (!document.hidden) {
      try {
        this.runs.set(await this.repo.active());
      } catch (e) {
        // Not knowing is not "ingesting".
        this.runs.set([]);
        // Signed out, not allowed, or not licensed (402): asking again would not help.
        if ([401, 402, 403].includes(httpStatus(e) ?? 0)) return;
        wait = RETRY_MS;
      }
    }
    if (this.started) this.timer = setTimeout(() => void this.poll(), wait);
  }
}
