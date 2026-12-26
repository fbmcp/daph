// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject } from '@angular/core';
import { CanActivateFn, CanMatchFn, Router, Routes } from '@angular/router';
import { AssistService } from './ai/assist';
import { adminOnly, signedIn } from './core/auth';
import { ownHousesPortal, PORTAL_CONFIG } from './core/config';
import { cap, WORDS, Words } from './core/words';
import { dataClockReady } from './core/data-clock';
import { licensed } from './license/license-guard';
import { sandboxLeaveGuard } from './sandbox/sandbox-service';

/** Settings > AI model exists when daph has an assistant service, also while AI mode is off. */
const assistant: CanActivateFn = () =>
  inject(AssistService).configured || inject(Router).createUrlTree(['/home']);

/** Settings > Incidents exists when daph has the monitoring incidents API configured (`incidentsUrl`). */
const incidentsConfigured: CanActivateFn = () =>
  inject(PORTAL_CONFIG).incidentsUrl !== '' || inject(Router).createUrlTree(['/home']);

/** The pages of the user's own houses exist only where daph has the houses API (`crudUrl`). */
const ownHouses: CanMatchFn = () => ownHousesPortal(inject(PORTAL_CONFIG));

/** A page's title in the platform's own words. */
const titled = (name: (w: Words) => string) => () => cap(name(inject(WORDS))) + ' · daph';

