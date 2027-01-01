// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component } from '@angular/core';

/** What this site keeps in the browser. Everybody may read it, also without an account. */
@Component({
  selector: 'app-cookies-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article>
      <h1>Cookies</h1>
      <p>
        This site uses only the cookies it needs to sign you in. There is no advertising, no
        tracking and no cookie of another company. That is why you were not asked.
      </p>

      <h2>Cookies</h2>
      <table class="table">
        <thead>
          <tr>
            <th>Name</th>
            <th>What it is for</th>
            <th>How long</th>
          </tr>
        </thead>
        <tbody>
          @for (c of cookies; track c.name) {
            <tr>
              <td>
                <code>{{ c.name }}</code>
              </td>
              <td>{{ c.why }}</td>
              <td>{{ c.ends }}</td>
            </tr>
          }
        </tbody>
      </table>

      <h2>Kept in your browser, never sent as a cookie</h2>
      <ul>
        <li>A key that proves that requests come from this browser. It goes when you sign out.</li>
        <li>
          Who used this browser last, so that the next person does not see what you left here.
        </li>
        <li>
          What you chose: light or dark, the city you look at, how wide the assistant is, and
          questions you saved.
        </li>
        <li>
          Your conversation with the assistant, and notices you closed. They go when you close the
          tab.
        </li>
        <li>An invitation you opened but have not accepted yet, for at most seven days.</li>
        <li>
          The day your account is deleted, if you asked for that, so that this browser forgets you
          too.
        </li>
      </ul>
      <p>You can delete all of this in your browser's settings. You are signed out then.</p>
    </article>
  `,
  styles: `
    article {
      max-width: 760px;
      margin: 24px auto;
    }
    h2 {
      margin-top: 28px;
    }
    li {
      margin: 6px 0;
    }
    code {
      white-space: nowrap;
    }
  `,
})
export class CookiesPage {
  protected readonly cookies = COOKIES;
}

const COOKIES = [
  {
    name: '__Host-fbmcp-session',
    why: 'Shows that you are signed in.',
    ends: 'Until you sign out or close the browser',
  },
  {
    name: '__Host-fbmcp-sign-in',
    why: 'Belongs to one sign-in, so that nobody else can finish it.',
    ends: 'Until the sign-in is done, a few minutes at most',
  },
  {
    name: 'AUTH_SESSION_ID, KC_…, KEYCLOAK_IDENTITY',
    why: 'Set by our own sign-in page: they remember the sign-in while you give your password and second step.',
    ends: 'Until you sign out or close the browser',
  },
  {
    name: 'KEYCLOAK_SESSION',
    why: 'Set by our own sign-in page: lets it notice that you signed out somewhere else.',
    ends: 'Until you sign out, ten hours at most',
  },
] as const;
