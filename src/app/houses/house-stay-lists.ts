// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import type { Tenancy } from '../data/models/houses';
import { MoreRows } from '../ui/more-rows';
import { HouseDetailBloc } from './house-detail.bloc';
import { channelText, nextRent, rentText } from './record-facts';
import type { StayRecord } from './stay';
import { day, exactMoney, label } from './words';

/** The tenants of a house and its bookings, the newest first. */
@Component({
  selector: 'app-house-stay-lists',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MoreRows],
  template: `
    @if (tenancies().length) {
      <div class="panel">
        <table class="table tenants">
          <thead>
            <tr>
              <th>Tenant</th>
              <th>Lives there</th>
              <th class="num">Rent a month</th>
              <th class="num">Deposit</th>
              <th>Next rent</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            @for (t of tenancies(); track t.id) {
              <tr [class.dim]="t.endsOn && t.endsOn <= today()">
                <td>{{ t.tenantName }}</td>
                <td class="mono">
                  {{ day(t.startsOn, today()) }} →
                  {{ t.endsOn ? day(t.endsOn, today()) : 'no end' }}
                </td>
                <td class="num mono">{{ exactMoney(t.monthlyRent, currency()) }}</td>
                <td class="num mono">{{ exactMoney(t.deposit, currency()) }}</td>
                <td class="mono" [class.bad]="nextRent(t)?.overdue">
                  {{ rentText(t, today()) || '—' }}
                </td>
                <td class="row-actions">
                  @if (nextRent(t); as r) {
                    <button
                      type="button"
                      class="btn small"
                      (click)="bloc.add({ type: 'rentPaidPressed', tenancy: t, rent: r })"
                    >
                      Mark paid
                    </button>
                  }
                  <button
                    type="button"
                    class="btn ghost small"
                    (click)="edited.emit({ kind: 'tenancy', tenancy: t })"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    class="btn ghost small danger"
                    (click)="removed.emit({ kind: 'tenancy', tenancy: t })"
                  >
                    Delete
                  </button>
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    }
    @if (bloc.bookings.page()) {
      <div class="panel">
        <table class="table">
          <thead>
            <tr>
              <th>Guest</th>
              <th>Stay</th>
              <th>Nights</th>
              <th>Channel</th>
              <th class="num">Net</th>
              <th>Status</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            @for (b of bookings(); track b.id) {
              <tr [class.dim]="b.status === 'cancelled'">
                <td>{{ b.guestName }}</td>
                <td class="mono">{{ day(b.checkIn, today()) }} → {{ day(b.checkOut, today()) }}</td>
                <td>{{ b.nights }}</td>
                <td>{{ channelText(b) }}</td>
                <td class="num mono">
                  {{ exactMoney(b.netAmount, b.currency ?? currency()) }}
                </td>
                <td [class.bad]="b.doubleBooked">
                  {{ label(b.status) }}{{ b.doubleBooked ? ' · double booked' : '' }}
                </td>
                <td class="row-actions">
                  <button
                    type="button"
                    class="btn ghost small"
                    (click)="edited.emit({ kind: 'booking', booking: b })"
                  >
                    {{ b.source ? 'Open' : 'Edit' }}
                  </button>
                  @if (!b.source) {
                    <button
                      type="button"
                      class="btn ghost small danger"
                      (click)="removed.emit({ kind: 'booking', booking: b })"
                    >
                      Delete
                    </button>
                  }
                </td>
              </tr>
            } @empty {
              <tr>
                <td colspan="7" class="muted">No bookings yet.</td>
              </tr>
            }
          </tbody>
        </table>
        <app-more-rows
          [shown]="bookings().length"
          [total]="bloc.bookings.page()?.total ?? 0"
          [loading]="bloc.bookings.loading()"
          [words]="{ what: 'bookings' }"
          (more)="bloc.add({ type: 'morePressed', list: 'booking' })"
        />
      </div>
    } @else if (!bloc.bookings.error()) {
      <div class="skeleton" style="height: 280px"></div>
    }
  `,
  styles: `
    /* Its parts stand in the layout of the page around it. */
    :host {
      display: contents;
    }
    .row-actions {
      display: flex;
      gap: 6px;
      justify-content: flex-end;
    }
    .danger,
    .bad {
      color: var(--danger);
    }
    .num {
      text-align: right;
    }
    tr.dim td {
      color: var(--fg-3);
    }
  `,
})
export class HouseStayLists {
  protected readonly bloc = inject(HouseDetailBloc);

  readonly tenancies = input.required<readonly Tenancy[]>();
  readonly currency = input.required<string>();
  /** The data clock's today, ISO date. */
  readonly today = input.required<string>();
  readonly edited = output<StayRecord>();
  readonly removed = output<StayRecord>();

  protected readonly bookings = computed(() => this.bloc.bookings.page()?.items ?? []);

  protected readonly label = label;
  protected readonly channelText = channelText;
  protected readonly exactMoney = exactMoney;
  protected readonly day = day;
  protected readonly nextRent = nextRent;
  protected readonly rentText = rentText;
}
