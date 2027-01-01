// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { Component, DestroyRef, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseConfig, PORTAL_CONFIG } from './config';
import { LiveService } from './live';
import { Session } from './session';

@Component({ template: '' })
class Page {
  constructor() {
    inject(LiveService).watch(inject(DestroyRef));
  }
}

const settle = async () => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r));
};

const show = (hidden: boolean) => {
  Object.defineProperty(document, 'hidden', { configurable: true, value: hidden });
  document.dispatchEvent(new Event('visibilitychange'));
};

afterEach(() => {
  show(false);
  vi.unstubAllGlobals();
});

describe('the work stream', () => {
  it('goes on from before it began when it is cut before the first change', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const last: (string | null)[] = [];
      vi.stubGlobal(
        'fetch',
        vi.fn(async (_url: string, init: RequestInit) => {
          last.push(new Headers(init.headers).get('Last-Event-ID'));
          return new Response(null, { status: 504 });
        }),
      );
      TestBed.configureTestingModule({
        providers: [
          { provide: PORTAL_CONFIG, useValue: parseConfig({}) },
          {
            provide: Session,
            useValue: { fetch: (url: string, init: RequestInit) => fetch(url, init) },
          },
        ],
      });
      TestBed.inject(LiveService);
      const opened = Date.now();
      const page = TestBed.createComponent(Page);
      await vi.advanceTimersByTimeAsync(2000);
      page.destroy();
      expect(last[0]).toBeNull();
      expect(Date.parse(last[1]!)).toBeLessThan(opened);
    } finally {
      vi.useRealTimers();
    }
  });

  it('is open only while a page shows it in a visible tab, and goes on after the last change', async () => {
    const calls: { last: string | null; signal: AbortSignal }[] = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (_url: string, init: RequestInit) => {
        calls.push({
          last: new Headers(init.headers).get('Last-Event-ID'),
          signal: init.signal!,
        });
        const body = new ReadableStream<Uint8Array>({
          start: (c) =>
            c.enqueue(new TextEncoder().encode('event: work\nid: t1\ndata: {"workId":"w1"}\n\n')),
        });
        return new Response(body, { headers: { 'Content-Type': 'text/event-stream' } });
      }),
    );
    TestBed.configureTestingModule({
      providers: [
        { provide: PORTAL_CONFIG, useValue: parseConfig({}) },
        {
          provide: Session,
          useValue: { fetch: (url: string, init: RequestInit) => fetch(url, init) },
        },
      ],
    });
    const live = TestBed.inject(LiveService);
    await settle();
    expect(calls).toHaveLength(0);

    const first = TestBed.createComponent(Page);
    const second = TestBed.createComponent(Page);
    await settle();
    expect(calls).toHaveLength(1);
    expect(live.work()?.workId).toBe('w1');

    show(true);
    expect(calls[0]!.signal.aborted).toBe(true);
    show(false);
    await settle();
    expect(calls).toHaveLength(2);
    expect(calls[1]!.last).toBe('t1');

    first.destroy();
    expect(calls[1]!.signal.aborted).toBe(false);
    second.destroy();
    expect(calls[1]!.signal.aborted).toBe(true);
    expect(live.work()).toBeNull();
  });
});
