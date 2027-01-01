// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnDestroy,
  output,
} from '@angular/core';
import { DomSanitizer } from '@angular/platform-browser';
import type { PlatformRequest } from '../data/models/platforms';
import { HousePlatformsBloc } from './house-platforms.bloc';
import {
  accountText,
  DECLINE_REASONS,
  moment,
  platformVerdict,
  requestFacts,
  requestTitle,
} from './platforms-model';

/** How often the tab looks for news while it is open. */
const LOOK_AGAIN = 10_000;

/**
 * The platforms tab of a house: guests who wait first, then how the house stands and what to do next. Its BLoC is the
 * house page's, which asks it whether to show the tab.
 */
@Component({
  selector: 'app-house-platforms',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(document:keydown.escape)': 'closeAccounts()' },
  template: `
    @if (bloc.state().message; as m) {
      <div class="note" [class.error-box]="m.kind === 'error'" role="status">{{ m.text }}</div>
    }

    @if (bloc.status(); as s) {
      @if (s.requests.length) {
        <section class="block">
          <div class="block-head">
            <h2>
              {{ s.requests.length }}
              {{ s.requests.length === 1 ? 'guest waits' : 'guests wait' }} for your answer
            </h2>
          </div>
          @for (r of s.requests; track r.id) {
            <article class="surface request">
              <div>
                <h3>{{ title(r) }}</h3>
                <p class="muted">{{ facts(r) }}</p>
                @if (r.clash) {
                  <p class="bad">{{ r.clash }}</p>
                }
              </div>
              @if (bloc.state().declining?.id === r.id) {
                <form class="decline" (submit)="$event.preventDefault(); decline()">
                  @if (r.kind === 'booking') {
                    <label>
                      <span class="faint">Why not</span>
                      <select
                        class="input"
                        (change)="
                          bloc.add({ type: 'declineChanged', reason: $any($event.target).value })
                        "
                      >
                        @for (o of reasons; track o.id) {
                          <option
                            [value]="o.id"
                            [selected]="o.id === bloc.state().declining?.reason"
                          >
                            {{ o.label }}
                          </option>
                        }
                      </select>
                    </label>
                    <label>
                      <span class="faint">Message to the guest</span>
                      <textarea
                        class="input"
                        rows="2"
                        maxlength="1000"
                        [value]="bloc.state().declining?.message"
                        (input)="
                          bloc.add({ type: 'declineChanged', message: $any($event.target).value })
                        "
                      ></textarea>
                    </label>
                  } @else {
                    <p class="muted">The booking then stays as it is.</p>
                  }
                  <div class="actions">
                    <button
                      type="button"
                      class="btn ghost small"
                      (click)="bloc.add({ type: 'declineCancelled' })"
                    >
                      Back
                    </button>
                    <button type="submit" class="btn small danger" [disabled]="bloc.state().busy">
                      Send the no
                    </button>
                  </div>
                </form>
              } @else {
                <div class="actions">
                  @if (r.kind !== 'inquiry') {
                    <button
                      type="button"
                      class="btn ghost small"
                      [disabled]="bloc.state().busy"
                      (click)="bloc.add({ type: 'declineOpened', request: r })"
                    >
                      Decline
                    </button>
                  }
                  <button
                    type="button"
                    class="btn primary small"
                    [disabled]="bloc.state().busy || !!r.clash"
                    (click)="accept(r)"
                  >
                    {{ r.kind === 'inquiry' ? 'Invite to book' : 'Accept' }}
                  </button>
                </div>
              }
            </article>
          }
        </section>
      }

      <section class="block">
        <div class="block-head">
          <div>
            <h2>{{ verdict() }}</h2>
            @if (times(); as t) {
              <p class="sub faint">{{ t }}</p>
            }
          </div>
          <div class="actions">
            @if (s.state === 'open') {
              <button
                type="button"
                class="btn ghost small"
                [disabled]="bloc.state().busy"
                (click)="takeOff()"
              >
                Take off the platforms
              </button>
              <button
                type="button"
                class="btn small"
                [class.primary]="!s.accounts.length"
                [disabled]="!s.ready || bloc.state().busy"
                (click)="bloc.add({ type: 'accountsPressed' })"
              >
                {{ s.accounts.length ? 'Manage accounts' : 'Link an account' }}
              </button>
            } @else if (!s.missing.length) {
              <button
                type="button"
                class="btn primary small"
                [disabled]="bloc.state().busy"
                (click)="bloc.add({ type: 'connectPressed' })"
              >
                {{ s.state === 'closed' ? 'Put it back' : 'Put it on the platforms' }}
              </button>
            }
          </div>
        </div>

        @if (s.error) {
          <div class="error-box">{{ s.error }} It is tried again by itself.</div>
        }
        @if (s.missing.length) {
          <div class="surface">
            <p>The platforms need these details of the house first:</p>
            <ul>
              @for (m of s.missing; track m.field) {
                <li>{{ m.text }}</li>
              }
            </ul>
            <button type="button" class="btn primary small" (click)="editHouse.emit()">
              Add them
            </button>
          </div>
        }
        @if (s.accounts.length) {
          <div class="panel">
            <table class="table">
              <thead>
                <tr>
                  <th>Account</th>
                  <th>State</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                @for (a of s.accounts; track a.id) {
                  @let t = account(a);
                  <tr>
                    <td>{{ a.platform }}</td>
                    <td>
                      <span class="state" [class]="t.tone"><i></i>{{ t.word }}</span>
                    </td>
                    <td class="muted">{{ t.help }}</td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        }
        <p class="faint how">
          The platforms get this house's free nights and prices. Bookings made there appear here by
          themselves, and are changed there. A guest's details are never sent out.
        </p>
      </section>
    } @else if (bloc.read.error()) {
      <div class="error-box">How the house stands on the platforms could not be read.</div>
    } @else {
      <div class="skeleton" style="height: 120px"></div>
    }

    @if (page(); as url) {
      <div class="backdrop" (click)="closeAccounts()"></div>
      <section class="sheet panel" role="dialog" aria-modal="true" aria-label="Your accounts">
        <header>
          <div>
            <h2>Your accounts</h2>
            <p class="muted">
              Press “Create” to add your account, match it to this house and switch it on. For
              Airbnb, choose “Payout Amount” as the booking amount.
            </p>
          </div>
          <button type="button" class="btn primary small" (click)="closeAccounts()">Done</button>
        </header>
        <iframe
          title="Link Airbnb or Booking.com"
          sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox"
          referrerpolicy="no-referrer"
          [src]="url"
        ></iframe>
      </section>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: var(--sp-6);
    }
    .request {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: var(--sp-4);
      flex-wrap: wrap;
      margin-bottom: var(--sp-3);
    }
    h3,
    p {
      margin: 0;
    }
    .bad,
    .danger {
      color: var(--danger);
    }
    .actions {
      display: flex;
      gap: 6px;
      justify-content: flex-end;
    }
    .decline {
      display: flex;
      flex-direction: column;
      gap: var(--sp-3);
      width: min(420px, 100%);
    }
    .decline label {
      display: grid;
      gap: 4px;
    }
    textarea.input {
      resize: vertical;
      font: inherit;
    }
    ul {
      margin: var(--sp-3) 0;
      padding-left: var(--sp-5);
    }
    .state {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      white-space: nowrap;
    }
    .state i {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: var(--warn);
    }
    .state.ok i {
      background: var(--ok);
    }
    .state.bad i {
      background: var(--danger);
    }
    .how {
      margin-top: var(--sp-3);
      font-size: var(--fs-xs);
    }
    .note {
      padding: 10px 14px;
      border-radius: var(--r-sm);
      border: 1px solid var(--line);
    }
    .backdrop {
      position: fixed;
      inset: 0;
      z-index: 80;
      background: color-mix(in srgb, var(--bg) 60%, transparent);
      backdrop-filter: blur(2px);
    }
    .sheet {
      position: fixed;
      z-index: 81;
      inset: 24px;
      display: flex;
      flex-direction: column;
      box-shadow: var(--shadow-lg, 0 20px 60px rgb(0 0 0 / 0.25));
    }
    .sheet header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: var(--sp-4);
      padding: var(--sp-4) var(--sp-5);
      border-bottom: 1px solid var(--line);
    }
    .sheet h2 {
      margin: 0;
      font-size: var(--fs-xl);
    }
    iframe {
      flex: 1;
      width: 100%;
      border: 0;
      background: white;
    }
  `,
})
export class HousePlatforms implements OnDestroy {
  protected readonly bloc = inject(HousePlatformsBloc);
  private readonly sanitizer = inject(DomSanitizer);

