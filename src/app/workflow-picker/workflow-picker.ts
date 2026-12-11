// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  OnChanges,
} from '@angular/core';
import { outputFromObservable } from '@angular/core/rxjs-interop';
import type { WorkflowGroup } from '../data/models/workflows';
import {
  groupState,
  MAX_GROUP_NAME,
  MAX_GROUP_WORKFLOWS,
  MIN_GROUP_WORKFLOWS,
} from '../core/workflow-groups';
import { WorkflowPickerBloc } from './workflow-picker.bloc';

/** The picker's button text: "All workflows", the one picked, the group they make up, or how many. */
export function pickerLabel(
  selected: readonly string[],
  all = 'All workflows',
  group: string | null = null,
): string {
  if (!selected.length) return all;
  if (group) return group;
  return selected.length === 1 ? selected[0] : `${selected.length} workflows`;
}

/**
 * Ticks or unticks "All workflows". Unticking it leaves only the first workflow on: a pick can never be empty, since
 * empty means all. With one workflow there is nothing to untick. Ticking it is all workflows again.
 */
export function toggleAll(selected: readonly string[], all: readonly string[]): string[] {
  return !selected.length && all.length > 1 ? [all[0]] : [];
}

/**
 * Picks the workflows a page shows: all of them, one, or any set (Explore, Fleet, dashboards). It replaces
 * the "All workflows / one workflow" dropdowns. The page owns the choice (its URL or a signal); this only draws it
 * and says what changed. An empty list means all workflows.
 *
 * The user's named groups (`WorkflowGroupStore`) are listed first: ticking one ticks its workflows, and the picked
 * workflows can be saved as a new group. A group never reaches the page or the URL, only its workflow ids.
 */
