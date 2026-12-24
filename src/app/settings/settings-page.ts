// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AssistService } from '../ai/assist';
import { PORTAL_CONFIG } from '../core/config';
import { Me } from '../core/me';
import { SandboxService } from '../sandbox/sandbox-service';

/** One link of the settings menu. */
export interface SettingsLink {
  path: string;
  label: string;
}

/** A titled group of links. */
export interface SettingsGroup {
  title: string;
  links: SettingsLink[];
}

/** What each role may see decides which links exist. */
export interface SettingsAccess {
  sandbox: boolean;
  admin: boolean;
  ai: boolean;
  incidents?: boolean;
}

/** The menu: related pages under one title. A group with no link left for this user is not listed. */
export function settingsGroups(a: SettingsAccess): SettingsGroup[] {
  const groups: SettingsGroup[] = [
    {
      title: 'Data',
      links: [
        { path: 'workflows', label: 'Workflows' },
        { path: 'groups', label: 'Groups' },
        { path: 'runs', label: 'Runs' },
        ...(a.sandbox ? [{ path: 'sandbox', label: 'Sandbox' }] : []),
      ],
    },
    {
      title: 'Detection',
      links: [
        { path: 'detection', label: 'Attention and limits' },
        ...(a.incidents && a.admin ? [{ path: 'incidents', label: 'Incident management' }] : []),
      ],
    },
    { title: 'Reports', links: [{ path: 'reports', label: 'Automatic reports' }] },
    {
      title: 'Fleet',
      links: [
        { path: 'agents', label: 'Agents' },
        { path: 'licenses', label: 'Licenses' },
      ],
    },
    {
      title: 'Assistant',
      links: a.ai
        ? [
            { path: 'ai-model', label: 'AI model' },
            { path: 'ai-prompts', label: 'AI prompts' },
          ]
        : [],
    },
    {
      title: 'Oversight',
      links: [
        { path: 'activity', label: 'Activity' },
        ...(a.admin
          ? [
              { path: 'audit', label: 'Audit trail' },
              { path: 'usage', label: 'Usage' },
            ]
          : []),
      ],
    },
    { title: 'Personal', links: [{ path: 'appearance', label: 'Appearance' }] },
  ];
  return groups.filter((g) => g.links.length > 0);
}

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
  /** The audit trail and Usage are for admins; the links show only for them. */
  protected readonly isAdmin = inject(Me).isAdmin;
  protected readonly incidentsConfigured =
    (inject(PORTAL_CONFIG, { optional: true })?.incidentsUrl ?? '') !== '';
  protected readonly groups = computed(() =>
    settingsGroups({
      sandbox: this.sandbox.visible(),
      admin: this.isAdmin(),
      ai: this.aiMode,
      incidents: this.incidentsConfigured,
    }),
  );
}
