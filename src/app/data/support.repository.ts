// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { CrudApi } from '../crud-api/crud-api';
import {
  allowSupport,
  endSupportVisit,
  getSupportHouse,
  listOpenSupportVisits,
  listSupportVisits,
  openSupportVisit,
} from '../crud-api/generated/functions';
import type { OpenVisit, SupportAllowed, SupportHouse, SupportVisit } from './models/support';

/** Support looking at houses: what an owner allows, and what support sees then. */
@Injectable({ providedIn: 'root' })
export class SupportRepository {
  private readonly api = inject(CrudApi);

  visits(): Promise<SupportVisit[]> {
    return this.api.invoke(listSupportVisits, {});
  }

  /** The service asks for the second step first when the last one was a while ago. */
  allow(houseIds: string[], hours: number): Promise<SupportAllowed> {
    return this.api.invoke(allowSupport, { body: { houseIds, hours } });
  }

  /** It counts from support's next request on. */
  end(id: string): Promise<void> {
    return this.api.invoke(endSupportVisit, { id });
  }

  /** For support: the visits that the user may make now. */
  open(): Promise<OpenVisit[]> {
    return this.api.invoke(listOpenSupportVisits, {});
  }

  /** For support: uses the code that an owner told. */
  useCode(code: string): Promise<OpenVisit> {
    return this.api.invoke(openSupportVisit, { body: { code } });
  }

  /** For support: one house. Its owner sees that it was looked at. */
  house(visit: string, house: string): Promise<SupportHouse> {
    return this.api.invoke(getSupportHouse, { visit, house });
  }
}
