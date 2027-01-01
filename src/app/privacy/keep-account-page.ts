// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { KeepAccountBloc } from './keep-account.bloc';

/** "Stop it": the page behind the link in the warning. It asks first, because mail programs open links too. */
@Component({
  selector: 'app-keep-account-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [KeepAccountBloc],
  imports: [RouterLink],
  template: `
    <section class="panel" role="status">
      @switch (bloc.state().step) {
        @case ('kept') {
          <h1>Your account stays</h1>
          <p>
            Nothing was deleted. If you did not ask for the deletion, somebody else was in your
            account: change your password now.
          </p>
          <a class="btn primary" routerLink="/settings/account">Go to my account</a>
        }
        @case ('unknown') {
          <h1>There is nothing to stop</h1>
          <p>It was stopped before, or the time is over. Sign in to see whether all is well.</p>
          <a class="btn primary" routerLink="/settings/privacy">Go to my account</a>
        }
        @default {
          <h1>Keep your account?</h1>
          <p>Your account is about to be deleted, with everything in it. You can stop that here.</p>
          @if (bloc.state().step === 'failed') {
            <p class="error-box" role="alert">
              It is not stopped yet. Please try again in a moment.
            </p>
          }
          <button
            type="button"
            class="btn primary"
            [disabled]="bloc.state().step === 'stopping'"
            (click)="bloc.add({ type: 'keepPressed' })"
          >
            Keep my account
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
export class KeepAccountPage {
  protected readonly bloc = inject(KeepAccountBloc);
}
