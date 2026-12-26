// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { AuthApi } from '../auth-api/auth-api';
import { listUsers } from '../auth-api/generated/functions';
import { PORTAL_CONFIG } from '../core/config';
import type { User } from './models/session';

export interface ServiceAccount {
  clientId: string;
  name?: string | null;
  enabled: boolean;
  userId?: string | null;
  roles: string[];
}

/** The people and service accounts of fbmcp-a. */
@Injectable({ providedIn: 'root' })
export class UsersRepository {
  private readonly auth = inject(AuthApi);
  private readonly http = inject(HttpClient);
  private readonly config = inject(PORTAL_CONFIG);

  search(q: string): Promise<User[]> {
    return this.auth.invoke(listUsers, { q });
  }

  serviceAccounts(): Promise<ServiceAccount[]> {
    if (!this.config.authApiUrl) return Promise.resolve([]);
    return firstValueFrom(
      this.http.get<ServiceAccount[]>(`${this.config.authApiUrl}/v1/clients/service-accounts`),
    );
  }
}
