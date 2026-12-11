// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { AuthApi } from '../auth-api/auth-api';
import { listUsers } from '../auth-api/generated/functions';
import type { User } from './models/session';

/** The people of fbmcp-a. */
@Injectable({ providedIn: 'root' })
export class UsersRepository {
  private readonly auth = inject(AuthApi);

  search(q: string): Promise<User[]> {
    return this.auth.invoke(listUsers, { q });
  }
}
