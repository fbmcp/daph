// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import type {
  AssignedCleaning,
  AssignedContact,
  AssignedStay,
  AssignedTask,
} from '../data/models/assigned';
import { RecordForm } from '../houses/record-form';
import { TaskComments } from '../houses/task-comments';
import { label } from '../houses/words';
import { addressText, dayText, noticeText } from './assigned-model';
import { AssignedBloc } from './assigned.bloc';
import { CleaningList } from './cleaning-list';

type Tab = 'work' | 'stays' | 'houses';

/** The houses of others that the user helps with: what to do there, who stays there, and how to get in. */
@Component({
  selector: 'app-assigned-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [AssignedBloc],
  imports: [RouterLink, CleaningList, RecordForm, TaskComments],
  template: `
    <div class="dash">
      <header class="head">
        <h1>My work</h1>
        @if (houses().length) {
          <button
            type="button"
            class="btn"
            (click)="bloc.add({ type: 'problemPressed', houseId: null })"
          >
            Report a problem
          </button>
        }
      </header>

      @if (bloc.state().message; as m) {
        <p class="note" [class.ok]="m.ok" [class.bad]="!m.ok" role="status">{{ m.text }}</p>
      }

      @if (failed()) {
        <div class="error-box">
          Your work could not be loaded.
          <button
            type="button"
            class="btn ghost small"
            (click)="bloc.add({ type: 'refreshPressed' })"
          >
            Try again
          </button>
        </div>
      } @else if (!bloc.houses.hasValue()) {
        <div class="skeleton" style="height: 240px"></div>
      } @else if (!houses().length) {
        <section class="surface first">
          <p>Nobody shares a house with you at the moment.</p>
          <p class="muted">
            Were you asked to help? Open the link in the invitation email while you are signed in.
          </p>
          <a class="btn" routerLink="/houses" [queryParams]="{ add: 1 }">Add a house of my own</a>
        </section>
      } @else {
        @if (bloc.news().length) {
          <section class="surface news" aria-label="What changed">
            <div class="head">
              <h2>What changed</h2>
              <button type="button" class="btn small" (click)="bloc.add({ type: 'seenPressed' })">
                I have seen it
              </button>
            </div>
            <ul>
              @for (n of bloc.news(); track n.id) {
                <li>
                  {{ noticeText(n, bloc.today) }}
                  <span class="faint">{{ bloc.byId().get(n.houseId)?.name }}</span>
                </li>
              }
            </ul>
          </section>
        }

        <nav class="seg tabs" aria-label="My work">
          @for (t of tabs(); track t.id) {
            <a
              [routerLink]="[]"
              [queryParams]="{ tab: t.id === 'work' ? null : t.id }"
              [class.on]="t.id === active()"
              [attr.aria-current]="t.id === active() ? 'page' : null"
              >{{ t.label }}</a
            >
          }
        </nav>

        @switch (active()) {
          @case ('work') {
            <section class="block" aria-label="Cleanings">
              <div class="block-head"><h2>Cleanings</h2></div>
              @if (bloc.groups(); as groups) {
                @if (groups.length) {
                  <app-cleaning-list
                    [groups]="groups"
                    [houses]="bloc.byId()"
                    [today]="bloc.today"
                    [more]="whereCleaned"
                    (cleaned)="
                      bloc.add({ type: 'cleanedPressed', id: $event.id, done: $event.done })
                    "
                  />
                } @else {
                  <p class="muted">No cleanings in the next weeks. You are told when one comes.</p>
                }
              } @else {
                <div class="skeleton" style="height: 120px"></div>
              }
            </section>

            @if (bloc.coordinated().length) {
              <section class="block" aria-label="Tasks">
                <div class="block-head">
                  <h2>Tasks</h2>
                  <button
                    type="button"
                    class="btn primary small"
                    (click)="bloc.add({ type: 'addTaskPressed' })"
                  >
                    + Add a task
                  </button>
                </div>
                @if (bloc.tasks.hasValue()) {
                  @if (bloc.tasks.value().length) {
                    <ul class="surface rows">
                      @for (t of bloc.tasks.value(); track t.id) {
                        <li>
                          <div class="what">
                            <span>
                              {{ t.title }}
                              @if (t.priority === 'urgent' || t.priority === 'high') {
                                <span class="tag">{{ label(t.priority) }}</span>
                              }
                            </span>
                            <span class="faint">{{ about(t) }}</span>
                            @if (t.notes) {
                              <span class="text">{{ t.notes }}</span>
                            }
                          </div>
                          <span class="due" [class.bad]="t.overdue">{{
                            dayText(t.dueDate, bloc.today)
                          }}</span>
                          <span class="acts">
                            <button
                              type="button"
                              class="btn small"
                              [attr.aria-label]="'Mark done: ' + t.title"
                              (click)="
                                bloc.add({ type: 'taskDonePressed', id: t.id, title: t.title })
                              "
                            >
                              Mark done
                            </button>
                            <button
                              type="button"
                              class="btn ghost small"
                              [attr.aria-label]="'Comments: ' + t.title"
                              [attr.aria-expanded]="bloc.state().comments === t.id"
                              (click)="bloc.add({ type: 'commentsToggled', taskId: t.id })"
                            >
                              Comments
                            </button>
                          </span>
                          @if (bloc.state().comments === t.id) {
                            <app-task-comments
                              class="all"
                              side="helper"
                              [houseId]="t.houseId"
                              [taskId]="t.id"
                            />
                          }
                        </li>
                      }
                    </ul>
                  } @else {
                    <p class="muted">There is nothing to do.</p>
                  }
                } @else {
                  <div class="skeleton" style="height: 120px"></div>
                }
              </section>
            }
          }

          @case ('stays') {
            @if (bloc.stays.hasValue()) {
              @if (bloc.stays.value().length) {
                <ul class="surface rows">
                  @for (s of bloc.stays.value(); track s.id) {
                    <li>
                      <div class="what">
                        <span>{{ guestText(s) }}</span>
                        <span class="faint">{{ bloc.byId().get(s.houseId)?.name }}</span>
                        @if (contact(s.id); as c) {
                          @if (c === 'loading') {
                            <span class="faint" role="status">One moment…</span>
                          } @else {
                            <span class="text">{{ contactText(c) }}</span>
                          }
                        }
                      </div>
                      <span class="due">{{ dayText(s.from, bloc.today) }} – {{ until(s) }}</span>
                      <span class="acts">
                        @if (bloc.byId().get(s.houseId)?.seesContacts && !contact(s.id)) {
                          <button
                            type="button"
                            class="btn small"
                            [attr.aria-label]="'Show the contact of ' + guestText(s)"
                            (click)="bloc.add({ type: 'contactPressed', stayId: s.id })"
                          >
                            Show contact
                          </button>
                        }
                      </span>
                    </li>
                  }
                </ul>
              } @else {
                <p class="muted">Nobody stays there in the next weeks.</p>
              }
            } @else {
              <div class="skeleton" style="height: 240px"></div>
            }
          }

          @case ('houses') {
            <ul class="houses">
              @for (h of houses(); track h.id) {
                <li class="surface">
                  <div class="head">
                    <h2>{{ h.name }}</h2>
                    <span class="faint">{{
                      h.role === 'coordinator' ? 'You coordinate it' : 'You clean it'
                    }}</span>
                  </div>
                  <p>{{ addressText(h) }}</p>
                  @if (codesOf(h.id); as codes) {
                    @if (codes.length) {
                      <dl>
                        @for (c of codes; track c.id) {
                          <div>
                            <dt>{{ c.label }}</dt>
                            <dd>
                              @if (shown(c.id); as code) {
                                @if (code === 'loading') {
                                  <span class="faint" role="status">One moment…</span>
                                } @else {
                                  <span class="data">{{ code.text }}</span>
                                  <button
                                    type="button"
                                    class="btn ghost small"
                                    (click)="bloc.add({ type: 'codeHidden', id: c.id })"
                                  >
                                    Hide
                                  </button>
                                }
                              } @else {
                                <button
                                  type="button"
                                  class="btn small"
                                  [attr.aria-label]="'Show the code: ' + c.label"
                                  (click)="bloc.add({ type: 'codePressed', id: c.id })"
                                >
                                  Show the code
                                </button>
                              }
                            </dd>
                          </div>
                        }
                      </dl>
                      <p class="faint small">The owner sees when you look at a code.</p>
                    }
                  }
                  <button
                    type="button"
                    class="btn small"
                    [attr.aria-label]="'Report a problem: ' + h.name"
                    (click)="bloc.add({ type: 'problemPressed', houseId: h.id })"
                  >
                    Report a problem
                  </button>
                </li>
              }
            </ul>
          }
        }
      }
    </div>

    @if (bloc.state().editor; as ed) {
      <app-record-form
        [title]="ed.kind === 'task' ? 'Add a task' : 'Report a problem'"
        [fields]="bloc.fields()"
        [draft]="ed.draft"
        [problem]="ed.problem"
        [saving]="ed.saving"
        (changed)="bloc.add({ type: 'fieldChanged', key: $event.key, value: $event.value })"
        (save)="bloc.add({ type: 'savePressed' })"
        (cancel)="bloc.add({ type: 'editorClosed' })"
      />
    }
  `,
  styles: `
    .head {
      display: flex;
      flex-wrap: wrap;
      justify-content: space-between;
      align-items: center;
      gap: var(--sp-3);
    }
    h2 {
      margin: 0;
      font-size: var(--fs-lg);
    }
    p {
      margin: 0;
    }
    .first {
      display: grid;
      justify-items: start;
      gap: var(--sp-3);
    }
    .note.ok {
      color: var(--ok);
    }
    .bad {
      color: var(--danger);
    }
    .small {
      font-size: var(--fs-sm);
    }
    ul {
      list-style: none;
      margin: 0;
      padding: 0;
    }
    .news ul {
      display: grid;
      gap: var(--sp-2);
      margin-top: var(--sp-3);
    }
    .tabs {
      align-self: flex-start;
    }
    .tabs a {
      padding: 6px 14px;
      border-radius: var(--r-pill);
      text-decoration: none;
      color: var(--fg-2);
    }
    .tabs a.on {
      background: var(--accent);
      color: var(--accent-fg);
    }
    .rows {
      padding: var(--sp-2) var(--sp-5);
    }
    .rows li {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto auto;
      align-items: center;
      gap: var(--sp-3);
      padding: var(--sp-3) 0;
      border-bottom: 1px solid var(--line);
    }
    .rows li:last-child {
      border-bottom: 0;
    }
    .what {
      display: grid;
      gap: 2px;
      min-width: 0;
    }
    .what .faint {
      font-size: var(--fs-sm);
    }
    .text {
      white-space: pre-line;
      overflow-wrap: anywhere;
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
    .all {
      grid-column: 1 / -1;
    }
    .houses {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(min(340px, 100%), 1fr));
      gap: var(--sp-4);
    }
    .houses li {
      display: grid;
      justify-items: start;
      align-content: start;
      gap: var(--sp-3);
    }
    dl {
      display: grid;
      gap: var(--sp-2);
      width: 100%;
      margin: 0;
    }
    dl div {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: var(--sp-3);
    }
    dd {
      display: flex;
      align-items: center;
      gap: var(--sp-2);
      margin: 0;
    }
    @media (max-width: 560px) {
      .rows li {
        grid-template-columns: minmax(0, 1fr) auto;
      }
      .acts {
        grid-column: 1 / -1;
        justify-content: flex-start;
      }
    }
  `,
})
export class AssignedPage {
  protected readonly bloc = inject(AssignedBloc);
  readonly tab = input<string | undefined>(undefined);

