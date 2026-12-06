// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpClient } from '@angular/common/http';
import { DestroyRef, inject, Injectable } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { ApiConfiguration } from '../api/generated/api-configuration';
import { recordUsage } from '../api/generated/functions';
import {
  actionsBetween,
  activeSeconds,
  Place,
  placeOf,
  UsageAction,
  UsageBuffer,
} from './usage-model';

/** How often the clock ticks while the tab is visible. */
const TICK_MS = 5000;
/** How often what was gathered goes to fbmcp-c. */
const FLUSH_MS = 30_000;
/** Events fbmcp-c takes in one call. */
const BATCH = 100;

/**
 * Measures how long the user is active on each page and section, and what they do there, and reports it to fbmcp-c
 * (docs/features/usage.md). Admins read it in Usage. It records a page and section name, an action name and, for some
 * actions, an id: never URLs, search text or field values.
 *
 * Time counts only while the tab is visible and the user did something (moved, clicked, scrolled, typed) in the last
 * minute. Reporting is best effort: a failed call loses that batch and nothing else.
 */
@Injectable({ providedIn: 'root' })
export class UsageTracker {
  private readonly router = inject(Router);
  private readonly http = inject(HttpClient);
  private readonly root = inject(ApiConfiguration).rootUrl;
  private readonly destroyRef = inject(DestroyRef);

  private readonly buffer = new UsageBuffer();
  private readonly sessionId = newSessionId();
  private place: Place = { page: 'other', section: '' };
  private url: string | null = null;
  private lastActivity = Date.now();
  private started = false;

  /** Starts measuring. Call once the user is signed in; calling it again does nothing. */
  start(): void {
    if (this.started || typeof document === 'undefined') return;
    this.started = true;

    const touch = () => (this.lastActivity = Date.now());
    const events = ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'] as const;
    for (const e of events) document.addEventListener(e, touch, { passive: true });
    document.addEventListener('scroll', touch, { passive: true, capture: true });

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') this.flush(true);
      else touch();
    };
    document.addEventListener('visibilitychange', onVisibility);
    const onHide = () => this.flush(true);
    window.addEventListener('pagehide', onHide);

    let ticked = Date.now();
    const tick = setInterval(() => {
      const now = Date.now();
      const seconds = activeSeconds(
        Math.round((now - ticked) / 1000),
        now,
        this.lastActivity,
        document.visibilityState === 'visible',
      );
      ticked = now;
      this.buffer.addTime(this.place, seconds);
    }, TICK_MS);
    const flush = setInterval(() => this.flush(false), FLUSH_MS);

    const sub = this.router.events.subscribe((e) => {
      if (e instanceof NavigationEnd) this.navigated(e.urlAfterRedirects);
    });
    // The first navigation may already be done when the user's name arrives.
    this.navigated(this.router.url);

    this.destroyRef.onDestroy(() => {
      clearInterval(tick);
      clearInterval(flush);
      sub.unsubscribe();
      for (const e of events) document.removeEventListener(e, touch);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onHide);
    });
  }

  /** Records something the user did, at the place they are. `name` such as `ai.asked`; `target` an id, never typed text. */
  action(name: string, target?: string): void {
    if (!this.started) return;
    this.buffer.addAction(this.place, { name, target } satisfies UsageAction, Date.now());
  }

  private navigated(url: string): void {
    if (url === this.url) return;
    for (const a of actionsBetween(this.url, url)) {
      this.buffer.addAction(placeOf(url), a, Date.now());
    }
    this.url = url;
    this.place = placeOf(url);
    this.lastActivity = Date.now();
  }

  /** Sends what was gathered. `leaving`: the page is going away, so the call must outlive it. */
  private flush(leaving: boolean): void {
    if (this.buffer.empty) return;
    const events = this.buffer.drain(Date.now());
    for (let i = 0; i < events.length; i += BATCH) {
      this.http
        .post(
          this.root + recordUsage.PATH,
          { sessionId: this.sessionId, events: events.slice(i, i + BATCH) },
          { keepalive: leaving },
        )
        .subscribe({ error: () => undefined });
    }
  }
}

function newSessionId(): string {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `s-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
  );
}
