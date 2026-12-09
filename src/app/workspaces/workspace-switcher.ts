// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { PRESET_META, WorkspaceDef } from './shared/workspace-resolver';

/**
 * Top-bar workspace switcher: displays the active workspace + domain preset pill,
 * and lets the user jump between configured workspaces or start a new ingestion setup.
 */
@Component({
  selector: 'app-workspace-switcher',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  host: {
    '(document:click)': 'close($event)',
    '(document:keydown.escape)': 'open.set(false)',
  },
  template: `
    <div class="switcher">
      <button
        type="button"
        class="trigger"
        [attr.aria-expanded]="open()"
        aria-haspopup="listbox"
        (click)="open.set(!open())"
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
          <a class="action" routerLink="/workspaces" (click)="open.set(false)">All workspaces</a>
          <a class="action primary-act" routerLink="/settings/workflows/new" (click)="open.set(false)">
            + Set up data ingestion
          </a>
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
      font-size: 13px;
      cursor: pointer;
      transition: border-color var(--t-fast) var(--ease), background var(--t-fast) var(--ease);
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
      font-weight: 500;
      max-width: 180px;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .pill {
      font-size: 11px;
      padding: 1px 6px;
      border-radius: 999px;
      background: var(--bg);
      border: 1px solid var(--line);
      color: var(--fg-2);
    }
    .caret {
      font-size: 11px;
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
      font-weight: 500;
    }
    .info {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    .name {
      font-size: 13px;
      color: var(--fg);
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .meta {
      font-size: 11.5px;
    }
    .empty {
      margin: 8px 10px;
      font-size: 12.5px;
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
      font-size: 12.5px;
      color: var(--fg-2);
    }
    .action:hover {
      background: var(--hover);
      color: var(--fg);
    }
    .primary-act {
      color: var(--fg);
      font-weight: 500;
    }
  `,
})
export class WorkspaceSwitcher {
  private readonly router = inject(Router);
  readonly workspaces = input<readonly WorkspaceDef[]>([]);
  readonly activeSlug = input<string | null>(null);

  protected readonly open = signal(false);
  protected readonly active = computed(
    () => this.workspaces().find((w) => w.slug === this.activeSlug()) ?? null,
  );

  protected presetLabel(p: WorkspaceDef['preset']): string {
    return PRESET_META[p].label;
  }

  protected presetToken(p: WorkspaceDef['preset']): string {
    return PRESET_META[p].badgeToken;
  }

  protected select(ws: WorkspaceDef): void {
    this.open.set(false);
    void this.router.navigate(['/w', ws.slug]);
  }

  protected close(e: Event): void {
    if (!(e.target as Element).closest('.switcher')) this.open.set(false);
  }
}
