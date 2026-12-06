// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { provideApiConfiguration } from '../api/generated/api-configuration';
import { UsageTracker } from './usage';

@Component({ template: '' })
class Blank {}

describe('UsageTracker', () => {
  let http: HttpTestingController;
  let router: Router;
  let tracker: UsageTracker;

  beforeEach(() => {
    vi.useFakeTimers({ now: Date.parse('2026-12-07T10:00:00Z') });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', component: Blank }]),
        provideHttpClient(),
        provideHttpClientTesting(),
        provideApiConfiguration(''),
      ],
    });
    http = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    tracker = TestBed.inject(UsageTracker);
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  it('reports active time per page and section, and what was done, every 30 seconds', async () => {
    await router.navigateByUrl('/explore?wf=payments');
    tracker.start();
    // The user keeps moving for 20 seconds on Explore, then opens the flows view.
    for (let i = 0; i < 4; i++) {
      document.dispatchEvent(new Event('pointermove'));
      await vi.advanceTimersByTimeAsync(5000);
    }
    await router.navigateByUrl('/explore?wf=payments&view=flows&rule=payments:settle');
    for (let i = 0; i < 2; i++) {
      document.dispatchEvent(new Event('pointermove'));
      await vi.advanceTimersByTimeAsync(5000);
    }
    await vi.advanceTimersByTimeAsync(5000);

    const req = http.expectOne((r) => r.method === 'POST' && r.url === '/api/v1/usage');
    const body = req.request.body as { sessionId: string; events: Record<string, unknown>[] };
    expect(body.sessionId).toMatch(/^[A-Za-z0-9-]{1,64}$/);
    const views = body.events.filter((e) => e['kind'] === 'view');
    expect(views.map((e) => [e['page'], e['section']])).toEqual([
      ['explore', 'events'],
      ['explore', 'flows'],
    ]);
    expect(views[0]!['seconds']).toBe(20);
    // The tick that lands on the flush second may go out with the next batch.
    expect(views[1]!['seconds']).toBeGreaterThanOrEqual(5);
    expect(views[1]!['seconds']).toBeLessThanOrEqual(10);
    const actions = body.events.filter((e) => e['kind'] === 'action');
    expect(actions.map((e) => [e['name'], e['target'], e['section']])).toEqual([
      ['explore.rule', 'payments:settle', 'flows'],
      ['explore.view', 'flows', 'flows'],
    ]);
    // Nothing of the URL is in what leaves the browser.
    expect(JSON.stringify(body)).not.toContain('/explore');
    req.flush(null);
  });

  it('counts no time while the user is idle', async () => {
    await router.navigateByUrl('/runs');
    tracker.start();
    // One burst of activity, then 90 quiet seconds: only the first minute counts.
    document.dispatchEvent(new Event('keydown'));
    await vi.advanceTimersByTimeAsync(90_000);
    const calls = http.match((r) => r.url === '/api/v1/usage');
    const seconds = calls
      .flatMap((c) => (c.request.body as { events: { seconds: number }[] }).events)
      .reduce((a, e) => a + e.seconds, 0);
    expect(seconds).toBeLessThanOrEqual(60);
    expect(seconds).toBeGreaterThan(0);
    calls.forEach((c) => c.flush(null));
  });

  it('does nothing before start, and start twice measures once', async () => {
    await router.navigateByUrl('/runs');
    tracker.action('ai.asked');
    await vi.advanceTimersByTimeAsync(60_000);
    http.expectNone('/api/v1/usage');
    tracker.start();
    tracker.start();
    tracker.action('ai.asked');
    document.dispatchEvent(new Event('pointermove'));
    await vi.advanceTimersByTimeAsync(30_000);
    const calls = http.match('/api/v1/usage');
    expect(calls).toHaveLength(1);
    const events = (calls[0]!.request.body as { events: { name: string | null }[] }).events;
    expect(events.filter((e) => e.name === 'ai.asked')).toHaveLength(1);
    calls[0]!.flush(null);
  });
});
