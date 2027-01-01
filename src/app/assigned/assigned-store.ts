// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Access } from '../core/access';
import { AuthState } from '../core/auth';
import { PORTAL_CONFIG, sharedHouses } from '../core/config';
import { AssignedRepository } from '../data/assigned.repository';

/** The houses of others that the user helps with, read once for the whole app: the menu and the page share them. */
@Injectable({ providedIn: 'root' })
export class AssignedStore {
  private readonly repo = inject(AssignedRepository);
  private readonly access = inject(Access);
  private readonly auth = inject(AuthState);
  private readonly shared = sharedHouses(inject(PORTAL_CONFIG));

  private readonly may = computed(
    () => (this.shared && this.auth.signedIn() && this.access.may('records.use')) || undefined,
  );

  readonly houses = resource({ params: () => this.may(), loader: () => this.repo.houses() });
  readonly helps = computed(() => this.houses.hasValue() && this.houses.value().length > 0);

  /** What changed in their cleanings, the newest first. */
  readonly notices = resource({
    params: () => this.helps() || undefined,
    loader: () => this.repo.notices(),
  });
  readonly unseen = computed(
    () => (this.notices.hasValue() ? this.notices.value() : []).filter((n) => !n.seen).length,
  );

  /** Reads both again: a page about them opens, or something was done. */
  refresh(): void {
    this.houses.reload();
    this.notices.reload();
  }
}
