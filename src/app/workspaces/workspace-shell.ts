// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  OnChanges,
  viewChild,
} from '@angular/core';
import type { DashboardPreset } from '../core/dataset';
import { Kiosk } from '../core/kiosk';
import { UploadDialog } from '../upload/upload-dialog';
import { HotelsDashboard } from './hotels/hotels-dashboard';
import { FinancialDashboard } from './financial/financial-dashboard';
import { SchoolsDashboard } from './schools/schools-dashboard';
import { MonitoringDashboard } from './monitoring/monitoring-dashboard';
import { RealEstateDashboard } from './real-estate/real-estate-dashboard';
import { PRESET_META } from './shared/workspace-resolver';
import { WorkspaceShellBloc } from './workspace-shell.bloc';
import { RouterLink } from '@angular/router';
import { LookPanel } from '../look/look-panel';
import { RuleForm } from '../rules/rule-form';
import { AiChat } from '../ai/ai-chat';
import { HouseDetail } from '../houses/house-detail';
import { MyHouses } from '../houses/my-houses';

/**
 * Host page for `/w/:workspace`: the dashboard of the workspace's preset, with the Look closer panel over it, or its
 * houses.
 */
@Component({
  selector: 'app-workspace-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [WorkspaceShellBloc],
  imports: [
    RouterLink,
    UploadDialog,
    MonitoringDashboard,
    SchoolsDashboard,
    HotelsDashboard,
    FinancialDashboard,
    RealEstateDashboard,
    LookPanel,
    RuleForm,
    AiChat,
    MyHouses,
    HouseDetail,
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
            <span class="eyebrow preset">
              <span
                class="dot"
                [style.background]="'var(' + presetMeta(ws.preset).badgeToken + ')'"
              ></span>
              {{ presetMeta(ws.preset).label }}
              @if (ws.inferred) {
                ·
                <a
                  class="inferred-link"
                  [routerLink]="['/settings/workflows', ws.workflows[0]!.dto.id]"
                  title="Lock in a dashboard preset in workflow settings"
                >
                  inferred, configure
                </a>
              }
            </span>
            <h1>{{ ws.title }}</h1>
          </div>

          <div class="ws-actions">
            @if (hasHouses()) {
              <nav class="sub-nav sectors" aria-label="Workspace sectors">
                <a [routerLink]="['/w', ws.slug, 'houses']" [class.on]="inHouses()">My houses</a>
                <a [routerLink]="['/w', ws.slug]" [class.on]="!inHouses()">Analytics</a>
              </nav>
            }
            @if (!inHouses()) {
              <button type="button" class="btn" (click)="explore()">Explore data</button>
            }
            @if (latestReport(); as latest) {
              @if (!inHouses()) {
                <a class="btn ghost" [routerLink]="['/reports', latest.id]" [title]="latest.title"
                  >Latest report</a
                >
              }
            }
            @if (ws.preset === 'hotels' && !inHouses()) {
              <a class="btn ghost" routerLink="/reports">Reports</a>
            }
            @if (canUpload() && !inHouses() && ws.preset !== 'hotels') {
              <button type="button" class="btn" (click)="uploadDlg.open()">Upload data</button>
            }
            @if (ai()) {
              <button
                type="button"
                class="btn"
                [class.primary]="!chatOpen()"
                [attr.aria-pressed]="chatOpen()"
                (click)="toggleChat()"
              >
                ✦ Ask
              </button>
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

      <div class="ws-body" [class.with-chat]="chatOpen() && !kiosk.active()">
        <div class="ws-main">
          @if (inHouses() && !hasHouses()) {
            <section class="panel missing">
              <h2>My houses is not set up here</h2>
              <p class="muted">
                Only the real-estate workspace has it, and only when the portal knows the houses
                service (<span class="mono">crudUrl</span> in config.json).
              </p>
              <a class="btn primary small" [routerLink]="['/w', ws.slug]">Open the analytics</a>
            </section>
          } @else if (mode() === 'houses') {
            <app-my-houses [workspace]="ws" />
          } @else if (mode() === 'house') {
            <app-house-detail [workspace]="ws" [houseId]="houseId() ?? ''" [tab]="tab()" />
          } @else {
            <!-- Tracked by slug: another workspace gets a new dashboard, so its BLoC starts over. -->
            @for (current of [ws]; track current.slug) {
              @switch (ws.preset) {
                @case ('monitoring') {
                  <app-monitoring-dashboard [workspace]="ws" />
                }
                @case ('schools') {
                  <app-schools-dashboard [workspace]="ws" />
                }
                @case ('hotels') {
                  <app-hotels-dashboard
                    [workspace]="ws"
                    [canUpload]="canUpload()"
                    (uploadRequested)="openUpload()"
                  />
                }
                @case ('financial') {
                  <app-financial-dashboard [workspace]="ws" />
                }
                @case ('real-estate') {
                  <app-real-estate-dashboard [workspace]="ws" />
                }
              }
            }
          }
        </div>
        @if (chatOpen() && !kiosk.active()) {
          <app-ai-chat [scope]="scope()" [keepable]="false" (collapse)="toggleChat()" />
        }
      </div>
      @if (!inHouses()) {
        <app-look-panel [workspace]="ws" />
        @if (ruleTask(); as task) {
          <app-rule-form [workspace]="ws" [task]="task" />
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
    :host {
      display: block;
    }
    .ws-body.with-chat {
      display: grid;
      grid-template-columns: minmax(0, 1fr) minmax(320px, 400px);
      gap: var(--sp-5);
      align-items: start;
    }
    .ws-main {
      min-width: 0;
    }
    .ws-body app-ai-chat {
      position: sticky;
      top: calc(var(--topbar-h) + 16px);
      height: calc(100vh - var(--topbar-h) - 40px);
    }
    @media (max-width: 1100px) {
      .ws-body.with-chat {
        display: block;
      }
      .ws-body app-ai-chat {
        position: fixed;
        z-index: 60;
        top: auto;
        right: 12px;
        bottom: 12px;
        width: min(420px, calc(100vw - 24px));
        height: min(72vh, 680px);
      }
    }
    .ws-head {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: var(--sp-4);
      flex-wrap: wrap;
      margin-bottom: var(--sp-6);
    }
    .ws-title {
      display: flex;
      flex-direction: column;
      gap: var(--sp-2);
      min-width: 0;
    }
    .ws-title h1 {
      font-size: var(--fs-3xl);
    }
    .preset {
      display: inline-flex;
      align-items: center;
      gap: 6px;
    }
    .dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
    }
    .inferred-link {
      color: inherit;
    }
    .inferred-link:hover {
      color: var(--fg);
    }
    .ws-actions {
      display: flex;
      align-items: center;
      gap: var(--sp-2);
    }
    .sub-nav {
      display: inline-flex;
      padding: 3px;
      border: 1px solid var(--line);
      border-radius: var(--r-pill);
      background: var(--surface);
    }
    .sub-nav a {
      padding: 6px 16px;
      border-radius: var(--r-pill);
      text-decoration: none;
      font-weight: var(--fw-medium);
      color: var(--fg-2);
      transition:
        color var(--t-fast) var(--ease),
        background var(--t-fast) var(--ease);
    }
    .sub-nav a:hover {
      color: var(--fg);
    }
    .sub-nav a.on {
      background: var(--accent);
      color: var(--accent-fg);
    }
    /* The two sectors of the real-estate workspace come first, a step apart from the analytics' own views. */
    .sub-nav.sectors {
      margin-right: var(--sp-2);
    }
    .missing {
      padding: var(--sp-6);
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: var(--sp-3);
    }
    @media (max-width: 640px) {
      .ws-title h1 {
        font-size: var(--fs-2xl);
      }
    }
  `,
})
export class WorkspaceShell implements OnChanges {
  private readonly bloc = inject(WorkspaceShellBloc);
  private readonly uploadDlgRef = viewChild(UploadDialog);
  protected readonly kiosk = inject(Kiosk);

  /** Route param `:workspace` slug. */
  readonly workspace = input.required<string>();
  /** Route data `mode`: `'dashboard'` (default) or the houses sector (`'houses'`, `'house'`). */
  readonly mode = input<'dashboard' | 'houses' | 'house'>('dashboard');
  /** Route param `:houseId`, on a house's page. */
  readonly houseId = input<string | undefined>(undefined);
  /** Query param `tab`, on a house's page. */
  readonly tab = input<string | undefined>(undefined);

  protected readonly workflows = this.bloc.workflows;
  protected readonly uploadStatus = this.bloc.uploadStatus;
  protected readonly active = this.bloc.active;
  protected readonly wsDtos = this.bloc.wsDtos;
  protected readonly latestReport = this.bloc.latestReport;
  protected readonly canUpload = this.bloc.canUpload;
  protected readonly ai = this.bloc.ai;
  protected readonly chatOpen = this.bloc.chatOpen;
  protected readonly scope = this.bloc.scope;
  protected readonly hasHouses = this.bloc.hasHouses;
  protected readonly inHouses = computed(() => this.mode() === 'houses' || this.mode() === 'house');

  protected readonly ruleTask = this.bloc.ruleTask;

  protected explore(): void {
    this.bloc.add({ type: 'explorePressed' });
  }

  protected toggleChat(): void {
    this.bloc.add({ type: 'chatToggled', open: !this.chatOpen() });
  }

  ngOnChanges(): void {
    this.bloc.add({ type: 'opened', slug: this.workspace() });
  }

  protected presetMeta(preset: DashboardPreset) {
    return PRESET_META[preset];
  }

  protected openUpload(): void {
    this.uploadDlgRef()?.open();
  }

  protected refresh(): void {
    this.bloc.add({ type: 'refreshPressed' });
  }
}
