// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import type { LedgerEntry } from '../data/models/houses';
import { MoreRows } from '../ui/more-rows';
import { HouseDetailBloc } from './house-detail.bloc';
import { day, exactMoney, label } from './words';

/** What came in and what was paid for a house. */
@Component({
  selector: 'app-house-ledger',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MoreRows],
  template: `
    <section class="block">
      <div class="block-head">
        <div>
          <h2>Financials</h2>
          <p class="sub faint">
            Rent, bills and other costs. Confirmed bookings count by themselves; a paid rent and a
            finished task's cost are added here.
          </p>
        </div>
        <button type="button" class="btn primary small" (click)="edited.emit(null)">
          + Add income or a cost
        </button>
      </div>
      <div class="panel">
        <table class="table">
          <thead>
            <tr>
              <th>Date</th>
              <th>Category</th>
              <th>Description</th>
              <th class="num">Amount</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            @for (e of entries(); track e.id) {
              <tr>
                <td class="mono">{{ day(e.date, today()) }}</td>
                <td>{{ label(e.category) }}</td>
                <td>
                  {{ e.description }}
                  @if (e.maintenanceTaskId) {
                    <span class="faint">· from maintenance</span>
                  }
                </td>
                <td class="num mono" [class.in]="e.kind === 'income'">
                  {{ e.kind === 'income' ? '+' : '−' }}{{ exactMoney(e.amount, currency()) }}
                </td>
                <td class="row-actions">
                  <button type="button" class="btn ghost small" (click)="edited.emit(e)">
                    Edit
                  </button>
                  <button type="button" class="btn ghost small danger" (click)="removed.emit(e.id)">
                    Delete
                  </button>
                </td>
              </tr>
            } @empty {
              <tr>
                <td colspan="5" class="muted">No income or costs recorded yet.</td>
              </tr>
            }
          </tbody>
        </table>
        <app-more-rows
          [shown]="entries().length"
          [total]="bloc.ledger.page()?.total ?? 0"
          [loading]="bloc.ledger.loading()"
          [words]="{ what: 'entries' }"
          (more)="bloc.add({ type: 'morePressed', list: 'entry' })"
        />
      </div>
    </section>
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
    .danger {
      color: var(--danger);
    }
    .num {
      text-align: right;
    }
    td.in {
      color: var(--ok);
    }
  `,
})
export class HouseLedger {
  protected readonly bloc = inject(HouseDetailBloc);

  readonly currency = input.required<string>();
  /** The data clock's today, ISO date. */
  readonly today = input.required<string>();
  /** Null: a new one. */
  readonly edited = output<LedgerEntry | null>();
  readonly removed = output<string>();

  protected readonly entries = computed(() => this.bloc.ledger.page()?.items ?? []);

  protected readonly label = label;
  protected readonly exactMoney = exactMoney;
  protected readonly day = day;
}
