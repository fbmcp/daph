// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Api } from '../api/generated/api';
import { getMe } from '../api/generated/functions';

/** The signed-in user's roles, read once (`GET /me`). fbmcp-c checks every call; this only hides what would be refused. */
@Injectable({ providedIn: 'root' })
export class Me {
  private readonly api = inject(Api);
  private readonly me = resource({ loader: () => this.api.invoke(getMe) });

  /** Operators and admins may change workflows, their views included. False until known. */
  readonly canChangeWorkflows = computed(() => {
    const roles = this.me.value()?.roles ?? [];
    return roles.includes('operator') || roles.includes('admin');
  });
}
