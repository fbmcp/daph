// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { SseParser } from './sse';

describe('SseParser', () => {
  it('reads events split across chunks', () => {
    const p = new SseParser();
    expect(p.push('event: work\nid: 2026-12-01T10:00:00Z\nda')).toEqual([]);
    expect(p.push('ta: {"a":1}\n\n')).toEqual([
      { event: 'work', id: '2026-12-01T10:00:00Z', data: '{"a":1}' },
    ]);
    expect(p.lastEventId).toBe('2026-12-01T10:00:00Z');
  });

  it('joins data lines, accepts \\r\\n and \\r, and skips comments', () => {
    const p = new SseParser();
    const out = p.push(': keep-alive\r\ndata: one\r\ndata: two\r\r');
    expect(out).toEqual([{ event: 'message', id: null, data: 'one\ntwo' }]);
  });

  it('reads a \\r\\n split across chunks as one line ending', () => {
    const p = new SseParser();
    expect(p.push('data: x\r')).toEqual([]);
    expect(p.push('\n\r\n')).toEqual([{ event: 'message', id: null, data: 'x' }]);
  });

  it('delivers an event ending in \\r\\r without waiting for more data', () => {
    expect(new SseParser().push('data: y\r\r')).toEqual([
      { event: 'message', id: null, data: 'y' },
    ]);
  });

  it('keeps the last id for events without one', () => {
    const p = new SseParser();
    const out = p.push('id: 7\ndata: a\n\ndata: b\n\n');
    expect(out.map((m) => m.id)).toEqual(['7', '7']);
  });
});
