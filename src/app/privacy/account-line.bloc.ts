// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { OwnAccountStore } from './own-account';

/** What the user has to know about their own account on every page. */
@Injectable()
export class AccountLineBloc {
  private readonly own = inject(OwnAccountStore);
  readonly deletedAt = this.own.deletedAt;
  readonly newTerms = this.own.newTerms;
}
