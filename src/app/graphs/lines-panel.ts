// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RowsTable } from './rows-table';

/**
 * The last step of the drill-down: the matched lines, with a search box. Which lines show is decided by the scope
 * (workflows, source, range, conditions); the panel only draws them and reports a search or a clicked line.
 */
@Component({
  selector: 'app-lines-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RowsTable],
  template: `
    <div class="rows-bar">
      <input
        class="input search"
        type="search"
        [placeholder]="'Search ' + rowsLabel() + '…'"
        [attr.aria-label]="'Search ' + rowsLabel() + ' by text'"
        [value]="text()"
        (input)="search.emit($any($event.target).value)"
      />
      @if (workflows().length > 1) {
        <span class="muted note">
          {{ capital(rowsLabel()) }} of {{ workflows().length }} workflows, newest first, side by
          side.
        </span>
      }
      <ng-content />
    </div>
    <app-rows-table
      [workflow]="workflows().join(',') || undefined"
      [terminal]="terminal()"
      [untimed]="untimed()"
      [words]="words()"
      [sourceLabel]="sourceLabel()"
      [from]="from()"
      [to]="to()"
      [text]="text().trim()"
      [selected]="selected()"
      [attrs]="attrs()"
      (open)="open.emit($event)"
    />
  `,
  styles: `
    :host {
      display: block;
    }
    .rows-bar {
      display: flex;
      align-items: center;
      gap: 12px;
      flex-wrap: wrap;
      margin-top: 16px;
    }
    .rows-bar .search {
      flex: 0 1 360px;
    }
    .rows-bar + app-rows-table {
      display: block;
      margin-top: 12px;
    }
  `,
})
export class LinesPanel {
  readonly workflows = input.required<readonly string[]>();
  readonly terminal = input<string>();
  readonly untimed = input(false);
  readonly words = input<{ one: string; many: string }>();
  readonly sourceLabel = input('Source');
  /** What a line is called, plural: "events", "grades". */
  readonly rowsLabel = input('rows');
  readonly from = input(0);
  readonly to = input(0);
  readonly text = input('');
  readonly selected = input<string>();
  readonly attrs = input<Record<string, string>>();
  /** The search box changed (the page waits for typing to pause). */
  readonly search = output<string>();
  /** A line was clicked: its id. */
  readonly open = output<string>();

  protected capital(s: string): string {
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
}
