// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  resource,
} from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { DataService } from '../core/data';
import type { DashboardPreset } from '../core/dataset';
import { Kiosk } from '../core/kiosk';
import { Me } from '../core/me';
import { UploadDialog } from '../ui/upload-dialog';
import { HotelsDashboard } from './hotels/hotels-dashboard';
import { FinancialDashboard } from './financial/financial-dashboard';
import { SchoolsDashboard } from './schools/schools-dashboard';
import { MonitoringDashboard } from './monitoring/monitoring-dashboard';
import { RealEstateDashboard } from './real-estate/real-estate-dashboard';
import { PRESET_META, resolveWorkspaces } from './shared/workspace-resolver';
import { WorkspaceWorkbench } from './workspace-workbench';

/**
 * Host page for `/w/:workspace` and `/w/:workspace/workbench`.
 * Resolves the workspace's preset and renders its dedicated domain dashboard or scoped workbench.
 */
@Component({
  selector: 'app-workspace-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    RouterLink,
    RouterLinkActive,
    UploadDialog,
    MonitoringDashboard,
    SchoolsDashboard,
    HotelsDashboard,
    FinancialDashboard,
    RealEstateDashboard,
    WorkspaceWorkbench,
  ],
  template: `
    @if (workflows.error()) {
      <div class="error-box">Could not load workspace configuration from fbmcp-c.</div>
    } @else if (!workflows.hasValue()) {
      <div class="skeleton" style="height: 280px"></div>
    } @else if (active(); as ws) {
      @if (!kiosk.active()) {
        <header class="ws-head">
          <div class="ws-title">
            <span class="preset-pill">
              <span
                class="dot"
                [style.background]="'var(' + presetMeta(ws.preset).badgeToken + ')'"
              ></span>
              {{ presetMeta(ws.preset).label }}
            </span>
            <h1>{{ ws.title }}</h1>
            @if (ws.inferred) {
              <a
                class="inferred-link faint"
                [routerLink]="['/settings/workflows', ws.workflows[0]!.dto.id]"
                title="Lock in a dashboard preset in workflow settings"
              >
                Preset inferred · configure ›
              </a>
            }
          </div>

          <div class="ws-actions">
            <nav class="sub-nav" aria-label="Workspace views">
              <a
                [routerLink]="['/w', ws.slug]"
                routerLinkActive="on"
                [routerLinkActiveOptions]="{ exact: true }"
              >
                Dashboard
              </a>
              <a [routerLink]="['/w', ws.slug, 'workbench']" routerLinkActive="on">Workbench</a>
            </nav>
            @if (canUpload()) {
              <button type="button" class="btn small" (click)="uploadDlg.open()">Upload data</button>
            }
          </div>
        </header>

        <app-upload-dialog
          #uploadDlg
          [workflows]="wsDtos()"
          [status]="uploadStatus.value() ?? null"
          (completed)="refresh()"
        />
      }

      @if (mode() === 'workbench') {
        <app-workspace-workbench [workspace]="ws" />
      } @else {
        @switch (ws.preset) {
          @case ('monitoring') {
            <app-monitoring-dashboard [workspace]="ws" />
          }
          @case ('schools') {
            <app-schools-dashboard [workspace]="ws" />
          }
          @case ('hotels') {
            <app-hotels-dashboard [workspace]="ws" />
          }
          @case ('financial') {
            <app-financial-dashboard [workspace]="ws" />
          }
          @case ('real-estate') {
            <app-real-estate-dashboard [workspace]="ws" />
          }
        }
      }
    } @else {
      <section class="panel missing">
        <h2>Workspace not found</h2>
        <p class="muted">
          No configured workspace matches <span class="mono">{{ workspace() }}</span>.
        </p>
        <a class="btn primary small" routerLink="/workspaces">Back to Workspaces</a>
      </section>
    }
  `,
  styles: `
    .ws-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
      margin-bottom: 14px;
    }
    .ws-title {
      display: flex;
      align-items: center;
      gap: 10px;
      flex-wrap: wrap;
    }
    .preset-pill {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 2px 9px;
      border-radius: 999px;
      border: 1px solid var(--line-strong);
      background: var(--surface);
      font-size: 11.5px;
      font-weight: 500;
    }
    .dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
    }
    .inferred-link {
      font-size: 12px;
      text-decoration: none;
    }
    .inferred-link:hover {
      color: var(--fg);
      text-decoration: underline;
    }
    .ws-actions {
      display: flex;
      align-items: center;
      gap: 10px;
    }
    .sub-nav {
      display: inline-flex;
      border: 1px solid var(--line);
      border-radius: var(--r-sm);
      overflow: hidden;
      background: var(--surface);
    }
    .sub-nav a {
      padding: 5px 12px;
      text-decoration: none;
      font-size: 12.5px;
      color: var(--fg-2);
    }
    .sub-nav a:hover {
      color: var(--fg);
      background: var(--hover);
    }
    .sub-nav a.on {
      background: var(--accent);
      color: var(--accent-fg);
      font-weight: 500;
    }
    .missing {
      padding: 24px;
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 10px;
    }
  `,
})
export class WorkspaceShell {
  private readonly data = inject(DataService);
  private readonly me = inject(Me);
  protected readonly kiosk = inject(Kiosk);

  /** Route param `:workspace` slug. */
  readonly workspace = input.required<string>();
  /** Route data `mode`: `'dashboard'` (default) or `'workbench'`. */
  readonly mode = input<'dashboard' | 'workbench'>('dashboard');

  protected readonly uploadStatus = resource({ loader: () => this.data.portalUploadStatus() });
  protected readonly workflows = resource({
    params: () => ({ v: this.data.version() }),
    loader: () => this.data.workflows(),
  });

  protected readonly allWorkspaces = computed(() =>
    this.workflows.hasValue() ? resolveWorkspaces(this.workflows.value()) : [],
  );

  protected readonly active = computed(
    () => this.allWorkspaces().find((w) => w.slug === this.workspace()) ?? null,
  );

  protected readonly wsDtos = computed(() => this.active()?.workflows.map((w) => w.dto) ?? []);

  protected readonly canUpload = computed(
    () =>
      this.me.canChangeWorkflows() &&
      !!this.uploadStatus.value()?.available &&
      this.wsDtos().length > 0,
  );

  protected presetMeta(preset: DashboardPreset) {
    return PRESET_META[preset];
  }

  protected refresh(): void {
    this.data.invalidate();
  }
}
