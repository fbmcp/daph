// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { AssistService } from './ai/assist';
import { adminOnly, signedIn } from './core/auth';
import { PORTAL_CONFIG } from './core/config';
import { dataClockReady } from './core/data-clock';
import { licensed } from './license/license-guard';
import { sandboxLeaveGuard } from './sandbox/sandbox-service';

/** Settings > AI model exists when daph has an assistant service, also while AI mode is off. */
const assistant: CanActivateFn = () =>
  inject(AssistService).configured || inject(Router).createUrlTree(['/workspaces']);

/** Settings > Incidents exists when daph has the monitoring incidents API configured (`incidentsUrl`). */
const incidentsConfigured: CanActivateFn = () =>
  inject(PORTAL_CONFIG).incidentsUrl !== '' || inject(Router).createUrlTree(['/workspaces']);

const dashboardPage = () => import('./dashboards/dashboard-page').then((m) => m.DashboardPage);
const workspaceShell = () => import('./workspaces/workspace-shell').then((m) => m.WorkspaceShell);

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'workspaces' },
  {
    path: 'workspaces',
    canActivate: [signedIn, licensed],
    resolve: { dataClock: dataClockReady },
    title: 'Workspaces · daph',
    loadComponent: () => import('./workspaces/workspace-hub').then((m) => m.WorkspaceHub),
  },
  {
    path: 'w/:workspace',
    canActivate: [signedIn, licensed],
    resolve: { dataClock: dataClockReady },
    data: { mode: 'dashboard' },
    title: 'Dashboard · daph',
    loadComponent: workspaceShell,
  },
  {
    path: 'w/:workspace/houses',
    canActivate: [signedIn, licensed],
    resolve: { dataClock: dataClockReady },
    data: { mode: 'houses' },
    title: 'My houses · daph',
    loadComponent: workspaceShell,
  },
  {
    path: 'w/:workspace/houses/:houseId',
    canActivate: [signedIn, licensed],
    resolve: { dataClock: dataClockReady },
    data: { mode: 'house' },
    title: 'House · daph',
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
      { path: '', pathMatch: 'full', redirectTo: 'workflows' },
      {
        path: 'workflows',
        title: 'Workflows · daph',
        loadComponent: () => import('./settings/workflows').then((m) => m.WorkflowsSettings),
      },
      {
        path: 'workflows/new',
        title: 'Set up data ingestion · daph',
        loadComponent: () =>
          import('./workspaces/setup/ingestion-wizard').then((m) => m.IngestionWizard),
      },
      {
        path: 'workflows/:workflowId',
        title: 'Workflow · daph',
        loadComponent: () => import('./settings/workflow-editor').then((m) => m.WorkflowEditor),
      },
      {
        path: 'groups',
        title: 'Groups · daph',
        loadComponent: () => import('./settings/groups').then((m) => m.GroupsSettings),
      },
      {
        path: 'agents',
        title: 'Agents · daph',
        loadComponent: () => import('./settings/agents').then((m) => m.AgentsSettings),
      },
      {
        path: 'agents/:agentId',
        title: 'Agent · daph',
        loadComponent: () => import('./settings/agent-detail').then((m) => m.AgentDetail),
      },
      {
        path: 'detection',
        title: 'Detection · daph',
        loadComponent: () => import('./settings/detection').then((m) => m.DetectionSettingsPage),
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
        title: 'Runs · daph',
        loadComponent: () => import('./runs/runs-page').then((m) => m.RunsPage),
      },
      {
        path: 'runs/:workId',
        title: 'Run · daph',
        loadComponent: () => import('./runs/run-detail').then((m) => m.RunDetail),
      },
      {
        path: 'sandbox',
        canDeactivate: [sandboxLeaveGuard],
        title: 'Sandbox · daph',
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
  { path: '**', redirectTo: 'workspaces' },
];
