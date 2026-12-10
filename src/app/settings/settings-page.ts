// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject, resource } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AssistService } from '../ai/assist';
import { Api } from '../api/generated/api';
import { AuthApi } from '../auth-api/auth-api';
import { getMe } from '../auth-api/generated/functions';
import { SandboxService } from '../sandbox/sandbox-service';

@Component({
  selector: 'app-settings-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <h1>Settings</h1>
    <div class="layout">
      <nav aria-label="Settings">
        <a routerLink="workflows" routerLinkActive="active">Workflows</a>
        <a routerLink="groups" routerLinkActive="active">Groups</a>
        <a routerLink="agents" routerLinkActive="active">Agents</a>
        <a routerLink="licenses" routerLinkActive="active">Licenses</a>
        <a routerLink="runs" routerLinkActive="active">Runs</a>
        @if (sandbox.visible()) {
          <a routerLink="sandbox" routerLinkActive="active">Sandbox</a>
        }
        <a routerLink="activity" routerLinkActive="active">Activity</a>
        @if (isAdmin()) {
          <a routerLink="audit" routerLinkActive="active">Audit trail</a>
          <a routerLink="usage" routerLinkActive="active">Usage</a>
        }
        @if (aiMode) {
          <a routerLink="ai-model" routerLinkActive="active">AI model</a>
        }
        <a routerLink="appearance" routerLinkActive="active">Appearance</a>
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
      gap: 2px;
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
      font-weight: 500;
    }
    @media (max-width: 760px) {
      .layout {
        grid-template-columns: minmax(0, 1fr);
        gap: 16px;
      }
      nav {
        flex-direction: row;
        overflow-x: auto;
      }
    }
  `,
})
export class SettingsPage {
  /** The AI model tab exists when daph has an assistant service, also while AI mode is off: admins switch it on there. */
  protected readonly aiMode = inject(AssistService).configured;
  private readonly api = inject(Api);
  private readonly auth = inject(AuthApi);
  private readonly me = resource({ loader: () => this.auth.invoke(getMe) });
  /** Shows the Sandbox link to operators (the status call answers 403 for other roles). */
  protected readonly sandbox = inject(SandboxService);
  /** The audit trail and Usage are for admins; the links show only for them. */
  protected readonly isAdmin = computed(
    () => this.me.hasValue() && this.me.value().roles.includes('admin'),
  );
}
