// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject } from '@angular/core';
import { CanActivateFn, Router, Routes } from '@angular/router';
import { AssistService } from './ai/assist';
import { signedIn } from './core/auth';
import { licensed } from './license/license-guard';

/** AI mode exists only when an assistant is configured (or in mock mode, with the demo assistant). */
const assistant: CanActivateFn = () =>
  inject(AssistService).available || inject(Router).createUrlTree(['/graphs']);

const aiPage = () => import('./ai/ai-page').then((m) => m.AiPage);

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
    path: 'ai',
    canActivate: [signedIn, licensed, assistant],
    title: 'AI · daph',
    loadComponent: aiPage,
  },
  {
    path: 'ai/:dashboardId',
    canActivate: [signedIn, licensed, assistant],
    title: 'AI · daph',
    loadComponent: aiPage,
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
        path: 'ai-model',
        canActivate: [assistant],
        title: 'AI model · daph',
        loadComponent: () => import('./settings/ai-model').then((m) => m.AiModelSettings),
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
