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

/** The picker's button text: "All workflows", the one picked, or how many. */
export function pickerLabel(selected: readonly string[], all = 'All workflows'): string {
  if (!selected.length) return all;
  return selected.length === 1 ? selected[0] : `${selected.length} workflows`;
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
 * Picks the workflows a page shows: all of them, one, or any set (Explore, Fleet, Coverage). It replaces
 * the "All workflows / one workflow" dropdowns. The page owns the choice (its URL or a signal); this only draws it
 * and says what changed. An empty list means all workflows.
 */
@Component({
  selector: 'app-workflow-picker',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(document:click)': 'outside($event)',
    '(document:keydown.escape)': 'open.set(false)',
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
        <label class="row all">
          <input type="checkbox" [checked]="!selected().length" (change)="set([])" />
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
  protected readonly open = signal(false);
  protected readonly query = signal('');
  protected readonly label = computed(() => pickerLabel(this.selected(), this.allLabel()));
  protected readonly shown = computed(() => {
    const q = this.query().trim().toLowerCase();
    return q ? this.workflows().filter((w) => w.toLowerCase().includes(q)) : this.workflows();
  });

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

  protected set(list: string[]): void {
    this.selectedChange.emit(list);
  }

  protected outside(e: Event): void {
    if (this.open() && !this.host.nativeElement.contains(e.target as Node)) this.open.set(false);
  }
}
