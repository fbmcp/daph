// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable, Injector } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { CanActivateFn, Router } from '@angular/router';
import { autoLoginPartialRoutesGuard, OidcSecurityService } from 'angular-auth-oidc-client';
import { map } from 'rxjs';
import { SessionRepository } from '../data/session.repository';

/**
 * Whether someone is signed in. The app's startup check settles it before the first page, so reads that start on
 * their own (the header's workflows, the user's roles, the live stream) wait for it instead of failing with 401.
 */
@Injectable({ providedIn: 'root' })
export class AuthState {
  readonly signedIn = toSignal(
    inject(OidcSecurityService).isAuthenticated$.pipe(map((a) => a.isAuthenticated)),
    { initialValue: false },
  );
}

/**
 * Sends the user to Keycloak when not signed in. The library keeps the address asked for and, once the sign-in
 * returns to the portal's root, navigates back to it, so a link to a dashboard still opens that dashboard.
 */
export const signedIn: CanActivateFn = (route, state) => autoLoginPartialRoutesGuard(route, state);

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
