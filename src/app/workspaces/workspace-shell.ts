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
import { homesRegion, mapCity, marketLink, MarketTab } from './shared/market';
import { PRESET_META } from './shared/workspace-resolver';
import { WorkspaceShellBloc } from './workspace-shell.bloc';
import { RouterLink } from '@angular/router';
import { LookPanel } from '../look/look-panel';
import { RuleForm } from '../rules/rule-form';
import { AiChat } from '../ai/ai-chat';
import { AreaMap } from '../homes/area-map';
import { MarketHomes } from '../homes/market-homes';
import { AlertDetail } from '../alerts/alert-detail';
import { AlertsList } from '../alerts/alerts-list';
import { TopologyPage } from '../topology/topology-page';
import { TraceDetail } from '../traces/trace-detail';
import { TracesPage } from '../traces/traces-page';
import { IncidentCreateDialog } from '../incidents/incident-create-dialog';
import { IncidentDetail } from '../incidents/incident-detail';
import { IncidentsList } from '../incidents/incidents-list';

/**
 * Host page for `/w/:workspace`: the dashboard of the workspace's preset, with the Look closer panel over it, or
 * one of its other sectors (map, market homes, incidents).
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
    MarketHomes,
    AreaMap,
    AlertsList,
    AlertDetail,
    TracesPage,
    TraceDetail,
    TopologyPage,
    IncidentsList,
    IncidentDetail,
    IncidentCreateDialog,
  ],
  template: `
    @if (workflows.error()) {
      <div class="error-box">
        We could not load this.
        <button type="button" class="btn ghost small" (click)="refresh()">Try again</button>
      </div>
    } @else if (!workflows.hasValue()) {
      <div class="skeleton" style="height: 280px"></div>
    } @else if (active(); as ws) {
      @if (!kiosk.active()) {
        <header class="ws-head">
          <div class="ws-title">
            @if (ownHouses) {
              <span class="eyebrow">Market</span>
            } @else {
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
            }
            <h1>{{ ws.title }}</h1>
          </div>

          @if (ownHouses && markets().length > 1) {
            <nav class="sub-nav cities" aria-label="City">
              @for (m of markets(); track m.slug) {
                <a
                  [routerLink]="marketLink(m, tab())"
                  [class.on]="m.slug === ws.slug"
                  [attr.aria-current]="m.slug === ws.slug ? 'page' : null"
                  >{{ m.title }}</a
                >
              }
            </nav>
          }

          <div class="ws-actions" [class.own]="ownHouses">
            @if (tabs().length > 1) {
              <nav class="sub-nav sectors" aria-label="What to see">
                @for (t of tabs(); track t) {
                  <a [routerLink]="marketLink(ws, t)" [class.on]="tab() === t">{{ tabNames[t] }}</a>
                }
              </nav>
            }
            @if (hasAlerts() || hasIncidents()) {
              <nav class="sub-nav sectors" aria-label="Workspace sectors">
                <a
                  [routerLink]="['/w', ws.slug]"
                  [class.on]="!inAlerts() && !inTraces() && !inTopology() && !inIncidents()"
                  >Analytics</a
                >
                @if (hasAlerts()) {
                  <a [routerLink]="['/w', ws.slug, 'alerts']" [class.on]="inAlerts()">
                    Alerts
                    @if (firingAlertsCount() > 0) {
                      <span class="inc-badge">{{ firingAlertsCount() }}</span>
                    }
                  </a>
                  <a [routerLink]="['/w', ws.slug, 'traces']" [class.on]="inTraces()">Traces</a>
                  <a [routerLink]="['/w', ws.slug, 'topology']" [class.on]="inTopology()"
                    >Topology</a
                  >
                }
                @if (hasIncidents()) {
                  <a [routerLink]="['/w', ws.slug, 'incidents']" [class.on]="inIncidents()">
                    Incidents
                    @if (openIncidentsCount() > 0) {
                      <span class="inc-badge">{{ openIncidentsCount() }}</span>
                    }
                  </a>
                }
              </nav>
            }
            @if (ownHouses) {
              <a class="btn ghost" routerLink="/dashboards">Boards</a>
              <a class="btn ghost" routerLink="/reports">Reports</a>
            }
            @if (!inSecondarySector() && expert()) {
              <button type="button" class="btn" (click)="explore()">Explore data</button>
            }
            @if (latestReport(); as latest) {
              @if (!inSecondarySector()) {
                <a class="btn ghost" [routerLink]="['/reports', latest.id]" [title]="latest.title"
                  >Latest report</a
                >
              }
            }
            @if (ws.preset === 'hotels' && !inSecondarySector()) {
              <a class="btn ghost" routerLink="/reports">Reports</a>
            }
            @if (canUpload() && !inSecondarySector() && ws.preset !== 'hotels') {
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

        @if (broken(); as b) {
          @if (b.connections) {
            <p class="upkeep">
              <span class="warn-dot" aria-hidden="true"></span>
              New prices are not arriving: a connection is off.
              <a routerLink="/settings/agents">See connections</a>
            </p>
          } @else if (b.updates) {
            <p class="upkeep">
              <span class="warn-dot" aria-hidden="true"></span>
              Some prices could not be updated today.
              <a routerLink="/settings/runs">See updates</a>
            </p>
          }
        }

        <app-upload-dialog
          #uploadDlg
          [workflows]="wsDtos()"
          [status]="uploadStatus.value() ?? null"
          (completed)="refresh()"
        />
      }

      <div class="ws-body" [class.with-chat]="chatOpen() && !kiosk.active()">
        <div class="ws-main">
          @if (inHomes() && !tabs().includes('homes')) {
            <section class="panel missing">
              <h2>Asking prices are not available here</h2>
              <a class="btn primary small" [routerLink]="marketLink(ws)">Open {{ ws.title }}</a>
            </section>
          } @else if (inHomes()) {
            <app-market-homes [currency]="ws.currency ?? null" [region]="homesRegion(ws)" />
          } @else if (inMap() && !tabs().includes('map')) {
            <section class="panel missing">
              <h2>The map is not available here</h2>
              <a class="btn primary small" [routerLink]="marketLink(ws)">Open {{ ws.title }}</a>
            </section>
          } @else if (inMap()) {
            <app-area-map [place]="mapCity(ws)" />
          } @else if (mode() === 'alerts') {
            <app-alerts-list [workspace]="ws.slug" />
          } @else if (mode() === 'alert') {
            <app-alert-detail [workspace]="ws.slug" [alertId]="alertId() ?? ''" />
          } @else if (mode() === 'traces') {
            <app-traces-page [workspace]="ws.slug" />
          } @else if (mode() === 'trace') {
            <app-trace-detail [workspace]="ws.slug" [traceId]="traceId() ?? ''" />
          } @else if (mode() === 'topology') {
            <app-topology-page [workspace]="ws.slug" />
          } @else if (inIncidents() && !hasIncidents()) {
            <section class="panel missing">
              <h2>Incident management is not enabled here</h2>
              <p class="muted">
                Incident management is opt-in for Monitoring workspaces. An administrator can enable
                it in Settings › Incident management.
              </p>
              <a class="btn primary small" [routerLink]="['/w', ws.slug]">Open the analytics</a>
            </section>
          } @else if (mode() === 'incidents') {
            <app-incidents-list
              [workspace]="ws"
              [status]="status()"
              [severity]="severity()"
              [entity]="entity()"
              [q]="q()"
            />
          } @else if (mode() === 'incident') {
            <app-incident-detail [workspace]="ws" [incidentId]="incidentId() ?? ''" />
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
                  <app-real-estate-dashboard
                    [workspace]="ws"
                    [plain]="ownHouses"
                    [expert]="expert()"
                  />
                }
              }
            }
          }
        </div>
        @if (chatOpen() && !kiosk.active()) {
          <app-ai-chat [scope]="scope()" [keepable]="false" (collapse)="toggleChat()" />
        }
      </div>
      @if (!inSecondarySector()) {
        <app-look-panel [workspace]="ws" />
        @if (ruleTask(); as task) {
          <app-rule-form [workspace]="ws" [task]="task" />
        }
      }
      @if (incidentDraft(); as draft) {
        <app-incident-create-dialog [workspace]="ws" [draft]="draft" />
      }
    } @else {
      <section class="panel missing">
        @if (ownHouses) {
          <h2>There are no prices for this place</h2>
          <a class="btn primary small" routerLink="/market">Open the market</a>
        } @else {
          <h2>Workspace not found</h2>
          <p class="muted">
            No configured workspace matches <span class="mono">{{ workspace() }}</span>.
          </p>
          <a class="btn primary small" routerLink="/home">Back to Home</a>
        }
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
    /* A portal for own houses: the city beside its name, and what to see of it on a line of its own. */
    .ws-actions.own {
      flex: 1 0 100%;
      flex-wrap: wrap;
    }
    .ws-actions.own .sectors {
      margin-right: auto;
    }
    .cities,
    .sectors {
      max-width: 100%;
      overflow-x: auto;
      scrollbar-width: none;
    }
    .cities a,
    .sectors a {
      flex: none;
      white-space: nowrap;
    }
    .upkeep {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: var(--sp-2);
      margin: 0 0 var(--sp-5);
      font-size: var(--fs-sm);
    }
    .warn-dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: var(--warn);
    }
    /* The sectors of the real-estate workspace come first, a step apart from the analytics' own views. */
    .sub-nav.sectors {
      margin-right: var(--sp-2);
    }
    .inc-badge {
      display: inline-block;
      margin-left: 6px;
      padding: 0 6px;
      font-size: var(--fs-xs);
      border-radius: var(--r-pill);
      background: var(--warn, #d97706);
      color: #fff;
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
  /** Route data `mode`: `'dashboard'` (default), `'homes'`, `'map'`, alerts (`'alerts'`, `'alert'`), or incidents (`'incidents'`, `'incident'`). */
  readonly mode = input<
    | 'dashboard'
    | 'homes'
    | 'map'
    | 'alerts'
    | 'alert'
    | 'traces'
    | 'trace'
    | 'topology'
    | 'incidents'
    | 'incident'
  >('dashboard');
  /** Route param `:alertId`, on an alert's page. */
  readonly alertId = input<string | undefined>(undefined);
  /** Route param `:traceId`, on a trace's waterfall page. */
  readonly traceId = input<string | undefined>(undefined);
  /** Route param `:incidentId`, on an incident's page. */
  readonly incidentId = input<string | undefined>(undefined);
  /** Query params for the incidents list filter. */
  readonly status = input<string | undefined>(undefined);
  readonly severity = input<string | undefined>(undefined);
  readonly entity = input<string | undefined>(undefined);
  readonly q = input<string | undefined>(undefined);

  protected readonly workflows = this.bloc.workflows;
  protected readonly uploadStatus = this.bloc.uploadStatus;
  protected readonly active = this.bloc.active;
  protected readonly wsDtos = this.bloc.wsDtos;
  protected readonly latestReport = this.bloc.latestReport;
  protected readonly canUpload = this.bloc.canUpload;
  protected readonly ai = this.bloc.ai;
  protected readonly chatOpen = this.bloc.chatOpen;
  protected readonly scope = this.bloc.scope;
  protected readonly ownHouses = this.bloc.ownHouses;
  protected readonly markets = this.bloc.markets;
  protected readonly expert = this.bloc.expert;
  protected readonly broken = this.bloc.broken;
  protected readonly tabs = this.bloc.tabs;
  protected readonly tabNames: Record<MarketTab, string> = {
    homes: 'Asking prices',
    dashboard: 'Sold prices',
    map: 'Map',
  };
  protected readonly marketLink = marketLink;
  protected readonly homesRegion = homesRegion;
  protected readonly mapCity = mapCity;
  /** The tab that shows. The plain address of a city with adverts alone shows them: it has no sold homes. */
  protected readonly tab = computed<MarketTab>(() => {
    const mode = this.mode();
    if (mode === 'homes' || mode === 'map') return mode;
    const tabs = this.tabs();
    return mode === 'dashboard' && tabs.length && !tabs.includes('dashboard')
      ? tabs[0]!
      : 'dashboard';
  });
  protected readonly inHomes = computed(() => this.tab() === 'homes');
  protected readonly inMap = computed(() => this.tab() === 'map');
  protected readonly hasAlerts = this.bloc.hasAlerts;
  protected readonly firingAlertsCount = this.bloc.firingAlertsCount;
  protected readonly inAlerts = computed(
    () => this.mode() === 'alerts' || this.mode() === 'alert',
  );
  protected readonly inTraces = computed(
    () => this.mode() === 'traces' || this.mode() === 'trace',
  );
  protected readonly inTopology = computed(() => this.mode() === 'topology');
  protected readonly hasIncidents = this.bloc.hasIncidents;
  protected readonly openIncidentsCount = this.bloc.openIncidentsCount;
  protected readonly inIncidents = computed(
    () => this.mode() === 'incidents' || this.mode() === 'incident',
  );
  protected readonly inSecondarySector = computed(
    () =>
      this.inHomes() ||
      this.inMap() ||
      this.inAlerts() ||
      this.inTraces() ||
      this.inTopology() ||
      this.inIncidents(),
  );

  protected readonly ruleTask = this.bloc.ruleTask;
  protected readonly incidentDraft = this.bloc.incidentDraft;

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
