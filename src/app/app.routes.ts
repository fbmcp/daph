// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject } from '@angular/core';
import { CanActivateFn, CanMatchFn, Router, Routes } from '@angular/router';
import { AssistService } from './ai/assist';
import { administrationPage, needs, ownHome } from './core/access';
import { signedIn } from './core/auth';
import { guestMessages, ownHousesPortal, PORTAL_CONFIG, sharedHouses } from './core/config';
import { cap, WORDS, Words } from './core/words';
import { dataClockReady } from './core/data-clock';
import { licensed } from './license/license-guard';
import { sandboxLeaveGuard } from './sandbox/sandbox-service';

/** Administration > AI prompts exists when daph has an assistant service, also while AI mode is off. */
const assistant: CanActivateFn = () =>
  inject(AssistService).configured || inject(Router).createUrlTree(['/home']);

/** Administration > AI models exists when daph has an assistant service, or guests' reviews and messages. */
const anyAi: CanMatchFn = () =>
  inject(AssistService).configured || ownHousesPortal(inject(PORTAL_CONFIG));

/** Administration > Incidents exists when daph has the monitoring incidents API configured (`incidentsUrl`). */
const incidentsConfigured: CanActivateFn = () =>
  inject(PORTAL_CONFIG).incidentsUrl !== '' || inject(Router).createUrlTree(['/home']);

/** The pages of the user's own houses exist only where daph has the houses API (`crudUrl`). */
const ownHouses: CanMatchFn = () => ownHousesPortal(inject(PORTAL_CONFIG));

/** Guests' messages exist only where daph has fbmcp-messages too (`messagesUrl`). */
const messages: CanMatchFn = () => guestMessages(inject(PORTAL_CONFIG));

/** Helping with somebody's houses exists only where owners can invite people (`crudUrl` and `accountsUrl`). */
const shared: CanMatchFn = () => sharedHouses(inject(PORTAL_CONFIG));

/** Accounts that users make themselves exist only where daph has fbmcp-accounts (`accountsUrl`). */
const accounts: CanMatchFn = () => inject(PORTAL_CONFIG).accountsUrl !== '';

/** A page's title in the platform's own words. */
const titled = (name: (w: Words) => string) => () => cap(name(inject(WORDS))) + ' · daph';

