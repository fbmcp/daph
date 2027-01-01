// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PORTAL_CONFIG, sharedHouses } from '../core/config';
import type { MaintenanceTask } from '../data/models/houses';
import { EDITOR_TITLES, FIELDS } from './fields';
import { day, label, when, wholeMoney } from './words';
import { HousesTasksBloc } from './houses-tasks.bloc';
import { HousesCleanings } from './houses-cleanings';
import { RecordForm } from './record-form';
import { TaskComments } from './task-comments';
import { firstHouse, houseField, tasksVerdict } from './tasks';

/** The maintenance of all houses, by when it is due. */
@Component({
  selector: 'app-houses-tasks',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [HousesTasksBloc],
  imports: [RouterLink, HousesCleanings, RecordForm, TaskComments],
  template: `
    <div class="dash">
      <header class="head">
        <div>
          <h1>Tasks</h1>
          @if (bloc.groups(); as groups) {
            @if (houses().length) {
              <p class="page-lead">{{ verdict(groups) }}</p>
            }
          }
        </div>
        @if (houses().length) {
          <button type="button" class="btn primary" (click)="add()">+ Add a task</button>
        }
      </header>

      @if (bloc.state().message; as m) {
        <p class="note" [class.ok]="m.ok" [class.bad]="!m.ok" role="status">{{ m.text }}</p>
      }

      @if (bloc.summary.error() || bloc.tasks.error()) {
        <div class="error-box">
          Your tasks could not be loaded.
          <button
            type="button"
            class="btn ghost small"
            (click)="bloc.add({ type: 'refreshPressed' })"
          >
            Try again
          </button>
        </div>
      } @else if (bloc.summary.hasValue() && !houses().length) {
        <section class="surface">
          <p class="muted">Repairs, checks and cleaning show here once you have a house.</p>
          <a class="btn primary" routerLink="/houses" [queryParams]="{ add: 1 }">+ Add a house</a>
        </section>
      } @else if (bloc.groups(); as groups) {
        @for (g of groups; track g.id) {
          <section class="block" [attr.data-id]="g.id" [attr.aria-label]="g.title">
            <div class="block-head">
              <h2>
                {{ g.title }} <span class="faint">{{ g.tasks.length }}</span>
              </h2>
            </div>
            <ul class="surface">
              @for (t of g.tasks; track t.id) {
                <li>
                  <span class="dot" [class]="g.id" aria-hidden="true"></span>
                  <div class="what">
                    <span>
                      {{ t.title }}
                      @if (g.id !== 'done' && (t.priority === 'urgent' || t.priority === 'high')) {
                        <span class="tag">{{ label(t.priority) }}</span>
                      }
                    </span>
                    <span class="faint">
                      <a
                        [routerLink]="['/houses', t.houseId]"
                        [queryParams]="{ tab: 'maintenance' }"
                        >{{ bloc.houses().get(t.houseId)?.name }}</a
                      >
                      {{ details(t) }}
                    </span>
                  </div>
                  <span class="due" [class.bad]="g.id === 'overdue'">
                    {{ day(t.completedOn ?? t.dueDate, bloc.asOf()) }}
                    <span class="faint">{{ when(t.completedOn ?? t.dueDate, bloc.asOf()!) }}</span>
                  </span>
                  <span class="acts">
                    @if (g.id !== 'done') {
                      <button
                        type="button"
                        class="btn small"
                        [attr.aria-label]="'Mark done: ' + t.title"
                        (click)="bloc.add({ type: 'markDonePressed', task: t })"
                      >
                        Mark done
                      </button>
                    }
                    <button
                      type="button"
                      class="btn ghost small"
                      [attr.aria-label]="'Edit: ' + t.title"
                      (click)="bloc.add({ type: 'editPressed', task: t })"
                    >
                      Edit
                    </button>
                    @if (shared) {
                      <button
                        type="button"
                        class="btn ghost small"
                        [attr.aria-label]="'Comments: ' + t.title"
                        [attr.aria-expanded]="bloc.state().comments === t.id"
                        (click)="bloc.add({ type: 'commentsToggled', taskId: t.id })"
                      >
                        Comments
                      </button>
                    }
                  </span>
                  @if (bloc.state().comments === t.id) {
                    <app-task-comments
                      class="comments"
                      side="owner"
                      [houseId]="t.houseId"
                      [taskId]="t.id"
                    />
                  }
                </li>
              }
            </ul>
          </section>
        }
      } @else {
        <div class="skeleton" style="height: 280px"></div>
      }

      @if (shared && houses().length) {
        <app-houses-cleanings [houses]="bloc.houses()" />
      }
    </div>

    @if (bloc.state().editor; as ed) {
      <app-record-form
        [title]="titles[ed.id ? 1 : 0]"
        [fields]="ed.id ? fields : newFields()"
        [facts]="ed.id ? [{ label: 'House', value: houseName(ed.draft['house']) }] : []"
        [draft]="ed.draft"
        [problem]="ed.problem"
        [saving]="ed.saving"
        [deletable]="!!ed.id"
        (changed)="bloc.add({ type: 'fieldChanged', key: $event.key, value: $event.value })"
        (save)="bloc.add({ type: 'savePressed' })"
        (cancel)="bloc.add({ type: 'editorClosed' })"
        (remove)="remove(ed.draft['house'], ed.id!)"
      />
    }
  `,
  styles: `
    .head {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: flex-start;
      gap: var(--sp-4);
    }
    .note {
      margin: 0;
    }
    .note.ok {
      color: var(--ok);
    }
    .bad {
      color: var(--danger);
    }
    ul {
      list-style: none;
      margin: 0;
      padding-block: var(--sp-2);
    }
    li {
      display: grid;
      grid-template-columns: 8px minmax(0, 1fr) 120px auto;
      align-items: center;
      gap: var(--sp-3);
      padding: var(--sp-3) 0;
      border-bottom: 1px solid var(--line);
    }
    li:last-child {
      border-bottom: 0;
    }
    .comments {
      grid-column: 2 / -1;
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: var(--fg-3);
    }
    .dot.overdue {
      background: var(--danger);
    }
    .dot.week {
      background: var(--warn);
    }
    .dot.done {
      background: var(--ok);
    }
    .what,
    .due {
      display: flex;
      flex-direction: column;
      gap: 2px;
      min-width: 0;
    }
    .what .faint,
    .due .faint {
      font-size: var(--fs-sm);
    }
    .due {
      font-variant-numeric: tabular-nums;
    }
    .tag {
      margin-left: 6px;
      font-size: var(--fs-xs);
      color: var(--warn);
    }
    .acts {
      display: flex;
      justify-content: flex-end;
      gap: 6px;
    }
    @media (max-width: 720px) {
      li {
        grid-template-columns: 8px minmax(0, 1fr) auto;
      }
      .due {
        align-items: flex-end;
        text-align: right;
      }
      .acts {
        grid-column: 2 / -1;
        justify-content: flex-start;
      }
    }
  `,
})
export class HousesTasks {
  protected readonly bloc = inject(HousesTasksBloc);

