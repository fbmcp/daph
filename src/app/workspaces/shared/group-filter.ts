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
 * The group pills above a dashboard: All, each shared `dataset.group`, and Other for workflows without a group.
 * Picking one filters the dashboard to that group's workflows. The groups are labels only; the URL keeps workflow
 * ids, exactly like the workflow picker.
 */
@Component({
  selector: 'app-group-filter',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    @if (groups().length) {
      <div class="group-pills" role="group" aria-label="Filter workflows by group">
        <button type="button" class="pill" [class.on]="picked() === '__all__'" (click)="clear()">
          All
        </button>
        @for (g of groups(); track g.name) {
          <button
            type="button"
            class="pill"
            [class.on]="picked() === g.name"
            (click)="pick(g.name)"
          >
            {{ g.name }}
          </button>
        }
        @if (hasOther()) {
          <button
            type="button"
            class="pill"
            [class.on]="picked() === '__other__'"
            (click)="pick('__other__')"
          >
            Other
          </button>
        }
        @if (manageHref(); as href) {
          <a class="manage faint" [routerLink]="href">Manage groups</a>
        }
      </div>
    }
  `,
  styles: `
    .group-pills {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
    }
    .pill {
      padding: 4px 10px;
      border: 1px solid var(--line);
      border-radius: 999px;
      background: var(--surface);
      color: var(--fg-2);
      font-size: 12px;
      cursor: pointer;
    }
    .pill:hover {
      border-color: var(--line-strong);
      color: var(--fg);
    }
    .pill.on {
      background: var(--accent);
      border-color: var(--accent);
      color: var(--accent-fg);
      font-weight: 500;
    }
    .manage {
      margin-left: 4px;
      font-size: 12px;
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
    return [...names].sort((a, b) => a.localeCompare(b)).map((name) => ({ name }));
  });

  protected readonly hasOther = computed(() => this.workflows().some((w) => !groupName(w)));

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

  protected clear(): void {
    this.selectedChange.emit([]);
  }

  protected pick(name: string): void {
    if (this.picked() === name) {
      this.selectedChange.emit([]);
      return;
    }
    const ids = this.idsOf(name === OTHER ? null : name);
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
