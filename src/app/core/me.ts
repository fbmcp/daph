// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { SessionRepository } from '../data/session.repository';
import { AuthState } from './auth';

/** The signed-in user's name and roles. fbmcp-a and fbmcp-c check every call; this only hides what would be refused. */
@Injectable({ providedIn: 'root' })
export class Me {
  private readonly session = inject(SessionRepository);
  private readonly auth = inject(AuthState);
  private readonly me = resource({
    params: () => this.auth.signedIn() || undefined,
    loader: () => this.session.me(),
  });
  private readonly roles = computed(() => (this.me.hasValue() ? this.me.value().roles : []));
  readonly userName = computed(() => (this.me.hasValue() ? this.me.value().userName : null));

  /** Whether the roles came, so "not an admin" can be told from "not known yet". */
  readonly known = computed(() => this.me.hasValue());
  /** False until known, as is `canChangeWorkflows`. */
  readonly isAdmin = computed(() => this.roles().includes('admin'));
  /** Operators and admins may change workflows, their views included. */
  readonly canChangeWorkflows = computed(() => this.isAdmin() || this.roles().includes('operator'));
}