@Component({
  selector: 'app-workflow-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [WorkflowPickerBloc],
  host: {
    '(document:click)': 'outside($event)',
    '(document:keydown.escape)': 'close()',
  },
  template: `
    <button
      type="button"
      class="input trigger"
      [class.data]="selected().length === 1"
      aria-haspopup="dialog"
      [attr.aria-expanded]="open()"
      [attr.aria-label]="'Workflows: ' + label()"
      [title]="selected().length > 1 ? selected().join(', ') : label()"
      (click)="toggleOpen()"
    >
      <span class="text">{{ label() }}</span>
      <svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true">
        <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.5" />
      </svg>
    </button>
    @if (open()) {
      <div class="pop-menu panel-pop" role="dialog" aria-label="Pick workflows">
        @if (workflows().length > 8) {
          <input
            class="input small find"
            type="search"
            placeholder="Find a workflow…"
            aria-label="Find a workflow"
            [value]="query()"
            (input)="typeQuery($any($event.target).value)"
          />
        }
        @if (groups().length) {
          <p class="head faint">Groups</p>
          @for (g of groups(); track g.name) {
            @if (editing() === g.name) {
              <form class="form" (submit)="$event.preventDefault(); saveEdit(g)">
                <input
                  class="input small"
                  aria-label="Group name"
                  [maxLength]="maxName"
                  [value]="draft()"
                  (input)="typeDraft($any($event.target).value)"
                />
                @if (canReplace(g)) {
                  <label class="check">
                    <input
                      type="checkbox"
                      [checked]="replace()"
                      (change)="setReplace($any($event.target).checked)"
                    />
                    <span>Use the {{ selected().length }} workflows picked now</span>
                  </label>
                }
                @if (problem()) {
                  <p class="problem">{{ problem() }}</p>
                }
                <div class="actions">
                  <button type="submit" class="btn small primary" [disabled]="saving()">
                    Save
                  </button>
                  <button type="button" class="btn small ghost" (click)="cancel()">Cancel</button>
                  <button
                    type="button"
                    class="btn small ghost danger"
                    [disabled]="saving()"
                    (click)="remove(g)"
                  >
                    Delete
                  </button>
                </div>
              </form>
            } @else {
              <div class="row">
                <label [title]="g.workflows.join(', ')">
                  <input
                    type="checkbox"
                    [checked]="stateOf(g) === 'all'"
                    [indeterminate]="stateOf(g) === 'some'"
                    (change)="pickGroup(g)"
                  />
                  <span class="name">{{ g.name }}</span>
                  <span class="faint count">{{ g.workflows.length }}</span>
                </label>
                <button
                  type="button"
                  class="only"
                  [title]="'Show only ' + g.name"
                  (click)="onlyOf(g)"
                >
                  only
                </button>
                <button
                  type="button"
                  class="only"
                  [title]="'Rename or delete ' + g.name"
                  (click)="edit(g)"
                >
                  edit
                </button>
              </div>
            }
          }
          <div class="menu-sep"></div>
        }
        <label class="row all">
          <input type="checkbox" [checked]="!selected().length" (change)="all($event)" />
          <span>{{ allLabel() }}</span>
        </label>
        <div class="menu-sep"></div>
        @for (w of shown(); track w) {
          <div class="row">
            <label>
              <input type="checkbox" [checked]="isOn(w)" (change)="toggle(w)" />
              <span class="mono name">{{ w }}</span>
            </label>
            <button type="button" class="only" [title]="'Show only ' + w" (click)="only(w)">
              only
            </button>
          </div>
        } @empty {
          <p class="faint none">No workflow matches.</p>
        }
        @if (naming()) {
          <div class="menu-sep"></div>
          <form class="form" (submit)="$event.preventDefault(); saveNew()">
            <input
              class="input small"
              placeholder="Group name, e.g. Hardware errors"
              aria-label="Group name"
              [maxLength]="maxName"
              [value]="draft()"
              (input)="typeDraft($any($event.target).value)"
            />
            @if (problem()) {
              <p class="problem">{{ problem() }}</p>
            }
            <div class="actions">
              <button type="submit" class="btn small primary" [disabled]="saving()">
                Save group
              </button>
              <button type="button" class="btn small ghost" (click)="cancel()">Cancel</button>
            </div>
          </form>
        } @else if (canSave()) {
          <div class="menu-sep"></div>
          <button type="button" class="save" (click)="startNew()">
            Save these {{ selected().length }} as a group…
          </button>
        }
      </div>
    }
  `,
  styles: `
    :host {
      position: relative;
      display: inline-block;
    }
    .trigger {
      display: inline-flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-width: 160px;
      max-width: 240px;
      cursor: pointer;
      text-align: left;
    }
    /* In a dashboard's scope line the trigger matches the other pill pickers. */
    :host(.pill) .trigger {
      height: 34px;
      padding: 0 14px;
      border-radius: var(--r-pill);
      font-size: var(--fs-xs);
    }
    .text {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .panel-pop {
      position: absolute;
      z-index: 30;
      top: calc(100% + 4px);
      left: 0;
      width: max-content;
      min-width: 100%;
      max-width: 320px;
    }
    .find {
      width: 100%;
      margin-bottom: 4px;
    }
    .row {
      display: flex;
      align-items: center;
      gap: 8px;
      border-radius: var(--r-sm);
      font-size: var(--fs-sm);
    }
    .row:hover {
      background: color-mix(in srgb, var(--fg) 5%, transparent);
    }
    .row label,
    label.row {
      display: flex;
      flex: 1;
      align-items: center;
      gap: 8px;
      min-width: 0;
      padding: 6px 8px;
      cursor: pointer;
    }
    .name {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .only {
      visibility: hidden;
      margin-right: 4px;
      padding: 2px 6px;
      border: 0;
      border-radius: var(--r-sm);
      background: none;
      color: var(--fg-2);
      font: inherit;
      font-size: var(--fs-xs);
      cursor: pointer;
    }
    .row:hover .only,
    .only:focus-visible {
      visibility: visible;
    }
    .only:hover {
      color: var(--fg);
      text-decoration: underline;
    }
    .none {
      margin: 6px 8px;
      font-size: var(--fs-sm);
    }
    .head {
      margin: 4px 8px 2px;
      font-size: var(--fs-xs);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .count {
      margin-left: auto;
      font-size: var(--fs-xs);
    }
    .save {
      width: 100%;
      padding: 6px 8px;
      border: 0;
      border-radius: var(--r-sm);
      background: none;
      color: var(--fg-2);
      font: inherit;
      font-size: var(--fs-sm);
      text-align: left;
      cursor: pointer;
    }
    .save:hover {
      background: color-mix(in srgb, var(--fg) 5%, transparent);
      color: var(--fg);
    }
    .form {
      display: flex;
      flex-direction: column;
      gap: 6px;
      padding: 6px 8px;
    }
    .form .input {
      width: 100%;
    }
    .check {
      display: flex;
      align-items: center;
      gap: 8px;
      font-size: var(--fs-sm);
      cursor: pointer;
    }
    .actions {
      display: flex;
      gap: 6px;
    }
    .actions .danger {
      margin-left: auto;
    }
    .problem {
      margin: 0;
      color: var(--danger);
      font-size: var(--fs-xs);
    }
  `,
})
export class WorkflowPicker implements OnChanges {
  private readonly bloc = inject(WorkflowPickerBloc);

