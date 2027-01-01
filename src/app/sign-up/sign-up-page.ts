// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { portalName } from '../core/brand';
import { PORTAL_CONFIG } from '../core/config';
import { SignUpBloc } from './sign-up.bloc';

/** Where a visitor asks for an account. The password and the second step are set at the sign-in server, after the email. */
@Component({
  selector: 'app-sign-up-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [SignUpBloc],
  imports: [RouterLink],
  template: `
    <section class="panel">
      @switch (state().step) {
        @case ('loading') {
          <div class="skeleton" style="height: 240px"></div>
        }
        @case ('unreachable') {
          <h1>The portal does not answer</h1>
          <p>Please try again in a moment.</p>
          <button type="button" class="btn primary" (click)="bloc.add({ type: 'againPressed' })">
            Try again
          </button>
        }
        @case ('closed') {
          <h1>Sign-up is closed</h1>
          <p>New accounts are made by the people who run this portal.</p>
          <a class="btn" routerLink="/">Sign in</a>
        }
        @case ('sent') {
          <div role="status">
            <h1>Look into your mailbox</h1>
            <p>
              We have written to <strong>{{ state().email }}</strong>. Open the link in the email to
              go on. It is good for one day.
            </p>
            <p class="muted">Nothing there after a few minutes? Look into the spam folder too.</p>
          </div>
          <button type="button" class="btn" (click)="bloc.add({ type: 'againPressed' })">
            Send it again
          </button>
        }
        @default {
          <h1>Create an account</h1>
          @if (state().invited) {
            <p class="muted">
              Use the email address that got the invitation. It waits here until you have signed in.
            </p>
          }
          <form (submit)="send($event)">
            <label class="field">
              <span>Email address</span>
              <input
                class="input"
                type="email"
                name="email"
                autocomplete="email"
                required
                maxlength="254"
                [value]="state().email"
                (input)="bloc.add({ type: 'emailTyped', email: $any($event.target).value })"
              />
            </label>

            <fieldset>
              <legend>Besides your password you sign in with</legend>
              @for (way of ways; track way.id) {
                <label class="way">
                  <input
                    type="radio"
                    name="factor"
                    [value]="way.id"
                    [checked]="state().factor === way.id"
                    (change)="bloc.add({ type: 'factorPicked', factor: way.id })"
                  />
                  <span
                    ><strong>{{ way.name }}</strong> <span class="muted">{{ way.text }}</span></span
                  >
                </label>
              }
            </fieldset>

            <label class="way">
              <input
                type="checkbox"
                name="terms"
                required
                [checked]="state().accepted"
                (change)="bloc.add({ type: 'termsToggled' })"
              />
              <span>
                I accept the
                <a [href]="state().offer?.terms" target="_blank" rel="noopener noreferrer">terms</a>
                and have read the
                <a [href]="state().offer?.privacy" target="_blank" rel="noopener noreferrer"
                  >privacy notice</a
                >.
              </span>
            </label>

            @if (state().problem; as problem) {
              <p class="error-box" role="alert">{{ problem }}</p>
            }
            <button type="submit" class="btn primary" [disabled]="state().step === 'sending'">
              {{ state().step === 'sending' ? 'One moment…' : 'Go on' }}
            </button>
          </form>
          <p class="muted">Do you have an account at {{ portal }}? <a routerLink="/">Sign in</a></p>
        }
      }
    </section>
  `,
  styles: `
    .panel {
      max-width: 460px;
      margin: 8vh auto 0;
      padding: 24px;
    }
    h1 {
      margin: 0 0 12px;
      font-size: 1.3rem;
    }
    form {
      display: flex;
      flex-direction: column;
      gap: 16px;
      margin-bottom: 20px;
    }
    .field {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }
    fieldset {
      display: flex;
      flex-direction: column;
      gap: 10px;
      margin: 0;
      padding: 0;
      border: 0;
    }
    legend {
      margin-bottom: 8px;
      padding: 0;
    }
    .way {
      display: flex;
      align-items: flex-start;
      gap: 10px;
    }
    .way input {
      flex: none;
      margin-top: 4px;
    }
    form p {
      margin: 0;
    }
  `,
})
export class SignUpPage {
  protected readonly bloc = inject(SignUpBloc);
  protected readonly state = this.bloc.state;
  protected readonly portal = portalName(inject(PORTAL_CONFIG).brand);
  protected readonly ways = [
    {
      id: 'passkey',
      name: 'A passkey',
      text: 'Your fingerprint, face or PIN on this device. The safest choice.',
    },
    {
      id: 'app',
      name: 'An authenticator app',
      text: 'It shows a new code on your phone every 30 seconds.',
    },
  ] as const;

  protected send(event: Event): void {
    event.preventDefault();
    this.bloc.add({ type: 'sendPressed' });
  }
}
