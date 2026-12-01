// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { SseMessage } from '../core/sse';
import { eventsOf, listWork } from './mock-work';

/** fbmcp-c's event streams, simulated: like the server, they look for changes once a second. */
export async function* stream(
  path: string,
  lastEventId: string | null,
  signal: AbortSignal,
): AsyncGenerator<SseMessage> {
  const run = path.match(/^\/api\/v1\/stream\/runs\/([^/]+)$/);
  if (run) {
    let after = Number(lastEventId ?? 0);
    while (!signal.aborted) {
      for (const e of eventsOf(decodeURIComponent(run[1]), after) ?? []) {
        after = Number(e.seq);
        yield { event: 'run-event', id: String(e.seq), data: JSON.stringify(e) };
        if (e.type === 'run.result') return;
      }
      await tick(signal);
    }
    return;
  }
  if (path === '/api/v1/stream/work') {
    let since = lastEventId ?? new Date().toISOString();
    while (!signal.aborted) {
      const changed = listWork()
        .filter((w) => w.updatedAt > since)
        .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt));
      for (const w of changed) {
        since = w.updatedAt;
        yield { event: 'work', id: w.updatedAt, data: JSON.stringify(w) };
      }
      await tick(signal);
    }
  }
}

function tick(signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const t = setTimeout(resolve, 1000);
    signal.addEventListener('abort', () => {
      clearTimeout(t);
      resolve();
    });
  });
}
