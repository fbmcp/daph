// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

/** One server-sent event. */
export interface SseMessage {
  event: string;
  id: string | null;
  data: string;
}

/**
 * Parses a text/event-stream incrementally (WHATWG rules): feed it chunks as they arrive, get the
 * complete events back. Lines may end in \n, \r\n or \r; a blank line ends an event.
 */
export class SseParser {
  private buffer = '';
  private event = '';
  private data: string[] = [];
  private id: string | null = null;
  /** The last id seen, kept across events, for Last-Event-ID on reconnect. */
  lastEventId: string | null = null;

  push(chunk: string): SseMessage[] {
    // A \n right after a \r that ended the previous chunk belongs to that line ending.
    if (this.afterCr && chunk.startsWith('\n')) chunk = chunk.slice(1);
    this.afterCr = false;
    this.buffer += chunk;
    const out: SseMessage[] = [];
    let start = 0;
    for (let i = 0; i < this.buffer.length; i++) {
      const c = this.buffer[i];
      if (c !== '\n' && c !== '\r') continue;
      const line = this.buffer.slice(start, i);
      if (c === '\r') {
        if (this.buffer[i + 1] === '\n') i++;
        else if (i === this.buffer.length - 1) this.afterCr = true;
      }
      start = i + 1;
      const msg = this.line(line);
      if (msg) out.push(msg);
    }
    this.buffer = this.buffer.slice(start);
    return out;
  }

  private afterCr = false;

  private line(line: string): SseMessage | null {
    if (line === '') {
      if (this.data.length === 0) {
        this.event = '';
        return null;
      }
      const msg = { event: this.event || 'message', id: this.id, data: this.data.join('\n') };
      this.event = '';
      this.data = [];
      return msg;
    }
    if (line.startsWith(':')) return null; // A comment (keep-alive).
    const colon = line.indexOf(':');
    const field = colon < 0 ? line : line.slice(0, colon);
    let value = colon < 0 ? '' : line.slice(colon + 1);
    if (value.startsWith(' ')) value = value.slice(1);
    if (field === 'event') this.event = value;
    else if (field === 'data') this.data.push(value);
    else if (field === 'id' && !value.includes('\0')) this.id = this.lastEventId = value;
    return null;
  }
}

/**
 * Reads an event stream with fetch, so it can send an Authorization header (EventSource cannot, and
 * a token never goes into a URL). Ends when the server closes the stream or the signal aborts.
 */
export async function* readSse(
  url: string,
  init: { token?: string | null; lastEventId?: string | null; signal: AbortSignal },
): AsyncGenerator<SseMessage, string | null> {
  const headers: Record<string, string> = { Accept: 'text/event-stream' };
  if (init.token) headers['Authorization'] = `Bearer ${init.token}`;
  if (init.lastEventId) headers['Last-Event-ID'] = init.lastEventId;
  const response = await fetch(url, { headers, signal: init.signal, cache: 'no-store' });
  if (!response.ok || !response.body) {
    throw new SseError(response.status);
  }
  const parser = new SseParser();
  parser.lastEventId = init.lastEventId ?? null;
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      yield* parser.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return parser.lastEventId;
}

export class SseError extends Error {
  constructor(readonly status: number) {
    super(`Event stream: HTTP ${status}`);
  }
}
