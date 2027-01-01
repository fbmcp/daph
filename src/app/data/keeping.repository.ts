// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { Api } from '../api/generated/api';
import { listKeepingPeriods } from '../api/generated/functions';
import { CrudApi } from '../crud-api/crud-api';
import { listKeepingPeriods as listOfHouses } from '../crud-api/generated/functions';
import { listKeepingPeriods as listOfMessages } from '../messages-api/generated/functions';
import { MessagesApi } from '../messages-api/messages-api';
import type { KeepingPeriod } from './models/keeping';

/** How long each service keeps what it has, as it is set there. */
@Injectable({ providedIn: 'root' })
export class KeepingRepository {
  private readonly core = inject(Api);
  private readonly houses = inject(CrudApi);
  private readonly messages = inject(MessagesApi);

  /** The list is whole or there is none. */
  async periods(): Promise<KeepingPeriod[]> {
    const lists = await Promise.all([
      this.houses.configured ? this.houses.invoke(listOfHouses, {}) : [],
      this.messages.configured ? this.messages.invoke(listOfMessages, {}) : [],
      this.core.invoke(listKeepingPeriods, {}),
    ]);
    return lists.flat().map(({ what, days }) => ({ what, days: Number(days) }));
  }
}
