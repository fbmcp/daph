// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { Routes } from '@angular/router';
import { signedIn } from './core/auth';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'graphs' },
  {
    path: 'graphs',
    canActivate: [signedIn],
    title: 'Graphs · daph',
    loadComponent: () => import('./graphs/graphs-page').then((m) => m.GraphsPage),
  },
  {
    path: 'runs',
    canActivate: [signedIn],
    title: 'Runs · daph',
    loadComponent: () => import('./runs/runs-page').then((m) => m.RunsPage),
  },
  {
    path: 'runs/:workId',
    canActivate: [signedIn],
    title: 'Run · daph',
    loadComponent: () => import('./runs/run-detail').then((m) => m.RunDetail),
  },
  {
    path: 'settings',
    canActivate: [signedIn],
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
        path: 'appearance',
        title: 'Appearance · daph',
        loadComponent: () => import('./settings/appearance').then((m) => m.AppearanceSettings),
      },
    ],
  },
  { path: '**', redirectTo: 'graphs' },
];
