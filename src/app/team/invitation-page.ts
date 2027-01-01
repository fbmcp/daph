// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { portalName } from '../core/brand';
import { PORTAL_CONFIG } from '../core/config';
import { InvitationBloc } from './invitation.bloc';

/** Where the link of an invitation leads. It asks first: mail programs open links too, and the account may be the wrong one. */
@Component({
  selector: 'app-invitation-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [InvitationBloc],
  imports: [RouterLink],
  template: `
    <section class="panel" role="status">
      @switch (bloc.state().step) {
        @case ('none') {
          <h1>There is no invitation here</h1>
          <p>Open the link in the email again, in this browser.</p>
          <a class="btn primary" routerLink="/">Go to {{ portal }}</a>
        }
        @case ('over') {
          <h1>This invitation is over</h1>
          <p>
            It was used before, taken back, or is older than 7 days. Ask for a new one if you still
            need it.
          </p>
          <a class="btn primary" routerLink="/">Go to {{ portal }}</a>
        }
        @case ('refused') {
          <h1>Not with this account</h1>
          <p>{{ bloc.state().problem }}</p>
          <div class="actions">
            <button
              type="button"
              class="btn primary"
              (click)="bloc.add({ type: 'otherAccountPressed' })"
            >
              Sign out
            </button>
            <button type="button" class="btn" (click)="bloc.add({ type: 'declinePressed' })">
              Forget the invitation
            </button>
          </div>
        }
        @default {
          <h1>Accept this invitation?</h1>
          @if (bloc.signedIn()) {
            <p>
              Somebody at {{ portal }} asks you to help with their houses, or to own houses together
              with them. The email says which. You see what they share with you, and they see that
              you accepted.
            </p>
            @if (bloc.state().step === 'failed') {
              <p class="error-box" role="alert">It did not work. Please try again in a moment.</p>
            }
            <div class="actions">
              <button
                type="button"
                class="btn primary"
                [disabled]="bloc.state().step === 'accepting'"
                (click)="bloc.add({ type: 'acceptPressed' })"
              >
                {{ bloc.state().step === 'accepting' ? 'One moment…' : 'Accept' }}
              </button>
              <button type="button" class="btn" (click)="bloc.add({ type: 'declinePressed' })">
                No, thank you
              </button>
            </div>
          } @else {
            <p>
              Somebody at {{ portal }} asks you to help with their houses, or to own houses together
              with them. Sign in with the email address that got the invitation, or create an
              account for it.
            </p>
            <div class="actions">
              <a class="btn primary" routerLink="/sign-up">Create an account</a>
              <button type="button" class="btn" (click)="bloc.add({ type: 'signInPressed' })">
                I have an account
              </button>
            </div>
          }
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
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
  `,
})
export class InvitationPage {
  protected readonly bloc = inject(InvitationBloc);
  protected readonly portal = portalName(inject(PORTAL_CONFIG).brand);
}
