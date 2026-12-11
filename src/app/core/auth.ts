// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injector } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { OidcSecurityService } from 'angular-auth-oidc-client';
import { map } from 'rxjs';
import { SessionRepository } from '../data/session.repository';

/** Sends the user to Keycloak when not signed in. */
export const signedIn: CanActivateFn = () => {
  const oidc = inject(OidcSecurityService);
  return oidc.isAuthenticated$.pipe(
    map(({ isAuthenticated }) => {
      if (!isAuthenticated) {
        oidc.authorize();
      }
      return isAuthenticated;
    }),
  );
};

/** Only admins (Keycloak client role `admin`) open the page; everyone else goes to the workspaces. */
export const adminOnly: CanActivateFn = async () => {
  const session = inject(SessionRepository);
  const router = inject(Router);
  try {
    return (await session.roles()).includes('admin') || router.createUrlTree(['/workspaces']);
  } catch {
    return router.createUrlTree(['/workspaces']);
  }
};

export function signOut(injector: Injector): void {
  injector.get(OidcSecurityService).logoff().subscribe();
}
