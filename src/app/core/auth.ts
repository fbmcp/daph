// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable, Injector } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { CanActivateChildFn, CanActivateFn, Router } from '@angular/router';
import { autoLoginPartialRoutesGuard, OidcSecurityService } from 'angular-auth-oidc-client';
import { map } from 'rxjs';
import { SessionRepository } from '../data/session.repository';
import { PORTAL_CONFIG } from './config';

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
    return (await session.roles()).includes('admin') || router.createUrlTree(['/home']);
  } catch {
    return router.createUrlTree(['/home']);
  }
};

/**
 * Where users are strangers to each other (`separateUsers`), only operators and admins open the page; everyone else
 * goes home. Elsewhere the page is open to every signed-in user.
 */
export const staffOnly: CanActivateFn = async () => {
  if (!inject(PORTAL_CONFIG).separateUsers) return true;
  const session = inject(SessionRepository);
  const router = inject(Router);
  try {
    const roles = await session.roles();
    return roles.includes('operator') || roles.includes('admin') || router.createUrlTree(['/home']);
  } catch {
    return router.createUrlTree(['/home']);
  }
};

/** The settings pages: with separate users, a customer has only their own (`OWN_SETTINGS`). */
export const settingsPage: CanActivateChildFn = (route, state) =>
  OWN_SETTINGS.has(route.routeConfig?.path ?? '') || staffOnly(route, state);

/** The settings that are the user's own, and the menu's own address, which leads to one of them. */
const OWN_SETTINGS = new Set(['', 'appearance']);

export function signOut(injector: Injector): void {
  injector.get(OidcSecurityService).logoff().subscribe();
}
