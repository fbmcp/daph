// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { Session } from './session';

/**
 * Whether someone is signed in. The app's startup settles it before the first page, so reads that start on their own
 * (the header's workflows, the user's roles, the live stream) wait for it instead of failing with 401.
 */
@Injectable({ providedIn: 'root' })
export class AuthState {
  readonly signedIn = inject(Session).signedIn;
}

/** Sends the user to the sign-in page when not signed in. The page asked for opens afterwards. */
export const signedIn: CanActivateFn = async (_, state) => {
  const session = inject(Session);
  const router = inject(Router);
  if (session.signedIn()) return true;
  if (session.unreachable())
    return router.createUrlTree(['/signed-out'], {
      queryParams: { reason: 'unreachable', from: state.url },
    });
  await session.signIn(state.url);
  return false;
};
