// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  resource,
  signal,
} from '@angular/core';
import { Api } from '../api/generated/api';
import { getWorkflow, listWorkflows, storeWorkflowConfig } from '../api/generated/functions';
import type { JsonObject, WorkflowDto } from '../api/generated/models';
import { Me } from '../core/me';
import {
  GroupDraft,
  groupChanges,
  groupProblem,
  groupRemoval,
  MAX_SHARED_GROUP_NAME,
  SharedGroup,
  sharedGroups,
  workflowGroup,
} from '../core/shared-groups';

/**
 * Settings > Groups: the shared `dataset.group` labels on workflows. A group is a filter on the dashboards, not a
 * workspace. Saving a group writes a new revision of every workflow it changes, through fbmcp-c's existing config
 * endpoint.
 */
@Component({
  selector: 'app-groups-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="intro">
      <div>
        <h2>Groups</h2>
        <p class="muted">
          A group is a filter on the dashboards. It is stored as
          <span class="mono">dataset.group</span> in each workflow; saving a group writes a new
          revision of the workflows it changes.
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
      <div class="note">Your role can view groups but not change workflows (operator needed).</div>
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

        <div class="wf-list" role="group" aria-label="Workflows in this group">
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
            <p class="faint">No workflows yet.</p>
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
              <th>Workflows</th>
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
                  No groups yet. Create one to filter dashboards by a named set of workflows.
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
      font-size: 12px;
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
  private readonly api = inject(Api);
  protected readonly me = inject(Me);
  protected readonly maxName = MAX_SHARED_GROUP_NAME;
  protected readonly workflowGroup = workflowGroup;

  private readonly version = signal(0);
  protected readonly list = resource({
    params: () => ({ v: this.version() }),
    loader: () => this.api.invoke(listWorkflows, { PageSize: 500 }),
  });

  protected readonly workflows = computed<WorkflowDto[]>(() => this.list.value()?.items ?? []);
  protected readonly groups = computed(() => sharedGroups(this.workflows()));

  protected readonly draft = signal<GroupDraft | null>(null);
  protected readonly problem = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly message = signal<{ kind: 'ok' | 'error'; text: string } | null>(null);

  protected startNew(): void {
    if (!this.me.canChangeWorkflows()) return;
    this.problem.set(null);
    this.message.set(null);
    this.draft.set({ original: null, name: '', workflows: [] });
  }

  protected edit(g: SharedGroup): void {
    this.problem.set(null);
    this.message.set(null);
    this.draft.set({ original: g.name, name: g.name, workflows: [...g.workflows] });
  }

  protected cancel(): void {
    this.draft.set(null);
    this.problem.set(null);
  }

  protected setName(name: string): void {
    const d = this.draft();
    if (d) this.draft.set({ ...d, name });
  }

  protected toggle(id: string, checked: boolean): void {
    const d = this.draft();
    if (!d) return;
    const set = new Set(d.workflows);
    if (checked) set.add(id);
    else set.delete(id);
    this.draft.set({ ...d, workflows: [...set] });
  }

  protected async save(): Promise<void> {
    const d = this.draft();
    if (!d) return;
    const name = d.name.trim();
    const problem = groupProblem(this.groups(), name, d.workflows, d.original);
    if (problem) {
      this.problem.set(problem);
      return;
    }
    const changes = groupChanges(this.workflows(), { ...d, name });
    if (!changes.size) {
      this.cancel();
      return;
    }
    if (
      await this.apply(changes, d.original ? `Group “${name}” saved.` : `Group “${name}” created.`)
    )
      this.draft.set(null);
  }

  protected async remove(g: SharedGroup): Promise<void> {
    if (
      !confirm(
        `Delete “${g.name}”? Its ${g.workflows.length} workflow${g.workflows.length === 1 ? '' : 's'} become ungrouped.`,
      )
    )
      return;
    await this.apply(groupRemoval(this.workflows(), g.name), `Group “${g.name}” deleted.`);
  }

  private async apply(changes: Map<string, string | null>, done: string): Promise<boolean> {
    this.saving.set(true);
    this.problem.set(null);
    this.message.set(null);
    let saved = 0;
    const errors: string[] = [];
    for (const [id, group] of changes) {
      try {
        await this.writeGroup(id, group);
        saved++;
      } catch (e) {
        errors.push(`${id}: ${errorText(e)}`);
      }
    }
    this.version.update((v) => v + 1);
    this.saving.set(false);
    if (errors.length) {
      this.message.set({
        kind: 'error',
        text: `${saved} of ${changes.size} workflows saved. ${errors.join('; ')}`,
      });
      return false;
    }
    this.message.set({ kind: 'ok', text: `${done} ${saved} workflows updated.` });
    return true;
  }

  /** Sets one workflow's `dataset.group` as a new revision; a 412 is retried once on the newer revision. */
  private async writeGroup(id: string, group: string | null): Promise<void> {
    for (let attempt = 0; attempt < 2; attempt++) {
      const rev = await this.api.invoke(getWorkflow, { workflowId: id });
      const config = structuredClone(rev.config) as Record<string, unknown>;
      const dataset = (config['dataset'] as Record<string, unknown> | undefined) ?? {};
      if (group === null) delete dataset['group'];
      else dataset['group'] = group;
      config['dataset'] = dataset;
      try {
        await this.api.invoke(storeWorkflowConfig, {
          workflowId: id,
          'If-Match': rev.eTag,
          body: { config: config as JsonObject },
        });
        return;
      } catch (e) {
        if (attempt === 0 && e instanceof HttpErrorResponse && e.status === 412) continue;
        throw e;
      }
    }
  }
}

function errorText(e: unknown): string {
  if (e instanceof HttpErrorResponse) {
    if (e.status === 403) return 'your role cannot change workflows';
    if (e.status === 412) return 'changed meanwhile; reload and try again';
  }
  return 'could not save';
}
