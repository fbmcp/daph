// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Access } from '../core/access';
import { leavesAt } from '../core/browser-data';
import { AccountsRepository } from '../data/accounts.repository';

/** The user's own account, read once for the line under the header and the privacy page. */
@Injectable({ providedIn: 'root' })
export class OwnAccountStore {
  private readonly accounts = inject(AccountsRepository);
  private readonly access = inject(Access);

  /** Whether there is an account to manage here: an admin makes every user elsewhere. */
  readonly available = computed(() => this.accounts.available && this.access.may('account.manage'));
  readonly account = resource({
    params: () => this.available() || undefined,
    loader: async () => {
      const own = await this.accounts.own();
      leavesAt(own.deletedAt);
      return own;
    },
  });
  private readonly known = computed(() => (this.account.hasValue() ? this.account.value() : null));
  readonly deletedAt = computed(() => this.known()?.deletedAt ?? null);
  /** The terms that the user has not agreed to yet; null: none. */
  readonly newTerms = computed(() => {
    const terms = this.known()?.terms ?? null;
    return terms && terms.version !== terms.accepted ? terms : null;
  });
}