const dashboardPage = () => import('./dashboards/dashboard-page').then((m) => m.DashboardPage);
const workspaceShell = () => import('./workspaces/workspace-shell').then((m) => m.WorkspaceShell);

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'home' },
  {
    path: 'home',
    canMatch: [ownHouses],
    canActivate: [signedIn, licensed],
    title: 'Home · daph',
    loadComponent: () => import('./houses/houses-home').then((m) => m.HousesHome),
  },
  {
    path: 'houses',
    canMatch: [ownHouses],
    canActivate: [signedIn, licensed],
    title: 'Houses · daph',
    loadComponent: () => import('./houses/my-houses').then((m) => m.MyHouses),
  },
  {
    path: 'houses/:houseId',
    canMatch: [ownHouses],
    canActivate: [signedIn, licensed],
    title: 'House · daph',
    loadComponent: () => import('./houses/house-detail').then((m) => m.HouseDetail),
  },
  {
    path: 'calendar',
    canMatch: [ownHouses],
    canActivate: [signedIn, licensed],
    title: 'Calendar · daph',
    loadComponent: () => import('./houses/houses-calendar').then((m) => m.HousesCalendar),
  },
  {
    path: 'money',
    canMatch: [ownHouses],
    canActivate: [signedIn, licensed],
    title: 'Money · daph',
    loadComponent: () => import('./houses/houses-money').then((m) => m.HousesMoney),
  },
  {
    path: 'tasks',
    canMatch: [ownHouses],
    canActivate: [signedIn, licensed],
    title: 'Tasks · daph',
    loadComponent: () => import('./houses/houses-tasks').then((m) => m.HousesTasks),
  },
  {
    path: 'market',
    canMatch: [ownHouses],
    canActivate: [signedIn, licensed],
    title: 'Market · daph',
    loadComponent: () => import('./workspaces/market-page').then((m) => m.MarketPage),
  },
  {
    path: 'home',
    canActivate: [signedIn, licensed],
    resolve: { dataClock: dataClockReady },
    title: 'Home · daph',
    loadComponent: () => import('./workspaces/workspace-hub').then((m) => m.WorkspaceHub),
  },
  {
    path: 'w/:workspace',
    canActivate: [signedIn, licensed],
    resolve: { dataClock: dataClockReady },
    data: { mode: 'dashboard' },
    title: () => (ownHousesPortal(inject(PORTAL_CONFIG)) ? 'Market · daph' : 'Dashboard · daph'),
    loadComponent: workspaceShell,
  },
  {
    path: 'w/:workspace/homes',
    canActivate: [signedIn, licensed],
    resolve: { dataClock: dataClockReady },
    data: { mode: 'homes' },
    title: 'Asking prices · daph',
    loadComponent: workspaceShell,
  },
  {
    path: 'w/:workspace/map',
    canActivate: [signedIn, licensed],
    resolve: { dataClock: dataClockReady },
    data: { mode: 'map' },
    title: 'Map · daph',
    loadComponent: workspaceShell,
  },
  {
    path: 'w/:workspace/alerts',
    canActivate: [signedIn, licensed],
    resolve: { dataClock: dataClockReady },
    data: { mode: 'alerts' },
    title: 'Alerts · daph',
    loadComponent: workspaceShell,
  },
  {
    path: 'w/:workspace/alerts/:alertId',
    canActivate: [signedIn, licensed],
    resolve: { dataClock: dataClockReady },
    data: { mode: 'alert' },
    title: 'Alert · daph',
    loadComponent: workspaceShell,
  },
  {
    path: 'w/:workspace/traces',
    canActivate: [signedIn, licensed],
    resolve: { dataClock: dataClockReady },
    data: { mode: 'traces' },
    title: 'Traces · daph',
    loadComponent: workspaceShell,
  },
  {
    path: 'w/:workspace/traces/:traceId',
    canActivate: [signedIn, licensed],
    resolve: { dataClock: dataClockReady },
    data: { mode: 'trace' },
    title: 'Trace · daph',
    loadComponent: workspaceShell,
  },
  {
    path: 'w/:workspace/topology',
    canActivate: [signedIn, licensed],
    resolve: { dataClock: dataClockReady },
    data: { mode: 'topology' },
    title: 'Topology · daph',
    loadComponent: workspaceShell,
  },
  {
    path: 'w/:workspace/incidents',
    canActivate: [signedIn, licensed],
    resolve: { dataClock: dataClockReady },
    data: { mode: 'incidents' },
    title: 'Incidents · daph',
    loadComponent: workspaceShell,
  },
  {
    path: 'w/:workspace/incidents/:incidentId',
    canActivate: [signedIn, licensed],
    resolve: { dataClock: dataClockReady },
    data: { mode: 'incident' },
    title: 'Incident · daph',
    loadComponent: workspaceShell,
  },
  {
    path: 'dashboards',
    canActivate: [signedIn, licensed],
    resolve: { dataClock: dataClockReady },
    title: 'Custom Boards · daph',
    loadComponent: dashboardPage,
  },
  {
    path: 'dashboards/:dashboardId',
    canActivate: [signedIn, licensed],
    resolve: { dataClock: dataClockReady },
    title: 'Custom Boards · daph',
    loadComponent: dashboardPage,
  },
  {
    path: 'reports',
    canActivate: [signedIn, licensed],
    title: 'Reports · daph',
    loadComponent: () => import('./reports/reports-page').then((m) => m.ReportsPage),
  },
  {
    path: 'reports/:id',
    canActivate: [signedIn, licensed],
    resolve: { dataClock: dataClockReady },
    title: 'Report · daph',
    loadComponent: () => import('./reports/report-editor').then((m) => m.ReportEditor),
  },
  {
    path: 'settings',
    canActivate: [signedIn, licensed],
    loadComponent: () => import('./settings/settings-page').then((m) => m.SettingsPage),
    children: [
      {
        path: '',
        pathMatch: 'full',
        redirectTo: () => (ownHousesPortal(inject(PORTAL_CONFIG)) ? 'appearance' : 'workflows'),
      },
      {
        path: 'workflows',
        title: titled((w) => w.workflows),
        loadComponent: () => import('./settings/workflows').then((m) => m.WorkflowsSettings),
      },
      {
        path: 'workflows/new',
        title: titled((w) => w.addSource),
        loadComponent: () =>
          import('./workspaces/setup/ingestion-wizard').then((m) => m.IngestionWizard),
      },
      {
        path: 'workflows/:workflowId',
        title: titled((w) => w.workflow),
        loadComponent: () => import('./settings/workflow-editor').then((m) => m.WorkflowEditor),
      },
      {
        path: 'groups',
        title: 'Groups · daph',
        loadComponent: () => import('./settings/groups').then((m) => m.GroupsSettings),
      },
      {
        path: 'agents',
        title: titled((w) => w.agents),
        loadComponent: () => import('./settings/agents').then((m) => m.AgentsSettings),
      },
      {
        path: 'agents/:agentId',
        title: titled((w) => w.agent),
        loadComponent: () => import('./settings/agent-detail').then((m) => m.AgentDetail),
      },
      {
        path: 'detection',
        title: 'Detection · daph',
        loadComponent: () => import('./settings/detection').then((m) => m.DetectionSettingsPage),
      },
      {
        path: 'alerting',
        title: 'Alerting & notifications · daph',
        loadComponent: () =>
          import('./settings/alerting-settings').then((m) => m.AlertingSettings),
      },
      {
        path: 'hygiene',
        title: 'Data hygiene · daph',
        loadComponent: () => import('./settings/hygiene-settings').then((m) => m.HygieneSettings),
      },
      {
        path: 'incidents',
        canActivate: [incidentsConfigured, adminOnly],
        title: 'Incident management · daph',
        loadComponent: () =>
          import('./settings/incidents-settings').then((m) => m.IncidentsSettings),
      },
      {
        path: 'reports',
        title: 'Automatic reports · daph',
        loadComponent: () =>
          import('./settings/report-schedules').then((m) => m.ReportSchedulesSettings),
      },
      {
        path: 'activity',
        title: 'Activity · daph',
        loadComponent: () => import('./settings/activity').then((m) => m.ActivitySettings),
      },
      {
        path: 'audit',
        canActivate: [adminOnly],
        title: 'Audit trail · daph',
        loadComponent: () => import('./settings/audit').then((m) => m.AuditSettings),
      },
      {
        path: 'licenses',
        title: 'Licenses · daph',
        loadComponent: () => import('./settings/licenses').then((m) => m.LicensesSettings),
      },
      {
        path: 'headless',
        canActivate: [adminOnly],
        title: 'Headless access · daph',
        loadComponent: () =>
          import('./settings/headless-settings').then((m) => m.HeadlessSettings),
      },
      {
        path: 'ai-model',
        canActivate: [assistant],
        title: 'AI model · daph',
        loadComponent: () => import('./settings/ai-model').then((m) => m.AiModelSettings),
      },
      {
        path: 'ai-prompts',
        canActivate: [assistant],
        title: 'AI prompts · daph',
        loadComponent: () => import('./settings/ai-prompts').then((m) => m.AiPromptsSettings),
      },
      {
        path: 'runs',
        title: titled((w) => w.runs),
        loadComponent: () => import('./runs/runs-page').then((m) => m.RunsPage),
      },
      {
        path: 'runs/:workId',
        title: titled((w) => w.run),
        loadComponent: () => import('./runs/run-detail').then((m) => m.RunDetail),
      },
      {
        path: 'sandbox',
        canDeactivate: [sandboxLeaveGuard],
        title: titled((w) => w.sandbox),
        loadComponent: () => import('./sandbox/sandbox-page').then((m) => m.SandboxPage),
      },
      {
        path: 'usage',
        canActivate: [adminOnly],
        title: 'Usage · daph',
        loadComponent: () => import('./usage/usage-page').then((m) => m.UsagePage),
      },
      {
        path: 'appearance',
        title: 'Appearance · daph',
        loadComponent: () => import('./settings/appearance').then((m) => m.AppearanceSettings),
      },
    ],
  },
  {
    path: 'license',
    canActivate: [signedIn],
    title: 'License · daph',
    loadComponent: () => import('./license/license-page').then((m) => m.LicensePage),
  },
  { path: '**', redirectTo: 'home' },
];
