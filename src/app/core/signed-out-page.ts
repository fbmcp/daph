// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { LEAVE, Session } from './session';

/** What a user sees who is signed out: after signing out, when the session ended, or when signing in did not work. */
@Component({
  selector: 'app-signed-out-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel" role="status">
      <h1>{{ text().title }}</h1>
      <p>{{ text().explanation }}</p>
      <button type="button" class="btn primary" (click)="go()">{{ text().button }}</button>
    </section>
  `,
  styles: `
    .panel {
      max-width: 420px;
      margin: 12vh auto 0;
      padding: 24px;
    }
    h1 {
      margin: 0 0 8px;
      font-size: 1.3rem;
    }
    p {
      margin: 0 0 20px;
    }
  `,
})
export class SignedOutPage {
  private readonly session = inject(Session);
  private readonly leave = inject(LEAVE);

  /** From the address: why this page is on screen, and the page to go back to. */
  readonly reason = input<string>();
  readonly from = input<string>();

  protected readonly text = computed(() => {
    switch (this.reason()) {
      case 'ended':
        return {
          title: 'You were signed out',
          explanation: 'Your session has ended. Sign in again to go on where you were.',
          button: 'Sign in',
        };
      case 'failed':
        return {
          title: 'Signing in did not work',
          explanation: 'It took too long, or it was started in another browser. Please try again.',
          button: 'Sign in',
        };
      case 'unreachable':
        return {
          title: 'The portal does not answer',
          explanation: 'Nothing is lost. Please try again in a moment.',
          button: 'Try again',
        };
      default:
        return {
          title: 'You are signed out',
          explanation: 'You can close this page.',
          button: 'Sign in',
        };
    }
  });

  protected go(): void {
    const page = this.from()?.startsWith('/') ? this.from()! : '/';
    // Loading the portal anew asks for the session again, which may well be there.
    if (this.reason() === 'unreachable') this.leave(new URL(page, location.origin).href);
    else void this.session.signIn(page);
  }
}
