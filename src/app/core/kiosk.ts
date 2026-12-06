// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { Injectable, inject, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';

/** Fewest seconds between two dashboards in a rotation, so a typo cannot flicker a screen. */
export const MIN_ROTATE_SECONDS = 10;

/** Whether the `kiosk` query parameter asks for TV mode (`kiosk=1`, `true` or bare `kiosk`). */
export function isKiosk(value: unknown): boolean {
  if (value === null || value === undefined || value === false) return false;
  const v = String(value).trim().toLowerCase();
  return v === '' || v === '1' || v === 'true' || v === 'on';
}

/** The `rotate` query parameter in seconds, or 0 for no rotation. */
export function rotateSeconds(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.max(MIN_ROTATE_SECONDS, Math.round(n));
}

/** The dashboard that follows `current` in `ids`, wrapping around; the first one if unknown. */
export function nextDashboard(ids: readonly string[], current: string | null): string | null {
  if (ids.length === 0) return null;
  const i = current === null ? -1 : ids.indexOf(current);
  return ids[(i + 1) % ids.length]!;
}

/** The URL query string for opening a path in TV mode. */
export function kioskParams(rotate = 0): Record<string, string> {
  return rotate > 0 ? { kiosk: '1', rotate: String(rotateSeconds(rotate)) } : { kiosk: '1' };
}

/**
 * TV mode for NOC screens: `?kiosk=1` hides the header and the page controls. The flag lives in the
 * URL, so a screen survives a reload, and links inside the page keep it (queryParamsHandling).
 */
@Injectable({ providedIn: 'root' })
export class Kiosk {
  private readonly router = inject(Router);
  private readonly state = signal(this.read());

  /** Whether the current page is shown in TV mode. */
  readonly active = this.state.asReadonly();

  /** Seconds between dashboards, 0 when the screen stays on one dashboard. */
  readonly rotate = signal(this.readRotate());

  constructor() {
    this.router.events.subscribe((e) => {
      if (!(e instanceof NavigationEnd)) return;
      this.state.set(this.read());
      this.rotate.set(this.readRotate());
    });
  }

  private read(): boolean {
    return isKiosk(this.router.parseUrl(this.router.url).queryParams['kiosk']);
  }

  private readRotate(): number {
    return rotateSeconds(this.router.parseUrl(this.router.url).queryParams['rotate']);
  }
}
