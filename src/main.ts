// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { loadConfig } from './app/core/config';

loadConfig()
  .then((config) => bootstrapApplication(App, appConfig(config)))
  .catch((err) => {
    console.error(err);
    document.body.textContent = 'The portal could not start: ' + String(err);
  });