  protected readonly houses = computed(() => [...this.bloc.byId().values()]);
  protected readonly tabs = computed<{ id: Tab; label: string }[]>(() => [
    { id: 'work', label: 'To do' },
    ...(this.bloc.coordinated().length ? [{ id: 'stays' as const, label: 'Guests' }] : []),
    { id: 'houses', label: 'Houses' },
  ]);
  protected readonly active = computed<Tab>(
    () => this.tabs().find((t) => t.id === this.tab())?.id ?? 'work',
  );
  /** Any of it that fails is said: a missing cleaning must not look like a free day. */
  protected readonly failed = computed(() =>
    [
      this.bloc.houses,
      this.bloc.cleanings,
      this.bloc.tasks,
      this.bloc.stays,
      this.bloc.labels,
    ].some((r) => r.error()),
  );

  protected readonly label = label;
  protected readonly dayText = dayText;
  protected readonly noticeText = noticeText;
  protected readonly addressText = addressText;

  protected readonly whereCleaned = (c: AssignedCleaning): string => {
    const house = this.bloc.byId().get(c.houseId);
    return house ? addressText(house) : '';
  };

  protected codesOf(houseId: string) {
    return this.bloc.labels.hasValue()
      ? this.bloc.labels.value().filter((c) => c.houseId === houseId)
      : [];
  }

  protected shown(codeId: string): { text: string } | 'loading' | undefined {
    return this.bloc.state().codes[codeId];
  }

  protected contact(stayId: string): AssignedContact | 'loading' | undefined {
    return this.bloc.state().contacts[stayId];
  }

  protected contactText(c: AssignedContact): string {
    return [c.phone, c.email].filter(Boolean).join(' · ') || 'No phone or email is known.';
  }

  protected guestText(s: AssignedStay): string {
    const who = s.guest ?? (s.kind === 'tenancy' ? 'Tenant' : 'Guest');
    const people = s.guests ? ` · ${s.guests} ${s.guests === 1 ? 'guest' : 'guests'}` : '';
    return who + people + (s.confirmed ? '' : ' · not confirmed');
  }

  protected until(s: AssignedStay): string {
    return s.to ? dayText(s.to, this.bloc.today) : 'no end agreed';
  }

  protected about(t: AssignedTask): string {
    return [
      this.bloc.byId().get(t.houseId)?.name,
      label(t.category),
      t.vendor,
      t.recurrence === 'none' ? '' : label(t.recurrence).toLowerCase(),
      t.addedByYou ? 'added by you' : '',
    ]
      .filter(Boolean)
      .join(' · ');
  }
}
