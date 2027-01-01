// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { A11yModule } from '@angular/cdk/a11y';
import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { guestMessages, PORTAL_CONFIG } from '../core/config';
import type { Rent, StayContact, Tenancy } from '../data/models/houses';
import { GuestData } from './guest-data';
import { nextRent, platformLink } from './record-facts';
import { day, daysBetween, weekday } from './words';
import { stayFacts, StayHead, StayRecord } from './stay';

/**
 * A booking or a tenancy, over the calendar it was clicked in. It holds nothing itself: the page's BLoC says which one
 * is open. Escape, the backdrop or the cross closes it.
 */
@Component({
  selector: 'app-stay-details',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [A11yModule, RouterLink, GuestData],
  host: { '(document:keydown.escape)': 'closed.emit()' },
  template: `
    <div class="backdrop" (click)="closed.emit()"></div>
    <section
      class="card panel"
      role="dialog"
      aria-modal="true"
      aria-labelledby="stay-details-name"
      cdkTrapFocus
      cdkTrapFocusAutoCapture
    >
      <header>
        <div>
          <h2 id="stay-details-name">{{ head().name }}</h2>
          <p class="muted sub">{{ sub() }}</p>
        </div>
        <button type="button" class="btn ghost small" aria-label="Close" (click)="closed.emit()">
          ✕
        </button>
      </header>
      <p class="dates">{{ dates() }}</p>

      @if (head().doubled) {
        <p class="bad clash">
          Double booked{{ clashes().length ? ' with:' : '.' }}
          @for (c of clashes(); track c.id) {
            <span>{{ c.name }}, {{ range(c.from, c.to) }}</span>
          }
        </p>
      }

      @if (record(); as r) {
        <dl>
          @for (f of facts(); track f.label) {
            <div [class.long]="f.label === 'Notes' || f.label.startsWith('From ')">
              <dt class="faint">{{ f.label }}</dt>
              <dd>
                @if (f.href) {
                  <a [href]="f.href">{{ f.value }}</a>
                } @else {
                  {{ f.value }}
                }
              </dd>
            </div>
          }
        </dl>
        @if (platform(); as p) {
          <p class="faint small">
            Change or cancel it on {{ p.name }}. The change then shows here.
          </p>
        }
        @if (forgotten()) {
          <p class="muted small">The details of this {{ who() }} were deleted.</p>
        } @else if (contact(); as c) {
          @if (c.otherStays.length) {
            <div class="others">
              <h3>Other stays of this {{ who() }}</h3>
              <ul>
                @for (o of c.otherStays; track o.id) {
                  <li>
                    {{ o.houseName }}, {{ range(o.from, o.to) }}
                    @if (o.cancelled) {
                      <span class="faint">· cancelled</span>
                    }
                  </li>
                }
              </ul>
              <button type="button" class="btn ghost small" (click)="otherPerson.emit()">
                Not the same person
              </button>
            </div>
          }
          @if (c.maybeSame.length) {
            <div class="others">
              <h3>Is this the same person?</h3>
              <ul>
                @for (o of c.maybeSame; track o.id) {
                  <li class="ask">
                    <span>{{ o.name }} · {{ o.houseName }}, {{ range(o.from, o.to) }}</span>
                    <button
                      type="button"
                      class="btn small"
                      [attr.aria-label]="'Same person: ' + o.name + ', ' + o.houseName"
                      (click)="samePerson.emit(o.id)"
                    >
                      Same person
                    </button>
                  </li>
                }
              </ul>
            </div>
          }
        } @else if (contactFailed()) {
          <p class="muted small">The contact details could not be read.</p>
        }
        @if (!forgotten()) {
          <app-guest-data
            [kind]="r.kind"
            [houseId]="ref()!.houseId"
            [stayId]="ref()!.id"
            (deleted)="personDeleted.emit()"
          />
        }
      } @else {
        @switch (reading()) {
          @case ('failed') {
            <p class="bad">
              The rest could not be read.
              <button type="button" class="btn ghost small" (click)="retry.emit()">
                Try again
              </button>
            </p>
          }
          @case ('gone') {
            <p class="muted">It is no longer here: it was deleted or moved.</p>
          }
          @default {
            <div class="skeleton" style="height: 110px" aria-label="Loading"></div>
          }
        }
      }

      @if (problem(); as p) {
        <p class="bad" role="alert">{{ p }}</p>
      }

      <footer>
        @if (record(); as r) {
          @if (rent(); as due) {
            <button type="button" class="btn small primary" (click)="rentPaid.emit(due)">
              Mark paid
            </button>
          }
          @if (platform(); as p) {
            @if (p.href) {
              <a class="btn small" [href]="p.href" target="_blank" rel="noopener noreferrer"
                >Open {{ p.name }}</a
              >
            }
          }
          <button type="button" class="btn small" (click)="edit.emit(r)">
            {{ platform() ? 'Edit notes' : 'Edit' }}
          </button>
          @if (!platform()) {
            <button type="button" class="btn ghost small bad" (click)="remove.emit(r)">
              Delete
            </button>
          }
        }
        @if (messages(); as id) {
          <a class="btn small" routerLink="/messages" [queryParams]="{ booking: id }">Messages</a>
        }
        @if (house(); as h) {
          <a class="to-house" [routerLink]="['/houses', h.id]" [queryParams]="{ tab: 'bookings' }"
            >Go to the house</a
          >
        }
      </footer>
    </section>
  `,
  styles: `
    .backdrop {
      position: fixed;
      inset: 0;
      z-index: 80;
      background: color-mix(in srgb, var(--bg) 60%, transparent);
      backdrop-filter: blur(2px);
    }
    .card {
      position: fixed;
      z-index: 81;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      box-sizing: border-box;
      width: min(440px, calc(100vw - 32px));
      max-height: calc(100dvh - 48px);
      overflow: auto;
      padding: var(--sp-5, 20px);
      display: flex;
      flex-direction: column;
      gap: var(--sp-3);
      background: var(--surface);
      box-shadow: var(--shadow-pop);
    }
    header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: var(--sp-3);
    }
    h2,
    p,
    dl,
    dd {
      margin: 0;
    }
    h2 {
      font-size: var(--fs-xl);
      overflow-wrap: anywhere;
    }
    .sub,
    .small {
      font-size: var(--fs-sm);
    }
    .dates {
      font-size: var(--fs-lg);
    }
    .bad {
      color: var(--danger);
    }
    .clash span {
      display: block;
    }
    .others h3 {
      margin: 0;
      font-size: var(--fs-sm);
    }
    .others ul {
      list-style: none;
      margin: 4px 0;
      padding: 0;
      font-size: var(--fs-sm);
      max-height: 160px;
      overflow: auto;
    }
    .others li {
      padding: 3px 0;
      overflow-wrap: anywhere;
    }
    /* Its text lines up with the list above it. */
    .others > .btn {
      margin-left: calc(-1 * var(--sp-3));
    }
    .others .ask {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: var(--sp-3);
    }
    .ask .btn {
      flex: none;
    }
    dl {
      border-top: 1px solid var(--line);
    }
    dl div {
      display: flex;
      justify-content: space-between;
      gap: var(--sp-4);
      padding: 7px 0;
      border-bottom: 1px solid var(--line);
      font-size: var(--fs-sm);
    }
    dl div.long {
      display: block;
    }
    dd {
      overflow-wrap: anywhere;
      white-space: pre-line;
      font-variant-numeric: tabular-nums;
    }
    footer {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--sp-2);
    }
    .to-house {
      margin-left: auto;
      font-size: var(--fs-sm);
    }
    @media (max-width: 560px) {
      .card {
        top: auto;
        bottom: 0;
        left: 0;
        transform: none;
        width: 100%;
        max-height: 85dvh;
        border-radius: var(--r-lg) var(--r-lg) 0 0;
        padding-bottom: calc(var(--sp-5, 20px) + env(safe-area-inset-bottom));
      }
    }
  `,
})
export class StayDetails {
  private readonly config = inject(PORTAL_CONFIG, { optional: true });

