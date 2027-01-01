// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Access } from '../core/access';
import { PRESET_META, WorkspaceDef } from './shared/workspace-resolver';
import { WorkspaceSwitcherBloc } from './workspace-switcher.bloc';

/**
 * Top-bar workspace switcher: displays the active workspace + domain preset pill,
 * and lets the user jump between configured workspaces or start a new ingestion setup.
 */
@Component({
  selector: 'app-workspace-switcher',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [WorkspaceSwitcherBloc],
  imports: [RouterLink],
  host: {
    '(document:click)': 'close($event)',
    '(document:keydown.escape)': 'hide()',
  },
  template: `
    <div class="switcher">
      <button
        type="button"
        class="trigger"
        [attr.aria-expanded]="open()"
        aria-haspopup="listbox"
        (click)="toggle()"
      >
        @if (active(); as ws) {
          <span class="dot" [style.background]="'var(' + presetToken(ws.preset) + ')'"></span>
          <span class="title">{{ ws.title }}</span>
          <span class="pill">{{ presetLabel(ws.preset) }}</span>
        } @else {
          <span class="title">Workspaces</span>
          @if (workspaces().length) {
            <span class="pill">{{ workspaces().length }}</span>
          }
        }
        <span class="caret" aria-hidden="true">▾</span>
      </button>

      @if (open()) {
        <div class="menu fade-in" role="listbox" aria-label="Workspaces">
          @for (ws of workspaces(); track ws.slug) {
            <button
              type="button"
              class="item"
              role="option"
              [class.current]="active()?.slug === ws.slug"
              [attr.aria-selected]="active()?.slug === ws.slug"
              (click)="select(ws)"
            >
              <span class="dot" [style.background]="'var(' + presetToken(ws.preset) + ')'"></span>
              <span class="info">
                <span class="name">{{ ws.title }}</span>
                <span class="meta faint">
                  {{ presetLabel(ws.preset) }} · {{ ws.workflows.length }}
                  {{ ws.workflows.length === 1 ? 'workflow' : 'workflows' }}
                </span>
              </span>
            </button>
          } @empty {
            <p class="empty muted">No workspaces configured yet.</p>
          }
          <div class="divider"></div>
          <a class="action" routerLink="/home" (click)="hide()">All workspaces</a>
          @if (access.opens('/administration/workflows/new')) {
            <a
              class="action primary-act"
              routerLink="/administration/workflows/new"
              (click)="hide()"
            >
              + Set up data ingestion
            </a>
          }
        </div>
      }
    </div>
  `,
  styles: `
    .switcher {
      position: relative;
      display: flex;
      align-items: center;
    }
    .trigger {
      display: inline-flex;
      align-items: center;
      gap: 7px;
      padding: 5px 10px;
      border: 1px solid var(--line);
      border-radius: var(--r-sm);
      background: var(--surface);
      color: var(--fg);
      font-size: var(--fs-sm);
      cursor: pointer;
      transition:
        border-color var(--t-fast) var(--ease),
        background var(--t-fast) var(--ease);
    }
    .trigger:hover {
      border-color: var(--line-strong);
      background: var(--hover);
    }
    .dot {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      flex-shrink: 0;
    }
    .title {
      font-weight: var(--fw-medium);
      max-width: 180px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .pill {
      font-size: var(--fs-2xs);
      padding: 1px 6px;
      border-radius: var(--r-pill);
      background: var(--bg);
      border: 1px solid var(--line);
      color: var(--fg-2);
    }
    .caret {
      font-size: var(--fs-2xs);
      color: var(--fg-3);
    }
    .menu {
      position: absolute;
      top: calc(100% + 6px);
      left: 0;
      min-width: 260px;
      padding: 6px;
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      background: var(--surface);
      box-shadow: var(--shadow-pop);
      z-index: 30;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .item {
      display: flex;
      align-items: center;
      gap: 9px;
      width: 100%;
      padding: 8px 10px;
      border: 0;
      border-radius: var(--r-sm);
      background: transparent;
      text-align: left;
      cursor: pointer;
    }
    .item:hover {
      background: var(--hover);
    }
    .item.current {
      background: var(--hover);
      font-weight: var(--fw-medium);
    }
    .info {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    .name {
      font-size: var(--fs-sm);
      color: var(--fg);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .meta {
      font-size: var(--fs-xs);
    }
    .empty {
      margin: 8px 10px;
      font-size: var(--fs-sm);
    }
    .divider {
      height: 1px;
      background: var(--line);
      margin: 4px 0;
    }
    .action {
      display: block;
      padding: 7px 10px;
      border-radius: var(--r-sm);
      text-decoration: none;
      font-size: var(--fs-sm);
      color: var(--fg-2);
    }
    .action:hover {
      background: var(--hover);
      color: var(--fg);
    }
    .primary-act {
      color: var(--fg);
      font-weight: var(--fw-medium);
    }
  `,
})
export class WorkspaceSwitcher {
  private readonly bloc = inject(WorkspaceSwitcherBloc);
  protected readonly access = inject(Access);
  readonly workspaces = input<readonly WorkspaceDef[]>([]);
  readonly activeSlug = input<string | null>(null);

  protected readonly open = this.bloc.open;
  protected readonly active = computed(
    () => this.workspaces().find((w) => w.slug === this.activeSlug()) ?? null,
  );

  protected presetLabel(p: WorkspaceDef['preset']): string {
    return PRESET_META[p].label;
  }

  protected presetToken(p: WorkspaceDef['preset']): string {
    return PRESET_META[p].badgeToken;
  }

  protected toggle(): void {
    this.bloc.add({ type: 'buttonPressed' });
  }

  protected hide(): void {
    this.bloc.add({ type: 'closed' });
  }

  protected select(ws: WorkspaceDef): void {
    this.bloc.add({ type: 'workspacePicked', slug: ws.slug });
  }

  protected close(e: Event): void {
    if (!(e.target as Element).closest('.switcher')) this.hide();
  }
}