  /** Others can help with the houses: they add tasks and comments, and clean. */
  protected readonly shared = sharedHouses(inject(PORTAL_CONFIG));
  protected readonly houses = computed(() => [...this.bloc.houses().values()]);
  protected readonly newFields = computed(() => [houseField(this.houses()), ...FIELDS.task]);

  protected readonly fields = FIELDS.task;
  protected readonly titles = EDITOR_TITLES.task;
  protected readonly verdict = tasksVerdict;
  protected readonly label = label;
  protected readonly day = day;
  protected readonly when = when;

  protected add(): void {
    this.bloc.add({ type: 'addPressed', houseId: firstHouse(this.houses()) });
  }

  protected houseName(id: string | boolean | undefined): string {
    return this.bloc.houses().get(String(id))?.name ?? '';
  }

  /** What else is known of a task, after its house. */
  protected details(t: MaintenanceTask): string {
    const cost = t.actualCost ?? t.estimatedCost;
    return [
      '',
      t.vendor,
      t.addedBy ? 'added by ' + t.addedBy : '',
      t.status === 'in-progress' ? 'in progress' : '',
      t.recurrence === 'none' ? '' : label(t.recurrence).toLowerCase(),
      cost
        ? (t.actualCost === null ? 'about ' : '') +
          wholeMoney(cost, this.bloc.houses().get(t.houseId)?.currency ?? 'EUR')
        : '',
    ]
      .filter((x, i) => i === 0 || x)
      .join(' · ');
  }

  protected remove(houseId: string | boolean | undefined, id: string): void {
    if (confirm('Delete this task? This cannot be undone.'))
      this.bloc.add({ type: 'deletePressed', houseId: String(houseId), id });
  }
}
