// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { DestroyRef, inject, Injectable, Injector, signal } from '@angular/core';
import { OidcSecurityService } from 'angular-auth-oidc-client';
import { firstValueFrom } from 'rxjs';
import { RunEventDto, WorkItemDto } from '../api/generated/models';
import { loadMockStream } from '../mock/mock-loader';
import { PORTAL_CONFIG } from './config';
import { readSse, SseError, SseMessage } from './sse';

export type LiveState = 'off' | 'connecting' | 'live' | 'retrying';

const MAX_BACKOFF_MS = 30_000;

/**
 * fbmcp-c's live updates (Server-Sent Events). One connection to the work stream for the whole app;
 * run streams are opened per run page. Both reconnect with backoff and resume after the last event
 * they saw (Last-Event-ID), so a dropped connection loses nothing.
 */
@Injectable({ providedIn: 'root' })
export class LiveService {
  private readonly config = inject(PORTAL_CONFIG);
  private readonly injector = inject(Injector);

  readonly state = signal<LiveState>('off');
  /** The latest work item change. */
  readonly work = signal<WorkItemDto | null>(null);
  /** Bumped whenever a work item finishes, is cancelled or abandoned: new data may have arrived. */
  readonly finished = signal(0);

  private abort?: AbortController;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.stop());
  }

  start(): void {
    if (this.abort) return;
    this.abort = new AbortController();
    void this.follow('/api/v1/stream/work', null, this.abort.signal, (m) => {
      if (m.event !== 'work') return;
      const w = JSON.parse(m.data) as WorkItemDto;
      this.work.set(w);
      if (w.finishedAt) this.finished.update((n) => n + 1);
    });
  }

  stop(): void {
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
    onEvent: (e: RunEventDto) => void,
  ): Promise<void> {
    await this.follow(
      `/api/v1/stream/runs/${encodeURIComponent(runId)}`,
      afterSeq > 0 ? String(afterSeq) : null,
      signal,
      (m) => {
        if (m.event === 'run-event') onEvent(JSON.parse(m.data) as RunEventDto);
      },
      (m) => m.event === 'run-event' && (JSON.parse(m.data) as RunEventDto).type === 'run.result',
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
        if (work) this.state.set('live');
      } catch (e) {
        if (signal.aborted) return;
        // Signed out, not allowed, or not licensed (402): retrying would not help.
        if (e instanceof SseError && [401, 402, 403, 404].includes(e.status)) {
          if (work) this.state.set('off');
          return;
        }
      }
      if (work) this.state.set('retrying');
      await sleep(backoff + Math.random() * 500, signal);
      backoff = Math.min(MAX_BACKOFF_MS, backoff * 2);
    }
  }

  private async open(
    path: string,
    lastEventId: string | null,
    signal: AbortSignal,
  ): Promise<AsyncIterable<SseMessage>> {
    if (DAPH_ALLOW_MOCK && this.config.mock) {
      const m = await loadMockStream();
      return m.stream(path, lastEventId, signal);
    }
    const token = await firstValueFrom(this.injector.get(OidcSecurityService).getAccessToken());
    return readSse(this.config.apiUrl + path, { token, lastEventId, signal });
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