  readonly head = input.required<StayHead>();
  /** All of it; null while it is read. */
  readonly record = input.required<StayRecord | null>();
  /** Why there is no record. */
  readonly reading = input<'loading' | 'failed' | 'gone'>('loading');
  readonly contact = input<StayContact | null>(null);
  readonly contactFailed = input(false);
  /** The others that hold one of its nights. */
  readonly clashes = input<
    readonly { id: string; name: string; from: string; to: string | null }[]
  >([]);
  /** Its house, where the page shows several. */
  readonly house = input<{ id: string; name: string } | null>(null);
  readonly currency = input.required<string>();
  readonly today = input.required<string>();
  /** Why the last change failed. */
  readonly problem = input<string | null>(null);

  readonly closed = output<void>();
  readonly retry = output<void>();
  readonly edit = output<StayRecord>();
  readonly remove = output<StayRecord>();
  /** The person of the stay with this id is the same one. */
  readonly samePerson = output<string>();
  /** The other stays are someone else's. */
  readonly otherPerson = output<void>();
  /** What was kept about the person is gone, from here and from their other stays. */
  readonly personDeleted = output<void>();
  readonly rentPaid = output<{ tenancy: Tenancy; rent: Rent }>();

  protected readonly sub = computed(() =>
    [this.house()?.name, this.head().via, this.head().state].filter(Boolean).join(' · '),
  );
  protected readonly ref = computed(() => {
    const r = this.record();
    return r && (r.kind === 'booking' ? r.booking : r.tenancy);
  });
  protected readonly forgotten = computed(() => this.ref()?.forgotten ?? false);
  protected readonly who = computed(() => (this.head().kind === 'tenancy' ? 'tenant' : 'guest'));
  protected readonly dates = computed(() => {
    const { kind, from, to } = this.head();
    if (kind === 'tenancy' || !to) return this.range(from, to);
    const nights = daysBetween(from, to);
    return `${this.range(from, to)} · ${nights} ${nights === 1 ? 'night' : 'nights'}`;
  });
  protected readonly facts = computed(() => {
    const r = this.record();
    const contact = this.forgotten() ? null : this.contact();
    return r ? stayFacts(r, contact, this.currency(), this.today()) : [];
  });
  /** The platform that owns the booking; null when it changes here. */
  protected readonly platform = computed(() => {
    const r = this.record();
    return r?.kind === 'booking' && r.booking.source
      ? { name: r.booking.source, href: platformLink(r.booking) }
      : null;
  });
  /** The booking whose messages can be read; null where there are none to read. */
  protected readonly messages = computed(() => {
    const r = this.record();
    return this.config && guestMessages(this.config) && r?.kind === 'booking' && r.booking.source
      ? r.booking.id
      : null;
  });
  protected readonly rent = computed(() => {
    const r = this.record();
    const rent = r?.kind === 'tenancy' ? nextRent(r.tenancy) : null;
    return r?.kind === 'tenancy' && rent ? { tenancy: r.tenancy, rent } : null;
  });

  protected range(from: string, to: string | null): string {
    const text = (iso: string) => `${weekday(iso)} ${day(iso, this.today())}`;
    return `${text(from)} → ${to ? text(to) : 'no end'}`;
  }
}
