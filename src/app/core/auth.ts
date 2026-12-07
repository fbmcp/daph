// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injector } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { OidcSecurityService } from 'angular-auth-oidc-client';
import { map, of } from 'rxjs';
import { Api } from '../api/generated/api';
import { getMe } from '../api/generated/functions';
import { PORTAL_CONFIG } from './config';

/** Sends the user to Keycloak when not signed in. In mock mode nobody signs in. */
export const signedIn: CanActivateFn = () => {
  if (DAPH_ALLOW_MOCK && inject(PORTAL_CONFIG).mock) {
    return of(true);
  }
  // Only resolved when auth is configured: the service is not provided in mock mode.
  const oidc = inject(Injector).get(OidcSecurityService);
  return oidc.isAuthenticated$.pipe(
    map(({ isAuthenticated }) => {
      if (!isAuthenticated) {
        oidc.authorize();
      }
      return isAuthenticated;
    }),
  );
};

/** Only admins (Keycloak client role `admin`) open the page; everyone else goes to the Overview. */
export const adminOnly: CanActivateFn = async () => {
  const api = inject(Api);
  const router = inject(Router);
  try {
    return (await api.invoke(getMe)).roles.includes('admin') || router.createUrlTree(['/overview']);
  } catch {
    return router.createUrlTree(['/overview']);
  }
};

export function signOut(injector: Injector): void {
  if (DAPH_ALLOW_MOCK && injector.get(PORTAL_CONFIG).mock) {
    return;
  }
  injector.get(OidcSecurityService).logoff().subscribe();
}
