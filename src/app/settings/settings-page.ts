// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AssistService } from '../ai/assist';
import { ownHousesPortal, PORTAL_CONFIG } from '../core/config';
import { Me } from '../core/me';
import { WORDS } from '../core/words';
import { SandboxService } from '../sandbox/sandbox-service';
import { settingsGroups } from './settings-menu';

@Component({
  selector: 'app-settings-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <h1>Settings</h1>
    <div class="layout">
      <nav aria-label="Settings">
        @for (g of groups(); track g.title) {
          <div class="group" role="group" [attr.aria-label]="g.title">
            <span class="group-title">{{ g.title }}</span>
            @for (l of g.links; track l.path) {
              <a [routerLink]="l.path" routerLinkActive="active">{{ l.label }}</a>
            }
          </div>
        }
      </nav>
      <div class="content fade-in">
        <router-outlet />
      </div>
    </div>
  `,
  styles: `
    .layout {
      display: grid;
      grid-template-columns: 200px minmax(0, 1fr);
      gap: 32px;
      margin-top: 24px;
    }
    nav {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .group {
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    .group-title {
      padding: 0 10px 4px;
      font-size: var(--fs-xs);
      color: var(--fg-3);
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }
    nav a {
      padding: 7px 10px;
      border-radius: var(--r-sm);
      text-decoration: none;
      color: var(--fg-2);
      transition:
        background var(--t-fast) var(--ease),
        color var(--t-fast) var(--ease);
    }
    nav a:hover {
      background: var(--hover);
      color: var(--fg);
    }
    nav a.active {
      background: var(--hover);
      color: var(--fg);
      font-weight: var(--fw-medium);
    }
    @media (max-width: 760px) {
      .layout {
        grid-template-columns: minmax(0, 1fr);
        gap: 16px;
      }
      nav {
        flex-direction: row;
        gap: 12px;
        overflow-x: auto;
      }
      .group {
        flex-direction: row;
        align-items: center;
        flex: none;
        padding-left: 12px;
        border-left: 1px solid var(--border);
      }
      .group:first-child {
        padding-left: 0;
        border-left: 0;
      }
      .group-title {
        display: none;
      }
    }
  `,
})
export class SettingsPage {
  /** The AI model tab exists when daph has an assistant service, also while AI mode is off: admins switch it on there. */
  protected readonly aiMode = inject(AssistService).configured;
  /** Shows the Sandbox link to operators (the status call answers 403 for other roles). */
  protected readonly sandbox = inject(SandboxService);
  private readonly me = inject(Me);
  private readonly words = inject(WORDS);
  private readonly config = inject(PORTAL_CONFIG, { optional: true });
  protected readonly groups = computed(() =>
    settingsGroups(
      {
        sandbox: this.sandbox.visible(),
        admin: this.me.isAdmin(),
        operator: this.me.canChangeWorkflows(),
        ai: this.aiMode,
        incidents: !!this.config?.incidentsUrl,
        ownHouses: !!this.config && ownHousesPortal(this.config),
        separateUsers: !!this.config?.separateUsers,
      },
      this.words,
    ),
  );
}
