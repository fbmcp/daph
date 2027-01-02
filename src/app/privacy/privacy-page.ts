// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Access } from '../core/access';
import { guestMessages, ownHousesPortal, PORTAL_CONFIG } from '../core/config';
import { AiAgreement } from '../houses/ai-agreement';
import { PrivacyBloc } from './privacy.bloc';
import { keptRows, moment } from './words';

/** Settings > Privacy and data. */
@Component({
  selector: 'app-privacy-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [PrivacyBloc],
  imports: [RouterLink, AiAgreement],
  template: `
    <div class="intro">
      <h2>Privacy and data</h2>
      <p class="muted">What is kept about you, for how long, and how you get or delete it.</p>
    </div>

    @if (bloc.available()) {
      @if (account(); as a) {
        @if (bloc.newTerms(); as t) {
          <section class="panel">
            <h3>{{ t.accepted ? 'Our terms have changed' : 'Our terms' }}</h3>
            <p>
              Please read the
              <a [href]="t.page" target="_blank" rel="noopener noreferrer">terms</a>, the
              <a [href]="t.agreement" target="_blank" rel="noopener noreferrer"
                >agreement about your guests' data</a
              >
              and the
              <a [href]="t.privacy" target="_blank" rel="noopener noreferrer">privacy notice</a>.
            </p>
            <button
              type="button"
              class="btn primary"
              [disabled]="!!state().busy"
              (click)="bloc.add({ type: 'termsAccepted', version: t.version })"
            >
              I have read them and agree to the terms and the agreement
            </button>
            @if (problem('terms'); as p) {
              <p class="error-box" role="alert">{{ p }}</p>
            }
          </section>
        }

        <section class="panel">
          <h3>Get a copy of your data</h3>
          <p>
            We send a link to {{ a.email ?? 'your email address' }}. It works once, for one hour.
            The copy opens in Excel, Numbers or Google Sheets. It also holds what you keep about
            your guests, so look after it.
          </p>
          @if (state().linkSent) {
            <p role="status">The link is on its way. Look into your mailbox.</p>
          }
          <button
            type="button"
            class="btn"
            [disabled]="!!state().busy"
            (click)="bloc.add({ type: 'linkPressed' })"
          >
            {{ state().linkSent ? 'Send another link' : 'Send me the link' }}
          </button>
          @if (problem('link'); as p) {
            <p class="error-box" role="alert">{{ p }}</p>
          }
        </section>
      } @else if (bloc.account.error()) {
        <p class="error-box" role="alert">Your account could not be read.</p>
        <button type="button" class="btn small" (click)="bloc.account.reload()">Try again</button>
      } @else {
        <div class="skeleton" style="height: 120px"></div>
      }
    }

    <section class="panel">
      <h3>How long it is kept</h3>
      <p>
        Your account and what you enter stay until you delete them.
        {{
          bloc.available()
            ? 'This is deleted by itself:'
            : 'This is deleted by itself, where it exists:'
        }}
      </p>
      @if (bloc.periods.hasValue()) {
        <table class="table">
          <tbody>
            @for (r of rows(); track r.what) {
              <tr>
                <td>{{ r.what }}</td>
                <td class="time">{{ r.time }}</td>
              </tr>
            }
          </tbody>
        </table>
      } @else if (bloc.periods.error()) {
        <p class="error-box" role="alert">The list could not be loaded.</p>
        <button type="button" class="btn small" (click)="bloc.periods.reload()">Try again</button>
      } @else {
        <div class="skeleton" style="height: 120px"></div>
      }
    </section>

    @if (owns()) {
      <app-ai-agreement kind="reviews" [settings]="true" />
      @if (messages) {
        <app-ai-agreement kind="messages" [settings]="true" />
      }
    }

    <section class="panel">
      <h3>To read</h3>
      <ul>
        @if (account()?.terms; as t) {
          <li>
            <a [href]="t.privacy" target="_blank" rel="noopener noreferrer">Privacy notice</a>
          </li>
          <li>
            <a [href]="t.page" target="_blank" rel="noopener noreferrer">Terms</a>
            @if (t.accepted && t.acceptedAt) {
              <span class="muted">You agreed on {{ time(t.acceptedAt) }}.</span>
            }
          </li>
          <li>
            <a [href]="t.agreement" target="_blank" rel="noopener noreferrer"
              >Agreement about your guests' data</a
            >
          </li>
          <li>
            <a [href]="t.suppliers" target="_blank" rel="noopener noreferrer"
              >Companies that help us run this</a
            >
          </li>
          <li>
            <a [href]="t.guestNotice" target="_blank" rel="noopener noreferrer"
              >Privacy notice to give to your guests</a
            >
          </li>
        }
        <li><a routerLink="/cookies">Cookies</a></li>
      </ul>
    </section>

    @if (account(); as a) {
      <section class="panel">
        <h3>Delete your account</h3>
        @if (a.deletedAt; as at) {
          <p>
            <strong>Your account is deleted on {{ time(at) }}.</strong> Until then you can keep it.
            After that nobody can bring it back.
          </p>
          <button
            type="button"
            class="btn primary"
            [disabled]="!!state().busy"
            (click)="bloc.add({ type: 'keepPressed' })"
          >
            Keep my account
          </button>
        } @else if (a.staff) {
          <p>You help to run this portal. Ask another admin to remove your account.</p>
        } @else if (!state().asking) {
          <p>It deletes everything about you. You have 72 hours to change your mind.</p>
          <button
            type="button"
            class="btn bad"
            [disabled]="!!state().busy"
            (click)="bloc.add({ type: 'deletePressed' })"
          >
            Delete my account
          </button>
        } @else {
          <p>72 hours from now, this happens and cannot be undone:</p>
          <ul>
            @if (owns()) {
              <li>
                Your houses are taken off Airbnb, Booking.com and the other platforms. What happens
                to the listings there, you decide there.
              </li>
              <li>
                Bookings that guests have made <strong>stay valid</strong>. You still have to host
                these guests, or cancel on the platform.
                <a routerLink="/calendar">See who is still to come</a>
              </li>
              <li>
                Your houses, bookings, tenants, money, messages and reviews are deleted. If the tax
                office may ask for your figures, get a copy of your data first.
              </li>
              <li>The people who help you lose their access to your houses.</li>
              <li>
                Houses that you own together with others stay with them, with everything in them.
              </li>
            }
            <li>Houses of others that you help with are no longer shown to you.</li>
            <li>Your boards, reports and your account are deleted.</li>
          </ul>
          <p>For security, the log of sign-ins still has your email address for 90 days.</p>
          <label class="check">
            <input
              type="checkbox"
              [checked]="state().understood"
              (change)="bloc.add({ type: 'understoodToggled' })"
            />
            I understand that this cannot be undone.
          </label>
          <div class="actions">
            <button
              type="button"
              class="btn"
              [disabled]="!!state().busy"
              (click)="bloc.add({ type: 'deleteCancelled' })"
            >
              Cancel
            </button>
            <button
              type="button"
              class="btn bad"
              [disabled]="!!state().busy || !state().understood"
              (click)="bloc.add({ type: 'deleteConfirmed' })"
            >
              Delete my account in 72 hours
            </button>
          </div>
        }
        @if (problem('delete') ?? problem('keep'); as p) {
          <p class="error-box" role="alert">{{ p }}</p>
        }
      </section>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .intro p {
      margin: 4px 0 0;
    }
    .panel {
      padding: 16px;
    }
    h3 {
      margin: 0 0 4px;
    }
    .panel p {
      margin: 0 0 12px;
      max-width: 70ch;
    }
    .panel .error-box {
      margin: 12px 0 0;
    }
    ul {
      margin: 0 0 12px;
      padding-left: 20px;
      max-width: 70ch;
    }
    li {
      margin: 4px 0;
    }
    .time {
      white-space: nowrap;
      text-align: right;
    }
    .check {
      display: flex;
      gap: 8px;
      margin-bottom: 12px;
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .bad {
      color: var(--danger);
    }
  `,
})
export class PrivacyPage {
  protected readonly bloc = inject(PrivacyBloc);
  protected readonly state = this.bloc.state;
  protected readonly time = moment;
  private readonly access = inject(Access);
  private readonly config = inject(PORTAL_CONFIG);
  private readonly housesHere = ownHousesPortal(this.config);
  protected readonly messages = guestMessages(this.config);

  /** They have houses of their own, or may. Who only helps others has none. */
  protected readonly owns = computed(() => this.housesHere && this.access.may('data.read'));
  protected readonly account = computed(() =>
    this.bloc.account.hasValue() ? this.bloc.account.value() : null,
  );
  protected readonly rows = computed(() =>
    this.bloc.periods.hasValue() ? keptRows(this.bloc.periods.value()) : [],
  );

  protected problem(of: 'link' | 'terms' | 'delete' | 'keep'): string | null {
    const p = this.state().problem;
    return p?.of === of ? p.text : null;
  }
}