  /** Every workflow there is. */
  readonly workflows = input.required<readonly string[]>();
  /** The picked ones; empty for all. */
  readonly selected = input<readonly string[]>([]);
  /** What "none picked" means on this page: "All workflows", or "Each tile's own" on a dashboard. */
  readonly allLabel = input('All workflows');
  /** The new choice; empty for all. */
  readonly selectedChange = outputFromObservable(this.bloc.changes);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly maxName = MAX_GROUP_NAME;
  protected readonly open = computed(() => this.bloc.state().open);
  protected readonly query = computed(() => this.bloc.state().query);
  protected readonly naming = computed(() => this.bloc.state().naming);
  protected readonly editing = computed(() => this.bloc.state().editing);
  protected readonly draft = computed(() => this.bloc.state().draft);
  protected readonly replace = computed(() => this.bloc.state().replace);
  protected readonly problem = computed(() => this.bloc.state().problem);
  protected readonly saving = this.bloc.saving;
  protected readonly loadError = this.bloc.loadError;
  protected readonly shown = this.bloc.shown;
  protected readonly groups = this.bloc.groups;
  protected readonly canSave = this.bloc.canSave;
  protected readonly label = computed(() =>
    pickerLabel(this.selected(), this.allLabel(), this.bloc.matched()?.name ?? null),
  );

  ngOnChanges(): void {
    this.bloc.add({
      type: 'inputsChanged',
      workflows: this.workflows(),
      selected: this.selected(),
    });
  }

  protected stateOf(g: WorkflowGroup): 'all' | 'some' | 'none' {
    return groupState(g, this.selected());
  }

  /** The workflows picked now could replace this group's. */
  protected canReplace(g: WorkflowGroup): boolean {
    const n = this.selected().length;
    return (
      n >= MIN_GROUP_WORKFLOWS &&
      n <= MAX_GROUP_WORKFLOWS &&
      !(n === g.workflows.length && g.workflows.every((w) => this.selected().includes(w)))
    );
  }

  protected isOn(id: string): boolean {
    return !this.selected().length || this.selected().includes(id);
  }

  protected toggleOpen(): void {
    this.bloc.add({ type: 'buttonPressed' });
  }

  protected typeQuery(query: string): void {
    this.bloc.add({ type: 'queryTyped', query });
  }

  protected typeDraft(draft: string): void {
    this.bloc.add({ type: 'draftTyped', draft });
  }

  protected setReplace(replace: boolean): void {
    this.bloc.add({ type: 'replaceSet', replace });
  }

  protected pickGroup(group: WorkflowGroup): void {
    this.bloc.add({ type: 'groupToggled', group });
  }

  protected onlyOf(group: WorkflowGroup): void {
    this.bloc.add({ type: 'groupOnlyPicked', group });
  }

  protected startNew(): void {
    this.bloc.add({ type: 'newStarted' });
  }

  protected edit(g: WorkflowGroup): void {
    this.bloc.add({ type: 'editStarted', group: g.name });
  }

  protected cancel(): void {
    this.bloc.add({ type: 'cancelled' });
  }

  protected saveNew(): void {
    this.bloc.add({ type: 'newSaved' });
  }

  protected saveEdit(group: WorkflowGroup): void {
    this.bloc.add({ type: 'editSaved', group });
  }

  protected remove(g: WorkflowGroup): void {
    this.bloc.add({ type: 'removePressed', group: g.name });
  }

  protected toggle(id: string): void {
    this.bloc.add({ type: 'workflowToggled', id });
  }

  protected only(id: string): void {
    this.bloc.add({ type: 'onlyPicked', id });
  }

  /** "All workflows" ticked or unticked. When that changes nothing (one workflow), the box shows the pick again. */
  protected all(e: Event): void {
    const next = toggleAll(this.selected(), this.workflows());
    (e.target as HTMLInputElement).checked = !next.length;
    this.set(next);
  }

  protected set(workflows: string[]): void {
    this.bloc.add({ type: 'picked', workflows });
  }

  protected close(): void {
    this.bloc.add({ type: 'closed' });
  }

  protected outside(e: Event): void {
    // The path, not the target: a click that swaps a group's row for its form has detached the target by now.
    if (this.open() && !e.composedPath().includes(this.host.nativeElement)) this.close();
  }
}
