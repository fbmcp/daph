// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { AuthApi } from '../auth-api/auth-api';
import { getMe } from '../auth-api/generated/functions';
import type { SessionUser } from './models/session';

/** The signed-in user, from fbmcp-a (`GET /v1/me`). */
@Injectable({ providedIn: 'root' })
export class SessionRepository {
  private readonly auth = inject(AuthApi);
  private asked?: ReturnType<SessionRepository['ask']>;

  /** The user, asked once; a failed call is asked again next time. */
  me(): Promise<SessionUser> {
    this.asked ??= this.ask().catch((e: unknown) => {
      this.asked = undefined;
      throw e;
    });
    return this.asked;
  }

  /** The next answer is a new one: what the user may do has changed. */
  forget(): void {
    this.asked = undefined;
  }

  private ask(): Promise<SessionUser> {
    return this.auth.invoke(getMe);
  }
}
