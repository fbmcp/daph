// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject, input, output } from '@angular/core';
import type { MaintenanceTask } from '../data/models/houses';
import { MoreRows } from '../ui/more-rows';
import { HouseDetailBloc } from './house-detail.bloc';
import { day, exactMoney, label } from './words';

/** The repairs and other work on a house, the open ones first. */
@Component({
  selector: 'app-house-maintenance',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MoreRows],
  template: `
    <section class="block">
      <div class="block-head">
        <h2>Maintenance</h2>
        <button type="button" class="btn primary small" (click)="edited.emit(null)">
          + Add a task
        </button>
      </div>
      <div class="panel">
        <table class="table">
          <thead>
            <tr>
              <th>Task</th>
              <th>Due</th>
              <th>Status</th>
              <th>Repeats</th>
              <th class="num">Cost</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            @for (t of tasks(); track t.id) {
              <tr [class.dim]="t.status === 'done' || t.status === 'cancelled'">
                <td>
                  {{ t.title }}
                  <span class="faint"
                    >· {{ label(t.category) }}{{ t.vendor ? ' · ' + t.vendor : ''
                    }}{{ t.addedBy ? ' · added by ' + t.addedBy : '' }}</span
                  >
                </td>
                <td class="mono" [class.bad]="t.overdue">
                  {{ day(t.dueDate, today()) }}{{ t.overdue ? ' · overdue' : '' }}
                </td>
                <td>{{ label(t.status) }}</td>
                <td>{{ label(t.recurrence) }}</td>
                <td class="num mono">
                  {{ exactMoney(t.actualCost ?? t.estimatedCost, currency()) }}
                </td>
                <td class="row-actions">
                  @if (t.status === 'planned' || t.status === 'in-progress') {
                    <button
                      type="button"
                      class="btn small"
                      (click)="bloc.add({ type: 'markDonePressed', task: t })"
                    >
                      Mark done
                    </button>
                  }
                  <button type="button" class="btn ghost small" (click)="edited.emit(t)">
                    Edit
                  </button>
                  <button type="button" class="btn ghost small danger" (click)="removed.emit(t.id)">
                    Delete
                  </button>
                </td>
              </tr>
            } @empty {
              <tr>
                <td colspan="6" class="muted">No maintenance yet.</td>
              </tr>
            }
          </tbody>
        </table>
        <app-more-rows
          [shown]="tasks().length"
          [total]="bloc.maintenance.page()?.total ?? 0"
          [loading]="bloc.maintenance.loading()"
          [words]="{ what: 'tasks' }"
          (more)="bloc.add({ type: 'morePressed', list: 'task' })"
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
export class HouseMaintenance {
  protected readonly bloc = inject(HouseDetailBloc);

  readonly currency = input.required<string>();
  /** The data clock's today, ISO date. */
  readonly today = input.required<string>();
  /** Null: a new one. */
  readonly edited = output<MaintenanceTask | null>();
  readonly removed = output<string>();

  protected readonly tasks = computed(() => this.bloc.maintenance.page()?.items ?? []);

  protected readonly label = label;
  protected readonly exactMoney = exactMoney;
  protected readonly day = day;
}
