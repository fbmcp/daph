// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import type { SupportHouse } from '../data/models/support';
import { exactMoney } from '../houses/words';
import { day, moment, month, plain } from './words';

interface Part {
  title: string;
  head: string[];
  rows: string[][];
  /** What is said when there are no rows. */
  none: string;
}

const yes = (v: boolean) => (v ? 'Yes' : 'No');
const at = (iso: string | null) => (iso ? moment(iso) : 'Never');

/** What support sees of a house. */
@Component({
  selector: 'app-support-house',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel" [attr.aria-label]="house().name">
      <header>
        <h3>{{ house().name }}</h3>
        <button type="button" class="btn small" (click)="closed.emit()">Close</button>
      </header>
      <dl>
        @for (f of facts(); track f[0]) {
          <div>
            <dt class="faint">{{ f[0] }}</dt>
            <dd>{{ f[1] }}</dd>
          </div>
        }
      </dl>
    </section>
    @for (p of parts(); track p.title) {
      <section class="panel" [attr.aria-label]="p.title">
        <h3>{{ p.title }}</h3>
        @if (p.rows.length) {
          <div class="wide">
            <table class="table">
              <thead>
                <tr>
                  @for (h of p.head; track h) {
                    <th>{{ h }}</th>
                  }
                </tr>
              </thead>
              <tbody>
                @for (r of p.rows; track $index) {
                  <tr>
                    @for (c of r; track $index) {
                      <td>{{ c }}</td>
                    }
                  </tr>
                }
              </tbody>
            </table>
          </div>
        } @else {
          <p class="muted">{{ p.none }}</p>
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
    header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding-right: 12px;
    }
    h3 {
      margin: 0;
      padding: 12px 12px 4px;
      font-size: var(--fs-md);
    }
    p {
      margin: 0;
      padding: 8px 12px 12px;
    }
    dl {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(200px, 100%), 1fr));
      gap: 12px;
      margin: 0;
      padding: 12px;
    }
    dd {
      margin: 0;
      overflow-wrap: anywhere;
    }
    .wide {
      max-height: 420px;
      overflow: auto;
    }
  `,
})
export class SupportHouseView {
  readonly house = input.required<SupportHouse>();
  readonly closed = output<void>();

  protected readonly facts = computed<[string, string][]>(() => {
    const h = this.house(),
      c = h.channel;
    return [
      ['Number', h.id],
      ['Where', [h.city, h.country].filter(Boolean).join(', ') || 'Not given'],
      ['Type', plain(h.type)],
      ['Rented', plain(h.rentalMode)],
      ['Bedrooms', String(h.bedrooms ?? 'Not given')],
      ['Most guests', String(h.maxGuests ?? 'Not given')],
      ['Price of a night', exactMoney(h.nightlyRate, h.currency)],
      ['Rent of a month', exactMoney(h.monthlyRent, h.currency)],
      ['Fewest nights', String(h.minNights ?? 'Not given')],
      ['Time zone', h.timeZone ?? 'Not given'],
      ['Archived', yes(h.archived)],
      ['Has an email for guests', yes(h.hasContactEmail)],
      ['Has a phone for guests', yes(h.hasContactPhone)],
      ['Added', moment(h.createdAt)],
      ['Last changed', moment(h.updatedAt)],
      ['Booking platforms', c ? plain(c.state) : 'Not connected'],
      ...(c
        ? ([
            ['Known to the connection', yes(c.known)],
            ['On sale since', at(c.liveAt)],
            ['Nights held back', yes(c.nightsHeld)],
            ['Changes waiting to be sent', String(c.waiting)],
            ['Last sent', at(c.lastSentAt)],
            ['Last received', at(c.lastReceivedAt)],
            ['Problem when sending', c.sendError ?? 'None'],
            ['Problem when receiving', c.receiveError ?? 'None'],
            ['Failed tries', String(c.attempts)],
            ...(c.retryAt ? [['Next try', moment(c.retryAt)]] : []),
          ] as [string, string][])
        : []),
    ];
  });

  protected readonly parts = computed<Part[]>(() => {
    const h = this.house();
    const money = (v: number | null) => exactMoney(v, h.currency);
    return [
      {
        title: 'Accounts at booking platforms',
        head: ['Platform', 'In use', 'Amounts differ', 'Bookings read', 'Last seen', 'Problem'],
        none: 'None.',
        rows: h.accounts.map((a) => [
          plain(a.platform),
          yes(a.active),
          yes(a.wrongAmount),
          at(a.importedAt),
          moment(a.seenAt),
          a.error ?? 'None',
        ]),
      },
      {
        title: 'Stays',
        head: ['Kind', 'From', 'To', 'State', 'Through', 'Amount', 'Fees', 'Last changed'],
        none: 'None.',
        rows: h.stays.map((s) => [
          s.kind === 'tenancy' ? 'Tenant' : 'Booking',
          day(s.from),
          s.to ? day(s.to) : 'Open',
          plain(s.status),
          (plain(s.platform) || 'Direct') + (s.fromPlatform ? ', came by itself' : ''),
          money(s.amount),
          money(s.fees),
          moment(s.updatedAt),
        ]),
      },
      {
        title: 'Money by month',
        head: ['Month', 'Income', 'Costs'],
        none: 'None.',
        rows: h.money.map((m) => [month(m.month), money(m.income), money(m.expenses)]),
      },
      {
        title: 'Tasks',
        head: ['What', 'Priority', 'Due', 'State', 'Done'],
        none: 'None.',
        rows: h.tasks.map((t) => [
          plain(t.category),
          plain(t.priority),
          day(t.dueDate),
          plain(t.status),
          t.completedOn ? day(t.completedOn) : '',
        ]),
      },
      {
        title: 'Cleanings',
        head: ['Day', 'State', 'Done'],
        none: 'None.',
        rows: h.cleanings.map((c) => [
          day(c.leavesOn),
          plain(c.state),
          c.doneAt ? moment(c.doneAt) : '',
        ]),
      },
      {
        title: 'Reviews',
        head: ['Platform', 'Score', 'Written', 'Answered', 'Answer', 'Problem'],
        none: 'None.',
        rows: h.reviews.map((r) => [
          plain(r.platform),
          String(r.score ?? ''),
          moment(r.writtenAt),
          yes(r.replied),
          plain(r.replyState),
          r.replyError ?? 'None',
        ]),
      },
    ];
  });
}
