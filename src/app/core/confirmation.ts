// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { Injectable, signal } from '@angular/core';

/** Tells the portal's window that the user has signed in again in the small one. */
export const CONFIRMED = 'daph.confirmed';

/**
 * A service asked for the second step again before a change. The request waits here until the user has given it, so
 * that nothing they typed is lost. Several requests share one question.
 */
@Injectable({ providedIn: 'root' })
export class Confirmation {
  private waiting: ((yes: boolean) => void)[] = [];
  private readonly asked = signal(false);
  readonly asking = this.asked.asReadonly();

  /** True once the user has signed in again, false when they would rather not. */
  ask(): Promise<boolean> {
    return new Promise((answer) => {
      this.waiting.push(answer);
      this.asked.set(true);
    });
  }

  answer(yes: boolean): void {
    const waiting = this.waiting;
    this.waiting = [];
    this.asked.set(false);
    for (const answer of waiting) answer(yes);
  }
}
