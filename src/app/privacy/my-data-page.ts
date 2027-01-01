// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MyDataBloc } from './my-data.bloc';

/** The page behind the link in the email with the copy of the user's data. */
@Component({
  selector: 'app-my-data-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [MyDataBloc],
  imports: [RouterLink],
  template: `
    <section class="panel" role="status">
      @switch (bloc.state().step) {
        @case ('saved') {
          <h1>The copy is saved</h1>
          <p>
            It is among the downloads of this device. It holds everything about you and your guests,
            so delete it when you no longer need it.
          </p>
          <a class="btn primary" routerLink="/settings/privacy">Privacy and data</a>
        }
        @case ('used') {
          <h1>This link does not work any more</h1>
          <p>Each link works once, for one hour, and only for the account it was sent to.</p>
          <a class="btn primary" routerLink="/settings/privacy">Get a new link</a>
        }
        @default {
          <h1>Your data</h1>
          <p>
            This saves a copy of everything about you on this device. Do it only on a device that is
            yours.
          </p>
          @if (bloc.state().step === 'later') {
            <p class="error-box" role="alert">
              You made several copies already. Please try again in an hour.
            </p>
          }
          @if (bloc.state().step === 'failed') {
            <p class="error-box" role="alert">
              The copy could not be made. Please try again in a few minutes. If it goes on, get a
              new link.
            </p>
          }
          <button
            type="button"
            class="btn primary"
            [disabled]="bloc.state().step === 'making'"
            (click)="bloc.add({ type: 'downloadPressed' })"
          >
            {{ bloc.state().step === 'making' ? 'Putting it together…' : 'Save my data here' }}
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
export class MyDataPage {
  protected readonly bloc = inject(MyDataBloc);
}
