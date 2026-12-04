// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { applyBrand } from './app/core/brand';
import { loadConfig } from './app/core/config';

loadConfig()
  .then(async (config) => {
    // Branding is applied before the first render; a broken brand only logs, the portal still starts.
    await applyBrand(config.brand).catch((err) => console.warn('config.json brand:', err));
    return bootstrapApplication(App, appConfig(config));
  })
  .catch((err) => {
    console.error(err);
    document.body.textContent = 'The portal could not start: ' + String(err);
  });
