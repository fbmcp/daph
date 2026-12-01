// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injector } from '@angular/core';
import { CanActivateFn } from '@angular/router';
import { OidcSecurityService } from 'angular-auth-oidc-client';
import { map, of } from 'rxjs';
import { PORTAL_CONFIG } from './config';

/** Sends the user to Keycloak when not signed in. In mock mode nobody signs in. */
export const signedIn: CanActivateFn = () => {
  if (inject(PORTAL_CONFIG).mock) {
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

export function signOut(injector: Injector): void {
  if (injector.get(PORTAL_CONFIG).mock) {
    return;
  }
  injector.get(OidcSecurityService).logoff().subscribe();
}
