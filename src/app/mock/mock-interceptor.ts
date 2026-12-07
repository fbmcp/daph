// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpInterceptorFn } from '@angular/common/http';
import { from, switchMap } from 'rxjs';

/**
 * Answers operator API calls in the browser with generated data (config.json `mock: true`).
 * The generator is loaded on first use, so it is not part of the main bundle.
 */
export const mockInterceptor: HttpInterceptorFn = (req, next) => {
  if (!DAPH_ALLOW_MOCK || !new URL(req.url, window.location.origin).pathname.startsWith('/api/v1/')) {
    return next(req);
  }
  return from(import('./mock-api')).pipe(switchMap((m) => m.handle(req)));
};