  /** The data clock's today, ISO date. */
  readonly today = input.required<string>();
  /** The house's form is needed for the missing details. */
  readonly editHouse = output<void>();

  protected readonly reasons = DECLINE_REASONS;
  protected readonly title = requestTitle;
  protected readonly account = accountText;
  protected readonly verdict = computed(() => {
    const s = this.bloc.status();
    return s ? platformVerdict(s) : '';
  });
  /** When the platforms were last told and last asked. */
  protected readonly times = computed(() => {
    const s = this.bloc.status();
    if (!s?.state) return '';
    const now = new Date();
    return [
      s.waiting ? 'Changes are on their way' : '',
      s.lastSentAt ? `Last sent ${moment(s.lastSentAt, now)}` : '',
      s.lastCheckedAt ? `last checked for bookings ${moment(s.lastCheckedAt, now)}` : '',
    ]
      .filter(Boolean)
      .join(' · ');
  });
  /** Safe to trust: the BLoC lets only the https account page through, and the frame is sandboxed. */
  protected readonly page = computed(() => {
    const url = this.bloc.state().page;
    return url ? this.sanitizer.bypassSecurityTrustResourceUrl(url) : null;
  });

  private readonly timer = setInterval(() => this.bloc.add({ type: 'ticked' }), LOOK_AGAIN);

  ngOnDestroy(): void {
    clearInterval(this.timer);
    this.closeAccounts();
  }

  protected facts(r: PlatformRequest): string {
    return requestFacts(r, this.today(), new Date());
  }

  protected accept(r: PlatformRequest): void {
    const ask =
      r.kind === 'inquiry'
        ? `Invite ${r.guestName} to book? The dates are kept from other guests meanwhile.`
        : `Accept: ${requestTitle(r)}, ${this.facts(r)}?`;
    if (confirm(ask)) this.bloc.add({ type: 'acceptPressed', request: r });
  }

  protected decline(): void {
    this.bloc.add({ type: 'declinePressed' });
  }

  protected takeOff(): void {
    if (
      confirm(
        'Take this house off the platforms? All its nights close there. Bookings already made stay.',
      )
    )
      this.bloc.add({ type: 'takeOffPressed' });
  }

  protected closeAccounts(): void {
    if (this.bloc.state().page) this.bloc.add({ type: 'accountsClosed' });
  }
}
