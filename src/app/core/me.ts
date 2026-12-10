// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { AuthApi } from '../auth-api/auth-api';
import { getMe } from '../auth-api/generated/functions';

/** The signed-in user's roles, read once from fbmcp-a (`GET /v1/me`). fbmcp-c and fbmcp-a check every call; this only hides what would be refused. */
@Injectable({ providedIn: 'root' })
export class Me {
  private readonly auth = inject(AuthApi);
  private readonly me = resource({ loader: () => this.auth.invoke(getMe) });

  /** Operators and admins may change workflows, their views included. False until known. */
  readonly canChangeWorkflows = computed(() => {
    const roles = this.me.value()?.roles ?? [];
    return roles.includes('operator') || roles.includes('admin');
  });
}
