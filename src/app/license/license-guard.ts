// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { verifyRuntimeIntegrity } from '../core/integrity';
import { LicenseService } from './license.service';

/** Pages that read data need a usable daph license; otherwise the license page says why. */
export const licensed: CanActivateFn = async () => {
  const router = inject(Router);
  if (!verifyRuntimeIntegrity(router, licensed)) {
    return false;
  }
  const l = await inject(LicenseService).ensureDaph();
  return l.check.usable ? true : router.createUrlTree(['/license']);
};

/**
 * fbmcp-c answers 402 when its own or daph's license is not usable. Every page shows the license page then,
 * instead of its own error. The error still reaches the caller.
 */
export const licenseInterceptor: HttpInterceptorFn = (req, next) => {
  const licenses = inject(LicenseService);
  const router = inject(Router);
  return next(req).pipe(
    catchError((e: unknown) => {
      if (e instanceof HttpErrorResponse && e.status === 402) {
        licenses.noteRefusal(e.error);
        if (!router.url.startsWith('/license')) {
          void router.navigateByUrl('/license');
        }
      }
      return throwError(() => e);
    }),
  );
};
