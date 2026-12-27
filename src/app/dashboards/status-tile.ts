// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  OnChanges,
  input,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { seesInstallation } from '../core/me';
import type { TileSpec } from '../data/dashboard-types';
import type { Thresholds } from '../overview/attention';
import { StatusTileBloc } from './status-tile.bloc';

/**
 * The status tiles: what needs attention, the newest runs, the agents, and a note.
 * They show the present, so they take no range; attention and runs may be narrowed to one workflow.
 */
@Component({
  selector: 'app-status-tile',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [StatusTileBloc],
  imports: [RouterLink],
  template: `
    @switch (spec().kind) {
      @case ('note') {
        <p class="note">{{ spec().note }}</p>
      }
      @default {
        @if (view.isLoading() && !view.hasValue()) {
          <div class="skeleton skel"></div>
        } @else if (view.error()) {
          <p class="muted">Could not read this tile's data.</p>
        } @else if (view.value(); as v) {
          @if (!v.length) {
            <p class="muted empty">{{ emptyText() }}</p>
          }
          <ul class="list">
            @for (i of v; track $index) {
              <li>
                @if (i.path && leads(i.path)) {
                  <a class="row" [routerLink]="i.path" [queryParams]="i.query">
                    <i class="dot" [attr.data-tone]="i.tone"></i>
                    <span class="text">{{ i.text }}</span>
                    <span class="faint side">{{ i.side }}</span>
                  </a>
                } @else {
                  <div class="row">
                    <i class="dot" [attr.data-tone]="i.tone"></i>
                    <span class="text">{{ i.text }}</span>
                    <span class="faint side">{{ i.side }}</span>
                  </div>
                }
              </li>
            }
          </ul>
        }
      }
    }
  `,
  styles: `
    :host {
      display: block;
      min-height: 0;
    }
    .note {
      margin: 0;
      white-space: pre-wrap;
      font-size: var(--fs-sm);
      line-height: 1.5;
    }
    .skel {
      height: 120px;
    }
    .empty {
      margin: 0 0 4px;
      font-size: var(--fs-sm);
    }
    .list {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    .row {
      display: grid;
      grid-template-columns: 10px minmax(0, 1fr) auto;
      align-items: baseline;
      gap: 8px;
      padding: 5px 2px;
      border-bottom: 1px solid var(--line);
      color: inherit;
      font-size: var(--fs-sm);
      text-decoration: none;
    }
    li:last-child .row {
      border-bottom: 0;
    }
    a.row:hover .text {
      text-decoration: underline;
    }
    .text {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .side {
      font-size: var(--fs-xs);
      white-space: nowrap;
    }
    .dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: var(--fg-3);
    }
    .dot[data-tone='bad'] {
      background: var(--danger);
    }
    .dot[data-tone='warn'] {
      background: var(--warn, #d97706);
    }
    .dot[data-tone='ok'] {
      background: var(--ok);
    }
    .dot[data-tone='run'] {
      background: var(--accent);
    }
  `,
})
export class StatusTile implements OnChanges {
  readonly spec = input.required<TileSpec>();
  /** Attention thresholds for this tile; they win over each workflow's own. */
  readonly config = input<Partial<Thresholds>>({});

  private readonly bloc = inject(StatusTileBloc);
  protected readonly view = this.bloc.view;
  private readonly staffPages = seesInstallation();

  /** Whether the user may open where the line leads: the settings pages may be for staff only. */
  protected leads(path: string[]): boolean {
    return this.staffPages() || !path[0]!.startsWith('/settings/');
  }

  protected readonly emptyText = computed(() => {
    switch (this.spec().kind) {
      case 'attention':
        return 'Nothing unusual in the last 24 hours.';
      case 'runs':
        return 'No runs yet.';
      default:
        return 'No agents registered.';
    }
  });

  ngOnChanges(): void {
    this.bloc.add({ type: 'opened', spec: this.spec(), config: this.config() });
  }
}
