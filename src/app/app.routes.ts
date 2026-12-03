// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { Routes } from '@angular/router';
import { signedIn } from './core/auth';
import { licensed } from './license/license-guard';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'graphs' },
  {
    path: 'graphs',
    canActivate: [signedIn, licensed],
    title: 'Graphs · daph',
    loadComponent: () => import('./graphs/graphs-page').then((m) => m.GraphsPage),
  },
  {
    path: 'runs',
    canActivate: [signedIn, licensed],
    title: 'Runs · daph',
    loadComponent: () => import('./runs/runs-page').then((m) => m.RunsPage),
  },
  {
    path: 'runs/:workId',
    canActivate: [signedIn, licensed],
    title: 'Run · daph',
    loadComponent: () => import('./runs/run-detail').then((m) => m.RunDetail),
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
        path: 'licenses',
        title: 'Licenses · daph',
        loadComponent: () => import('./settings/licenses').then((m) => m.LicensesSettings),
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
  { path: '**', redirectTo: 'graphs' },
];
