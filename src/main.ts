// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { bootstrapApplication } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { applyBrand } from './app/core/brand';
import { loadConfig } from './app/core/config';
import { verifyRuntimeIntegrity, verifyStartupIntegrity } from './app/core/integrity';
import { licensed } from './app/license/license-guard';

verifyStartupIntegrity()
  .then(async (integrity) => {
    if (!integrity.ok) {
      document.body.textContent = `The portal failed its integrity check (${integrity.code}).`;
      return;
    }
    const config = await loadConfig();
    // Branding is applied before the first render; a broken brand only logs, the portal still starts.
    await applyBrand(config.brand).catch((err) => console.warn('config.json brand:', err));
    const appRef = await bootstrapApplication(App, appConfig(config));
    const router = appRef.injector.get(Router);
    if (!verifyRuntimeIntegrity(router, licensed)) {
      appRef.destroy();
      document.body.textContent = 'The portal failed its integrity check (E_INT_05).';
    }
  })
  .catch((err) => {
    console.error(err);
    document.body.textContent = 'The portal could not start: ' + String(err);
  });
