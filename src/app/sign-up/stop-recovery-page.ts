// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { StopRecoveryBloc } from './stop-recovery.bloc';

/** "This was not me": the page behind the link in the warning. It asks first, because mail programs open links too. */
@Component({
  selector: 'app-stop-recovery-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [StopRecoveryBloc],
  imports: [RouterLink],
  template: `
    <section class="panel" role="status">
      @switch (bloc.state().step) {
        @case ('stopped') {
          <h1>It is stopped</h1>
          <p>
            Your sign-in stays as it is. Somebody may know your password or read your emails: change
            both passwords now.
          </p>
          <a class="btn primary" routerLink="/settings/account">Go to my account</a>
        }
        @case ('unknown') {
          <h1>There is nothing to stop</h1>
          <p>This link was used before, or the time is over. Sign in to see whether all is well.</p>
          <a class="btn primary" routerLink="/settings/account">Go to my account</a>
        }
        @default {
          <h1>Keep your sign-in as it is?</h1>
          <p>
            Somebody told us that you have lost your second step, and asked for a new one. If that
            was not you, stop it here.
          </p>
          @if (bloc.state().step === 'failed') {
            <p class="error-box" role="alert">
              It is not stopped yet. Please try again in a moment.
            </p>
          }
          <button
            type="button"
            class="btn primary"
            [disabled]="bloc.state().step === 'stopping'"
            (click)="bloc.add({ type: 'stopPressed' })"
          >
            It was not me: stop it
          </button>
        }
      }
    </section>
  `,
  styles: `
    .panel {
      max-width: 460px;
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
export class StopRecoveryPage {
  protected readonly bloc = inject(StopRecoveryBloc);
}
