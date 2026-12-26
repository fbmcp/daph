// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { Me } from '../core/me';
import { MAX_SHARED_GROUP_NAME, SharedGroup, workflowGroup } from '../core/shared-groups';
import { GroupsBloc } from './groups.bloc';
import { cap, WORDS } from '../core/words';

/**
 * Settings > Groups: the shared `dataset.group` labels on workflows. A group is a filter on the dashboards, not a
 * workspace. Saving a group writes a new revision of every workflow it changes, through fbmcp-c's existing config
 * endpoint.
 */
@Component({
  selector: 'app-groups-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [GroupsBloc],
  template: `
    <div class="intro">
      <div>
        <h2>Groups</h2>
        <p class="muted">
          A group is a filter on the dashboards. Saving one writes a new revision of the
          {{ words.workflows }} it changes.
        </p>
      </div>
      @if (me.canChangeWorkflows()) {
        <button type="button" class="btn primary small" (click)="startNew()">+ New group</button>
      }
    </div>

    @if (message(); as m) {
      <div class="note" [class.error-box]="m.kind === 'error'" [class.ok]="m.kind === 'ok'">
        {{ m.text }}
      </div>
    }

    @if (!me.canChangeWorkflows()) {
      <div class="note">You can see the groups. Only operators and admins can change them.</div>
    }

    @if (draft(); as d) {
      <section class="panel draft">
        <h3>{{ d.original ? 'Edit group' : 'New group' }}</h3>
        <label class="field">
          <span class="faint">Name</span>
          <input
            class="input"
            type="text"
            [attr.maxlength]="maxName"
            placeholder="For example, Hardware errors"
            [value]="d.name"
            (input)="setName($any($event.target).value)"
          />
        </label>

        <div
          class="wf-list"
          role="group"
          [attr.aria-label]="cap(words.workflows) + ' in this group'"
        >
          @for (w of workflows(); track w.id) {
            <label class="wf-row">
              <input
                type="checkbox"
                [checked]="d.workflows.includes(w.id)"
                (change)="toggle(w.id, $any($event.target).checked)"
              />
              <span class="mono">{{ w.id }}</span>
              @if (workflowGroup(w); as g) {
                <span class="faint">currently {{ g }}</span>
              } @else {
                <span class="faint">ungrouped</span>
              }
            </label>
          } @empty {
            <p class="faint">No {{ words.workflows }} yet.</p>
          }
        </div>

        @if (problem(); as p) {
          <p class="problem">{{ p }}</p>
        }

        <div class="actions">
          <button type="button" class="btn ghost" (click)="cancel()">Cancel</button>
          <button type="button" class="btn primary" [disabled]="saving()" (click)="save()">
            {{ saving() ? 'Saving…' : 'Save group' }}
          </button>
        </div>
      </section>
    }

    <section class="panel">
      @if (list.error()) {
        <div class="error-box" style="margin: 16px">The groups could not be loaded.</div>
      } @else if (list.hasValue()) {
        <table class="table">
          <thead>
            <tr>
              <th>Group</th>
              <th>{{ cap(words.workflows) }}</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            @for (g of groups(); track g.name) {
              <tr>
                <td>{{ g.name }}</td>
                <td class="mono muted">{{ g.workflows.join(', ') }}</td>
                <td class="row-actions">
                  @if (me.canChangeWorkflows()) {
                    <button type="button" class="btn ghost small" (click)="edit(g)">Edit</button>
                    <button type="button" class="btn ghost small danger" (click)="remove(g)">
                      Delete
                    </button>
                  }
                </td>
              </tr>
            } @empty {
              <tr>
                <td colspan="3" class="muted">
                  No groups yet. Create one to filter dashboards by a named set of
                  {{ words.workflows }}.
                </td>
              </tr>
            }
          </tbody>
        </table>
      } @else {
        <div style="padding: 16px"><div class="skeleton" style="height: 120px"></div></div>
      }
    </section>
  `,
  styles: `
    .intro {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
      margin-bottom: 16px;
    }
    .intro h2 {
      margin: 0;
    }
    .intro p {
      margin: 4px 0 0;
      max-width: 70ch;
    }
    .note {
      margin: 0 0 14px;
      padding: 10px 14px;
      border-radius: var(--r-sm);
      border: 1px solid var(--line);
    }
    .note.ok {
      border-color: color-mix(in srgb, var(--ok) 40%, transparent);
      color: var(--ok);
    }
    .draft {
      padding: 16px;
      margin-bottom: 16px;
    }
    .draft h3 {
      margin: 0 0 12px;
    }
    .field {
      display: grid;
      gap: 4px;
      max-width: 420px;
    }
    .wf-list {
      display: grid;
      gap: 4px;
      margin: 14px 0;
      max-height: 320px;
      overflow: auto;
    }
    .wf-row {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 4px 6px;
      border-radius: var(--r-sm);
    }
    .wf-row:hover {
      background: var(--hover);
    }
    .problem {
      margin: 0 0 12px;
      color: var(--danger);
      font-size: var(--fs-xs);
    }
    .actions {
      display: flex;
      justify-content: flex-end;
      gap: 8px;
    }
    .row-actions {
      display: flex;
      justify-content: flex-end;
      gap: 6px;
    }
    .danger {
      color: var(--danger);
    }
  `,
})
export class GroupsSettings {
  protected readonly words = inject(WORDS);
  protected readonly cap = cap;
  private readonly bloc = inject(GroupsBloc);
  protected readonly me = inject(Me);
  protected readonly maxName = MAX_SHARED_GROUP_NAME;
  protected readonly workflowGroup = workflowGroup;

  protected readonly list = this.bloc.list;
  protected readonly workflows = this.bloc.workflows;
  protected readonly groups = this.bloc.groups;
  protected readonly draft = computed(() => this.bloc.state().draft);
  protected readonly problem = computed(() => this.bloc.state().problem);
  protected readonly saving = computed(() => this.bloc.state().saving);
  protected readonly message = computed(() => this.bloc.state().message);

  protected startNew(): void {
    if (this.me.canChangeWorkflows()) this.bloc.add({ type: 'draftOpened', group: null });
  }

  protected edit(group: SharedGroup): void {
    this.bloc.add({ type: 'draftOpened', group });
  }

  protected cancel(): void {
    this.bloc.add({ type: 'draftClosed' });
  }

  protected setName(name: string): void {
    this.bloc.add({ type: 'nameTyped', name });
  }

  protected toggle(id: string, checked: boolean): void {
    this.bloc.add({ type: 'workflowToggled', id, checked });
  }

  protected save(): void {
    this.bloc.add({ type: 'savePressed' });
  }

  protected remove(group: SharedGroup): void {
    const n = group.workflows.length;
    if (confirm(`Delete “${group.name}”? Its ${n} workflow${n === 1 ? '' : 's'} become ungrouped.`))
      this.bloc.add({ type: 'deleteConfirmed', group });
  }
}