const dashboardPage = () => import('./dashboards/dashboard-page').then((m) => m.DashboardPage);
const workspaceShell = () => import('./workspaces/workspace-shell').then((m) => m.WorkspaceShell);

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'home' },
  {
    path: 'home',
    canMatch: [ownHouses],
    canActivate: [signedIn, licensed, ownHome],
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
    canActivate: [signedIn, licensed, needs('data.read')],
    title: 'Calendar · daph',
    loadComponent: () => import('./houses/houses-calendar').then((m) => m.HousesCalendar),
  },
  {
    path: 'financials',
    canMatch: [ownHouses],
    canActivate: [signedIn, licensed, needs('data.read')],
    title: 'Financials · daph',
    loadComponent: () => import('./houses/houses-money').then((m) => m.HousesMoney),
  },
  {
    path: 'tasks',
    canMatch: [ownHouses],
    canActivate: [signedIn, licensed, needs('data.read')],
    title: 'Tasks · daph',
    loadComponent: () => import('./houses/houses-tasks').then((m) => m.HousesTasks),
  },
  {
    path: 'reviews',
    canMatch: [ownHouses],
    canActivate: [signedIn, licensed, needs('data.read')],
    title: 'Reviews · daph',
    loadComponent: () => import('./houses/houses-reviews').then((m) => m.HousesReviews),
  },
  {
    path: 'messages',
    canMatch: [messages],
    canActivate: [signedIn, licensed, needs('data.read')],
    title: 'Messages · daph',
    loadComponent: () => import('./houses/messages').then((m) => m.Messages),
  },
  {
    path: 'assigned',
    canMatch: [shared],
    canActivate: [signedIn, licensed],
    title: 'My work · daph',
    loadComponent: () => import('./assigned/assigned-page').then((m) => m.AssignedPage),
  },
  {
    path: 'market',
    canMatch: [ownHouses],
    canActivate: [signedIn, licensed, needs('data.read')],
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
    canActivate: [signedIn, licensed, needs('data.read')],
    resolve: { dataClock: dataClockReady },
    data: { mode: 'dashboard' },
    title: () => (ownHousesPortal(inject(PORTAL_CONFIG)) ? 'Market · daph' : 'Dashboard · daph'),
    loadComponent: workspaceShell,
  },
  {
    path: 'w/:workspace/homes',
    canActivate: [signedIn, licensed, needs('data.read')],
    resolve: { dataClock: dataClockReady },
    data: { mode: 'homes' },
    title: 'Asking prices · daph',
    loadComponent: workspaceShell,
  },
  {
    path: 'w/:workspace/map',
    canActivate: [signedIn, licensed, needs('data.read')],
    resolve: { dataClock: dataClockReady },
    data: { mode: 'map' },
    title: 'Map · daph',
    loadComponent: workspaceShell,
  },
  {
    path: 'w/:workspace/alerts',
    canActivate: [signedIn, licensed, needs('operations.read')],
    resolve: { dataClock: dataClockReady },
    data: { mode: 'alerts' },
    title: 'Alerts · daph',
    loadComponent: workspaceShell,
  },
  {
    path: 'w/:workspace/alerts/:alertId',
    canActivate: [signedIn, licensed, needs('operations.read')],
    resolve: { dataClock: dataClockReady },
    data: { mode: 'alert' },
    title: 'Alert · daph',
    loadComponent: workspaceShell,
  },
  {
    path: 'w/:workspace/incidents',
    canActivate: [signedIn, licensed, needs('operations.read')],
    resolve: { dataClock: dataClockReady },
    data: { mode: 'incidents' },
    title: 'Incidents · daph',
    loadComponent: workspaceShell,
  },
  {
    path: 'w/:workspace/incidents/:incidentId',
    canActivate: [signedIn, licensed, needs('operations.read')],
    resolve: { dataClock: dataClockReady },
    data: { mode: 'incident' },
    title: 'Incident · daph',
    loadComponent: workspaceShell,
  },
  {
    path: 'dashboards',
    canActivate: [signedIn, licensed, needs('data.read')],
    resolve: { dataClock: dataClockReady },
    title: 'Custom Boards · daph',
    loadComponent: dashboardPage,
  },
  {
    path: 'dashboards/:dashboardId',
    canActivate: [signedIn, licensed, needs('data.read')],
    resolve: { dataClock: dataClockReady },
    title: 'Custom Boards · daph',
    loadComponent: dashboardPage,
  },
  {
    path: 'reports',
    canActivate: [signedIn, licensed, needs('data.read')],
    title: 'Reports · daph',
    loadComponent: () => import('./reports/reports-page').then((m) => m.ReportsPage),
  },
  {
    path: 'reports/:id',
    canActivate: [signedIn, licensed, needs('data.read')],
    resolve: { dataClock: dataClockReady },
    title: 'Report · daph',
    loadComponent: () => import('./reports/report-editor').then((m) => m.ReportEditor),
  },
  {
    path: 'runs',
    canActivate: [signedIn, licensed, needs('operations.read')],
    title: titled((w) => w.runs),
    loadComponent: () => import('./runs/runs-page').then((m) => m.RunsPage),
  },
  {
    path: 'runs/:workId',
    canActivate: [signedIn, licensed, needs('operations.read')],
    title: titled((w) => w.run),
    loadComponent: () => import('./runs/run-detail').then((m) => m.RunDetail),
  },
  {
    path: 'settings',
    canActivate: [signedIn, licensed],
    data: { area: 'settings' },
    loadComponent: () => import('./settings/settings-page').then((m) => m.SettingsPage),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'account' },
      {
        path: 'account',
        title: 'Profile and security · daph',
        loadComponent: () => import('./settings/account').then((m) => m.AccountSettings),
      },
      {
        path: 'people',
        canMatch: [shared],
        canActivate: [needs('records.share')],
        title: 'People and access · daph',
        loadComponent: () => import('./team/people-page').then((m) => m.PeoplePage),
      },
      {
        path: 'support',
        canMatch: [shared],
        canActivate: [needs('records.share')],
        title: 'Help from support · daph',
        loadComponent: () => import('./support/support-page').then((m) => m.SupportPage),
      },
      {
        path: 'support-desk',
        canMatch: [shared],
        canActivate: [needs('support.use')],
        title: 'Support desk · daph',
        loadComponent: () => import('./support/support-desk').then((m) => m.SupportDesk),
      },
      {
        path: 'privacy',
        title: 'Privacy and data · daph',
        loadComponent: () => import('./privacy/privacy-page').then((m) => m.PrivacyPage),
      },
      {
        path: 'appearance',
        title: 'Appearance · daph',
        loadComponent: () => import('./settings/appearance').then((m) => m.AppearanceSettings),
      },
    ],
  },
  {
    path: 'administration',
    canActivate: [signedIn, licensed, needs('administration.use')],
    canActivateChild: [administrationPage],
    data: { area: 'administration' },
    loadComponent: () => import('./settings/settings-page').then((m) => m.SettingsPage),
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'workflows' },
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
        loadComponent: () => import('./settings/alerting-settings').then((m) => m.AlertingSettings),
      },
      {
        path: 'hygiene',
        title: 'Data retention · daph',
        loadComponent: () => import('./settings/hygiene-settings').then((m) => m.HygieneSettings),
      },
      {
        path: 'incidents',
        canActivate: [incidentsConfigured],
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
        title: 'Headless access · daph',
        loadComponent: () => import('./settings/headless-settings').then((m) => m.HeadlessSettings),
      },
      {
        path: 'recoveries',
        canMatch: [accounts],
        title: 'Lost second steps · daph',
        loadComponent: () => import('./settings/recoveries').then((m) => m.RecoveriesSettings),
      },
      {
        path: 'departures',
        canMatch: [accounts],
        title: 'Deleted accounts · daph',
        loadComponent: () => import('./settings/departures').then((m) => m.DeparturesSettings),
      },
      {
        path: 'ai-model',
        canMatch: [anyAi],
        title: 'AI models · daph',
        loadComponent: () => import('./settings/ai-models').then((m) => m.AiModelsSettings),
      },
      {
        path: 'ai-prompts',
        canActivate: [assistant],
        title: 'AI prompts · daph',
        loadComponent: () => import('./settings/ai-prompts').then((m) => m.AiPromptsSettings),
      },
      {
        path: 'sandbox',
        canDeactivate: [sandboxLeaveGuard],
        title: titled((w) => w.sandbox),
        loadComponent: () => import('./sandbox/sandbox-page').then((m) => m.SandboxPage),
      },
      {
        path: 'usage',
        title: 'Usage · daph',
        loadComponent: () => import('./usage/usage-page').then((m) => m.UsagePage),
      },
    ],
  },
  {
    path: 'license',
    canActivate: [signedIn],
    title: 'License · daph',
    loadComponent: () => import('./license/license-page').then((m) => m.LicensePage),
  },
  {
    path: 'signed-out',
    title: 'Signed out · daph',
    loadComponent: () => import('./core/signed-out-page').then((m) => m.SignedOutPage),
  },
  {
    path: 'confirmed',
    title: 'Signed in again · daph',
    loadComponent: () => import('./core/confirmed-page').then((m) => m.ConfirmedPage),
  },
  {
    path: 'sign-up',
    canMatch: [accounts],
    title: 'Create an account · daph',
    loadComponent: () => import('./sign-up/sign-up-page').then((m) => m.SignUpPage),
  },
  {
    path: 'invitation',
    canMatch: [shared],
    title: 'Invitation · daph',
    loadComponent: () => import('./team/invitation-page').then((m) => m.InvitationPage),
  },
  {
    path: 'stop-recovery',
    canMatch: [accounts],
    title: 'Keep your sign-in · daph',
    loadComponent: () => import('./sign-up/stop-recovery-page').then((m) => m.StopRecoveryPage),
  },
  {
    path: 'stop-deletion',
    canMatch: [accounts],
    title: 'Keep your account · daph',
    loadComponent: () => import('./privacy/keep-account-page').then((m) => m.KeepAccountPage),
  },
  {
    path: 'my-data',
    canMatch: [accounts],
    canActivate: [signedIn],
    title: 'Your data · daph',
    loadComponent: () => import('./privacy/my-data-page').then((m) => m.MyDataPage),
  },
  {
    path: 'cookies',
    title: 'Cookies · daph',
    loadComponent: () => import('./privacy/cookies-page').then((m) => m.CookiesPage),
  },
  { path: '**', redirectTo: 'home' },
];
