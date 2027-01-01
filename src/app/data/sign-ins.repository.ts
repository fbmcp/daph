// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import type { SignIn } from './models/sign-ins';

const SESSIONS = '/gateway/session';

/** Where the user is signed in. The gateway keeps this list and lets nobody see another user's. */
@Injectable({ providedIn: 'root' })
export class SignInsRepository {
  private readonly http = inject(HttpClient);

  list(): Promise<SignIn[]> {
    return firstValueFrom(this.http.get<SignIn[]>(`${SESSIONS}/all`));
  }

  /** Signs that browser out. Its next request is refused. */
  async end(id: string): Promise<void> {
    await firstValueFrom(this.http.delete<void>(`${SESSIONS}/${encodeURIComponent(id)}`));
  }
}
