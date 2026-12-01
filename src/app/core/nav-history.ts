// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, signal } from '@angular/core';
import { NavigationEnd, NavigationStart, Router } from '@angular/router';

/**
 * The app's own history, so back and forward buttons know when they can move. The browser does not
 * say whether a forward step exists; this follows Angular's navigation ids (kept in history.state).
 */
@Injectable({ providedIn: 'root' })
export class NavHistory {
  private readonly router = inject(Router);
  private readonly stack = signal<number[]>([]);
  private readonly index = signal(-1);

  readonly canBack = computed(() => this.index() > 0);
  readonly canForward = computed(() => this.index() < this.stack().length - 1);

  constructor() {
    let restored: number | undefined;
    let replace = false;
    this.router.events.subscribe((e) => {
      if (e instanceof NavigationStart) {
        restored = e.navigationTrigger === 'popstate' ? e.restoredState?.navigationId : undefined;
        replace = !!this.router.getCurrentNavigation()?.extras.replaceUrl;
      } else if (e instanceof NavigationEnd) {
        const stack = this.stack();
        const at = restored === undefined ? -1 : stack.indexOf(restored);
        if (at >= 0) {
          this.index.set(at);
        } else if (replace && this.index() >= 0) {
          this.stack.set(stack.map((id, i) => (i === this.index() ? e.id : id)));
        } else {
          this.stack.set([...stack.slice(0, this.index() + 1), e.id]);
          this.index.set(this.index() + 1);
        }
      }
    });
  }

  back(): void {
    if (this.canBack()) history.back();
  }

  forward(): void {
    if (this.canForward()) history.forward();
  }
}
