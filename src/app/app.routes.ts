// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject } from '@angular/core';
import { CanActivateFn, RedirectFunction, Router, Routes } from '@angular/router';
import { AssistService } from './ai/assist';
import { adminOnly, signedIn } from './core/auth';
import { licensed } from './license/license-guard';
import { dataClockReady } from './core/data-clock';
import { sandboxLeaveGuard } from './sandbox/sandbox-service';

/** Settings > AI model exists when daph has an assistant service, also while AI mode is off. */
const assistant: CanActivateFn = () =>
  inject(AssistService).configured || inject(Router).createUrlTree(['/explore']);

/** Old links to /graphs keep working: same page, same query parameters. */
const toExplore: RedirectFunction = ({ queryParams }) =>
  inject(Router).createUrlTree(['/explore'], { queryParams });

/** An old top-level link (/runs, /runs/:id, /sandbox, /usage) opens the same page under Settings. */
const toSettings =
  (section: string): RedirectFunction =>
  ({ params, queryParams }) =>
    inject(Router).createUrlTree(
      ['/settings', section, ...(params['workId'] ? [params['workId']] : [])],
      { queryParams },
    );

const dashboardPage = () => import('./dashboards/dashboard-page').then((m) => m.DashboardPage);

/** Old /ai links open the same dashboard, with the chat open when AI mode is on. */
const fromAi: RedirectFunction = async ({ params, queryParams }) => {
  const router = inject(Router);
  const on = await inject(AssistService).check();
  return router.createUrlTree(
    params['dashboardId'] ? ['/dashboards', params['dashboardId']] : ['/dashboards'],
    { queryParams: { ...queryParams, ...(on ? { ask: 1 } : {}) } },
  );
};

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'overview' },
  {
    path: 'overview',
    canActivate: [signedIn, licensed],
    // Opens on the newest data's days (core/data-clock.ts).
    resolve: { dataClock: dataClockReady },
    title: 'Overview · daph',
    loadComponent: () => import('./overview/overview-page').then((m) => m.OverviewPage),
  },
  { path: 'graphs', redirectTo: toExplore },
  {
    path: 'explore',
    canActivate: [signedIn, licensed],
    // Opens on the newest data's days (core/data-clock.ts).
    resolve: { dataClock: dataClockReady },
    title: 'Explore · daph',
    loadComponent: () => import('./graphs/graphs-page').then((m) => m.GraphsPage),
  },
  {
    path: 'subject',
    canActivate: [signedIn, licensed],
    title: 'Subject · daph',
    loadComponent: () => import('./subjects/subject-page').then((m) => m.SubjectPage),
  },
  // Runs, Sandbox and Usage live under Settings; old links keep working.
  { path: 'runs', pathMatch: 'full', redirectTo: toSettings('runs') },
  { path: 'runs/:workId', pathMatch: 'full', redirectTo: toSettings('runs') },
  { path: 'sandbox', pathMatch: 'full', redirectTo: toSettings('sandbox') },
  { path: 'usage', pathMatch: 'full', redirectTo: toSettings('usage') },
  { path: 'ai', redirectTo: fromAi },
  { path: 'ai/:dashboardId', redirectTo: fromAi },
  {
    // Dashboards need no assistant: tiles can be added by hand or pinned from Explore.
    path: 'dashboards',
    canActivate: [signedIn, licensed],
    // Opens on the newest data's days (core/data-clock.ts).
    resolve: { dataClock: dataClockReady },
    title: 'Dashboards · daph',
    loadComponent: dashboardPage,
  },
  {
    path: 'dashboards/:dashboardId',
    canActivate: [signedIn, licensed],
    // Opens on the newest data's days (core/data-clock.ts).
    resolve: { dataClock: dataClockReady },
    title: 'Dashboards · daph',
    loadComponent: dashboardPage,
  },
  {
    path: 'fleet',
    canActivate: [signedIn, licensed],
    // Opens on the newest data's days (core/data-clock.ts).
    resolve: { dataClock: dataClockReady },
    title: 'Fleet · daph',
    loadComponent: () => import('./fleet/fleet-page').then((m) => m.FleetPage),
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
        path: 'workflows/:workflowId',
        title: 'Workflow · daph',
        loadComponent: () => import('./settings/workflow-editor').then((m) => m.WorkflowEditor),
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
        // Operators try a workflow config on a sample log; nothing is stored (docs/features/sandbox.md).
        path: 'sandbox',
        canDeactivate: [sandboxLeaveGuard],
        title: 'Sandbox · daph',
        loadComponent: () => import('./sandbox/sandbox-page').then((m) => m.SandboxPage),
      },
      {
        // Admins read how long users were active, where, and what they did (docs/features/usage.md).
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
    // Not behind `licensed`: it is where the portal says why a license is not usable.
    path: 'license',
    canActivate: [signedIn],
    title: 'License · daph',
    loadComponent: () => import('./license/license-page').then((m) => m.LicensePage),
  },
  { path: '**', redirectTo: 'overview' },
];
