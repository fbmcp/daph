// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { WorkflowGroup } from '../api/generated/models';
import { WorkflowGroupStore } from '../core/workflow-group-store';
import {
  groupProblem,
  groupState,
  MAX_GROUP_NAME,
  MAX_GROUP_WORKFLOWS,
  matchingGroup,
  MIN_GROUP_WORKFLOWS,
  onlyGroup,
  putGroup,
  removeGroup,
  shownGroups,
  toggleGroup,
} from '../core/workflow-groups';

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
 * Turns one workflow on or off. "All" (an empty list) counts as every workflow on, so turning one off from there
 * keeps the others. Turning off the last one, or turning on the last missing one, is all workflows again.
 */
export function togglePick(
  selected: readonly string[],
  all: readonly string[],
  id: string,
): string[] {
  const on = new Set(selected.length ? selected : all);
  if (on.has(id)) on.delete(id);
  else on.add(id);
  if (!on.size || all.every((w) => on.has(w))) return [];
  return all.filter((w) => on.has(w));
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
      (click)="open.set(!open())"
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
            (input)="query.set($any($event.target).value)"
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
                  (input)="draft.set($any($event.target).value)"
                />
                @if (canReplace(g)) {
                  <label class="check">
                    <input
                      type="checkbox"
                      [checked]="replace()"
                      (change)="replace.set($any($event.target).checked)"
                    />
                    <span>Use the {{ selected().length }} workflows picked now</span>
                  </label>
                }
                @if (problem()) {
                  <p class="problem">{{ problem() }}</p>
                }
                <div class="actions">
                  <button type="submit" class="btn small primary" [disabled]="store.saving()">
                    Save
                  </button>
                  <button type="button" class="btn small ghost" (click)="cancel()">Cancel</button>
                  <button
                    type="button"
                    class="btn small ghost danger"
                    [disabled]="store.saving()"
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
              (input)="draft.set($any($event.target).value)"
            />
            @if (problem()) {
              <p class="problem">{{ problem() }}</p>
            }
            <div class="actions">
              <button type="submit" class="btn small primary" [disabled]="store.saving()">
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
      font-size: 13px;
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
      font-size: 11.5px;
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
      font-size: 12.5px;
    }
    .head {
      margin: 4px 8px 2px;
      font-size: 11.5px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    .count {
      margin-left: auto;
      font-size: 11.5px;
    }
    .save {
      width: 100%;
      padding: 6px 8px;
      border: 0;
      border-radius: var(--r-sm);
      background: none;
      color: var(--fg-2);
      font: inherit;
      font-size: 13px;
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
      font-size: 12.5px;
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
      font-size: 12px;
    }
  `,
})
export class WorkflowPicker {
  /** Every workflow there is. */
  readonly workflows = input.required<readonly string[]>();
  /** The picked ones; empty for all. */
  readonly selected = input<readonly string[]>([]);
  /** What "none picked" means on this page: "All workflows", or "Each tile's own" on a dashboard. */
  readonly allLabel = input('All workflows');
  /** The new choice; empty for all. */
  readonly selectedChange = output<string[]>();

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly store = inject(WorkflowGroupStore);
  protected readonly open = signal(false);
  protected readonly query = signal('');
  protected readonly maxName = MAX_GROUP_NAME;
  /** The user's groups, with only the workflows this page knows. */
  private readonly known = computed(() => shownGroups(this.store.groups(), this.workflows()));
  private readonly matched = computed(() => matchingGroup(this.selected(), this.known()));
  protected readonly label = computed(() =>
    pickerLabel(this.selected(), this.allLabel(), this.matched()?.name ?? null),
  );
  protected readonly shown = computed(() => {
    const q = this.query().trim().toLowerCase();
    return q ? this.workflows().filter((w) => w.toLowerCase().includes(q)) : this.workflows();
  });
  protected readonly groups = computed(() => {
    const q = this.query().trim().toLowerCase();
    return q ? this.known().filter((g) => g.name.toLowerCase().includes(q)) : this.known();
  });
  /** The picked workflows can become a new group: 2-20 of them, and no group is exactly them. */
  protected readonly canSave = computed(() => {
    const n = this.selected().length;
    return n >= MIN_GROUP_WORKFLOWS && n <= MAX_GROUP_WORKFLOWS && !this.matched();
  });

  /** The "Save as group" form is open. */
  protected readonly naming = signal(false);
  /** The name of the group being renamed or deleted. */
  protected readonly editing = signal<string | null>(null);
  protected readonly draft = signal('');
  protected readonly replace = signal(false);
  protected readonly problem = signal<string | null>(null);

  constructor() {
    void this.store.load();
  }

  protected stateOf(g: WorkflowGroup): 'all' | 'some' | 'none' {
    return groupState(g, this.selected());
  }

  protected pickGroup(g: WorkflowGroup): void {
    this.selectedChange.emit(toggleGroup(this.selected(), this.workflows(), g));
  }

  protected onlyOf(g: WorkflowGroup): void {
    this.set(onlyGroup(this.workflows(), g));
    this.open.set(false);
  }

  protected startNew(): void {
    this.cancel();
    this.naming.set(true);
  }

  protected edit(g: WorkflowGroup): void {
    this.cancel();
    this.editing.set(g.name);
    this.draft.set(g.name);
  }

  protected cancel(): void {
    this.naming.set(false);
    this.editing.set(null);
    this.draft.set('');
    this.replace.set(false);
    this.problem.set(null);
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

  protected async saveNew(): Promise<void> {
    const group = { name: this.draft().trim(), workflows: [...this.selected()] };
    const problem = groupProblem(this.store.groups(), group.name, group.workflows);
    if (problem) return this.problem.set(problem);
    await this.commit((list) => putGroup(list, group));
  }

  protected async saveEdit(g: WorkflowGroup): Promise<void> {
    // The saved group, not the one shown: it may also hold workflows this page does not know.
    const saved = this.store.groups().find((x) => x.name === g.name) ?? g;
    const workflows = this.replace() ? [...this.selected()] : saved.workflows;
    const group = { name: this.draft().trim(), workflows };
    const problem = groupProblem(this.store.groups(), group.name, workflows, g.name);
    if (problem) return this.problem.set(problem);
    await this.commit((list) => putGroup(list, group, g.name));
  }

  protected async remove(g: WorkflowGroup): Promise<void> {
    await this.commit((list) => removeGroup(list, g.name));
  }

  private async commit(change: (groups: WorkflowGroup[]) => WorkflowGroup[]): Promise<void> {
    this.problem.set(null);
    if (await this.store.save(change)) this.cancel();
    else this.problem.set(this.store.error());
  }

  protected isOn(id: string): boolean {
    return !this.selected().length || this.selected().includes(id);
  }

  protected toggle(id: string): void {
    this.selectedChange.emit(togglePick(this.selected(), this.workflows(), id));
  }

  protected only(id: string): void {
    this.set(this.workflows().length === 1 ? [] : [id]);
    this.open.set(false);
  }

  /** "All workflows" ticked or unticked. When that changes nothing (one workflow), the box shows the pick again. */
  protected all(e: Event): void {
    const next = toggleAll(this.selected(), this.workflows());
    (e.target as HTMLInputElement).checked = !next.length;
    this.set(next);
  }

  protected set(list: string[]): void {
    this.selectedChange.emit(list);
  }

  /** Closes the menu and drops a half-written group name. */
  protected close(): void {
    this.open.set(false);
    this.cancel();
  }

  protected outside(e: Event): void {
    // The path, not the target: a click that swaps a group's row for its form has detached the target by now.
    if (this.open() && !e.composedPath().includes(this.host.nativeElement)) this.close();
  }
}
