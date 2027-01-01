// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Access } from '../core/access';
import { PORTAL_CONFIG } from '../core/config';
import { Session } from '../core/session';
import { relativeTime } from './format';
import { SignInsBloc } from './sign-ins.bloc';

/** Settings > Profile and security. The sign-in server keeps the password and the second step, so its own page changes them. */
@Component({
  selector: 'app-account-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [SignInsBloc],
  template: `
    <div class="intro">
      <h2>Profile and security</h2>
      @if (access.userName(); as name) {
        <p class="muted">You are signed in as {{ name }}.</p>
      }
    </div>
    <section class="panel">
      <p>
        Change your password, or add a passkey, an authenticator app or new recovery codes. For
        another email address, write to the people who run this portal.
      </p>
      <div class="actions">
        @if (accountUrl) {
          <a class="btn primary" [href]="accountUrl" target="_blank" rel="noopener noreferrer">
            Open my account
          </a>
        }
        <button type="button" class="btn" (click)="leave()">Sign out</button>
      </div>
      @if (session.signOutFailed()) {
        <p class="problem" role="alert">You are still signed in. Please try again in a moment.</p>
      }
    </section>
    <section class="panel">
      <h3>Where you are signed in</h3>
      <p>If you do not know one of these, sign it out and change your password.</p>
      @if (signIns.list.hasValue()) {
        <ul>
          @for (s of signIns.list.value(); track s.id) {
            <li>
              <div>
                <strong>{{ s.browser }}</strong>
                <span class="muted">
                  Signed in {{ ago(s.signedInAt) }}, last used {{ ago(s.lastSeenAt) }}
                </span>
              </div>
              @if (s.current) {
                <span class="muted">This browser</span>
              } @else {
                <button
                  type="button"
                  class="btn small"
                  [attr.aria-label]="'Sign out ' + s.browser"
                  [disabled]="signIns.state().ending !== null"
                  (click)="signIns.add({ type: 'endPressed', id: s.id })"
                >
                  {{ signIns.state().ending === s.id ? 'Signing out…' : 'Sign out' }}
                </button>
              }
            </li>
          }
        </ul>
      } @else if (signIns.list.error()) {
        <p class="problem" role="alert">The list could not be loaded.</p>
        <button type="button" class="btn small" (click)="signIns.list.reload()">Try again</button>
      } @else {
        <div class="skeleton" style="height: 60px"></div>
      }
      @if (signIns.state().failed) {
        <p class="problem" role="alert">It is still signed in. Please try again in a moment.</p>
      }
    </section>
  `,
  styles: `
    .intro {
      margin-bottom: 16px;
    }
    .intro p {
      margin: 4px 0 0;
    }
    .panel {
      padding: 16px;
      margin-bottom: 16px;
    }
    h3 {
      margin: 0 0 4px;
    }
    ul {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    li {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 0;
      border-top: 1px solid var(--border);
    }
    li div {
      display: flex;
      flex-direction: column;
    }
    .panel .problem {
      margin: 12px 0 0;
      color: var(--danger);
    }
    .panel p {
      margin: 0 0 16px;
    }
    .actions {
      display: flex;
      gap: 8px;
      flex-wrap: wrap;
    }
  `,
})
export class AccountSettings {
  protected readonly access = inject(Access);
  protected readonly session = inject(Session);
  protected readonly signIns = inject(SignInsBloc);
  protected readonly ago = relativeTime;
  private readonly signInUrl = inject(PORTAL_CONFIG).signInUrl;
  protected readonly accountUrl = this.signInUrl && this.signInUrl + '/account';

  protected leave(): void {
    void this.session.signOut();
  }
}
