// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import type { RunEvent, WorkItem } from '../data/models/runs';
import { PORTAL_CONFIG } from './config';
import { Session } from './session';
import { readSse, SseError, SseMessage } from './sse';

export type LiveState = 'off' | 'connecting' | 'live' | 'retrying';

const MAX_BACKOFF_MS = 30_000;

/**
 * fbmcp-c's live updates (Server-Sent Events). One connection to the work stream, only while a page that shows it is
 * open and the tab is visible; run streams are opened per run page. Both reconnect with backoff and resume after the last event
 * they saw (Last-Event-ID), so a dropped connection loses nothing.
 */
@Injectable({ providedIn: 'root' })
export class LiveService {
  private readonly config = inject(PORTAL_CONFIG);
  private readonly session = inject(Session);

  readonly state = signal<LiveState>('off');
  /** The latest work item change. */
  readonly work = signal<WorkItem | null>(null);

  private abort?: AbortController;
  private viewers = 0;
  /** The last change seen, so a tab that was hidden gets what it missed. */
  private lastWork: string | null = null;
  private readonly visibility = () => this.update();

  constructor() {
    document.addEventListener('visibilitychange', this.visibility);
    inject(DestroyRef).onDestroy(() => {
      document.removeEventListener('visibilitychange', this.visibility);
      this.stop();
    });
  }

  /** Keeps the work stream open until `ref` is destroyed. */
  watch(ref: DestroyRef): void {
    this.viewers++;
    this.update();
    ref.onDestroy(() => {
      this.viewers--;
      if (!this.viewers) {
        // The next page reads its list anew, so it needs no older changes.
        this.lastWork = null;
        this.work.set(null);
      }
      this.update();
    });
  }

  private update(): void {
    if (this.viewers && !document.hidden) {
      this.start();
      return;
    }
    // Nothing changed yet while the tab was visible: go on from a little before now, as clocks may differ. A change
    // that comes twice does no harm.
    if (this.viewers && this.abort) this.lastWork ??= new Date(Date.now() - 300_000).toISOString();
    this.stop();
  }

  private start(): void {
    if (this.abort) return;
    this.abort = new AbortController();
    void this.follow('/api/v1/stream/work', this.lastWork, this.abort.signal, (m) => {
      if (m.event !== 'work') return;
      if (m.id) this.lastWork = m.id;
      this.work.set(JSON.parse(m.data) as WorkItem);
    });
  }

  private stop(): void {
    this.abort?.abort();
    this.abort = undefined;
    this.state.set('off');
  }

  /**
   * A run's events as they happen, starting after `afterSeq`. Calls `onEvent` for each; resolves when
   * the run's result arrives (the stream ends) or the signal aborts.
   */
  async runEvents(
    runId: string,
    afterSeq: number,
    signal: AbortSignal,
    onEvent: (e: RunEvent) => void,
  ): Promise<void> {
    await this.follow(
      `/api/v1/stream/runs/${encodeURIComponent(runId)}`,
      afterSeq > 0 ? String(afterSeq) : null,
      signal,
      (m) => {
        if (m.event === 'run-event') onEvent(JSON.parse(m.data) as RunEvent);
      },
      (m) => m.event === 'run-event' && (JSON.parse(m.data) as RunEvent).type === 'run.result',
    );
  }

  /** Reads a stream until `done` says so or the signal aborts, reconnecting after errors. */
  private async follow(
    path: string,
    lastEventId: string | null,
    signal: AbortSignal,
    onMessage: (m: SseMessage) => void,
    done: (m: SseMessage) => boolean = () => false,
  ): Promise<void> {
    const work = path === '/api/v1/stream/work';
    // A stream may be cut before the first change arrived. Go on from a little before it began, as clocks may differ.
    const began = new Date(Date.now() - 300_000).toISOString();
    let backoff = 1000;
    while (!signal.aborted) {
      if (work) this.state.set(this.state() === 'retrying' ? 'retrying' : 'connecting');
      try {
        const stream = await this.open(path, lastEventId, signal);
        let first = true;
        for await (const m of stream) {
          if (first && work) this.state.set('live');
          first = false;
          backoff = 1000;
          if (m.id) lastEventId = m.id;
          onMessage(m);
          if (done(m)) return;
        }
        if (signal.aborted) return;
        if (work) this.state.set('live');
      } catch (e) {
        if (signal.aborted) return;
        // Signed out, not allowed, or not licensed (402): retrying would not help.
        if (e instanceof SseError && [401, 402, 403, 404].includes(e.status)) {
          if (work) this.state.set('off');
          return;
        }
      }
      if (work) {
        this.state.set('retrying');
        lastEventId ??= began;
      }
      await sleep(backoff + Math.random() * 500, signal);
      backoff = Math.min(MAX_BACKOFF_MS, backoff * 2);
    }
  }

  private open(
    path: string,
    lastEventId: string | null,
    signal: AbortSignal,
  ): AsyncIterable<SseMessage> {
    return readSse((init) => this.session.fetch(this.config.apiUrl + path, init), {
      lastEventId,
      signal,
    });
  }
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => {
      clearTimeout(t);
      resolve();
    });
  });
}
