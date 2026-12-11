// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';

/** One workflow as a group filter sees it: its id and its `dataset.group` label. */
export interface GroupFilterItem {
  id: string;
  group?: string | null;
}

const ALL = '__all__';
const NONE = '__none__';
const OTHER = '__other__';

/**
 * The group dropdown above a dashboard: All, each shared `dataset.group` with its number of workflows, and "No group"
 * for workflows without one. Picking one filters the dashboard to that group's workflows. The groups are labels only; the URL keeps workflow
 * ids, exactly like the workflow picker.
 */
@Component({
  selector: 'app-group-filter',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    @if (groups().length) {
      <div class="group-pick">
        <label>
          <span class="faint">Group</span>
          <select
            class="input"
            aria-label="Filter workflows by group"
            (change)="choose($any($event.target).value)"
          >
            <option value="__all__" [selected]="picked() === '__all__'">All groups</option>
            @for (g of groups(); track g.name) {
              <option [value]="g.name" [selected]="picked() === g.name">
                {{ g.name }} ({{ g.count }})
              </option>
            }
            @if (otherCount()) {
              <option value="__other__" [selected]="picked() === '__other__'">
                No group ({{ otherCount() }})
              </option>
            }
            @if (picked() === '__none__') {
              <option value="__none__" disabled selected>Custom selection</option>
            }
          </select>
        </label>
        @if (manageHref(); as href) {
          <a class="manage faint" [routerLink]="href">Manage</a>
        }
      </div>
    }
  `,
  styles: `
    /* One dropdown, however many groups there are. */
    .group-pick {
      display: inline-flex;
      align-items: center;
      gap: var(--sp-2);
    }
    label {
      display: inline-flex;
      align-items: center;
      gap: var(--sp-2);
      font-size: var(--fs-xs);
    }
    select {
      max-width: 280px;
      height: 34px;
      padding-left: 14px;
      border-radius: var(--r-pill);
      font-size: var(--fs-sm);
      text-overflow: ellipsis;
    }
    .manage {
      font-size: var(--fs-xs);
      text-decoration: none;
    }
    .manage:hover {
      color: var(--fg);
    }
  `,
})
export class GroupFilter {
  readonly workflows = input.required<readonly GroupFilterItem[]>();
  readonly selected = input<readonly string[]>([]);
  readonly manageHref = input<string | null>(null);
  readonly selectedChange = output<string[]>();

  protected readonly groups = computed(() => {
    const names = new Set<string>();
    for (const w of this.workflows()) {
      const g = groupName(w);
      if (g) names.add(g);
    }
    return [...names]
      .sort((a, b) => a.localeCompare(b))
      .map((name) => ({ name, count: this.idsOf(name).length }));
  });

  protected readonly otherCount = computed(() => this.idsOf(null).length);
  private readonly hasOther = computed(() => this.otherCount() > 0);

  /** The group whose workflows are exactly the picked ones; All for an empty pick, None for any other partial set. */
  protected readonly picked = computed(() => {
    const sel = this.selected();
    if (!sel.length) return ALL;
    const on = new Set(sel);
    for (const { name } of this.groups()) {
      if (this.sameSet(this.idsOf(name), on)) return name;
    }
    if (this.hasOther() && this.sameSet(this.idsOf(null), on)) return OTHER;
    return NONE;
  });

  /** A pick from the dropdown: All clears the filter; a group selects exactly its workflows. */
  protected choose(value: string): void {
    if (value === ALL || value === NONE) {
      this.selectedChange.emit([]);
      return;
    }
    const ids = this.idsOf(value === OTHER ? null : value);
    this.selectedChange.emit(ids.length === this.workflows().length ? [] : ids);
  }

  private idsOf(group: string | null): string[] {
    return this.workflows()
      .filter((w) => groupName(w) === group)
      .map((w) => w.id);
  }

  private sameSet(ids: readonly string[], on: ReadonlySet<string>): boolean {
    return ids.length === on.size && ids.every((id) => on.has(id));
  }
}

/** A workflow's group label, trimmed; null when it has none. */
export function groupName(w: GroupFilterItem): string | null {
  return typeof w.group === 'string' && w.group.trim() ? w.group.trim() : null;
}
