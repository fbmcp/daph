// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { CrudApi } from '../crud-api/crud-api';
import {
  createBooking,
  createHouse,
  createLedgerEntry,
  createMaintenance,
  deleteBooking,
  deleteHouse,
  deleteLedgerEntry,
  deleteMaintenance,
  getHouse,
  getHouseSummary,
  getPortfolioSummary,
  listBookings,
  listHouses,
  listLedger,
  listMaintenance,
  updateBooking,
  updateHouse,
  updateLedgerEntry,
  updateMaintenance,
} from '../crud-api/generated/functions';
import { httpStatus, problemText } from './problem';
import { RequestCache } from './request-cache';
import type {
  Booking,
  BookingInput,
  House,
  HouseInput,
  LedgerEntry,
  LedgerInput,
  MaintenanceInput,
  MaintenanceSaved,
  MaintenanceTask,
  PortfolioSummary,
} from './models/houses';

const SUMMARY = 'houses:summary';

/**
 * The signed-in user's own houses, from fbmcp-crud's real-estate API. Only the portfolio summary is cached (Home
 * and My houses both read it); every write forgets it.
 */
@Injectable({ providedIn: 'root' })
export class HousesRepository {
  private readonly api = inject(CrudApi);
  private readonly cache = inject(RequestCache);

  /** Whether this deployment has the houses API. */
  get available(): boolean {
    return this.api.configured;
  }

  summary(fresh = false): Promise<PortfolioSummary> {
    if (fresh) this.cache.forget(SUMMARY);
    return this.cache.read(SUMMARY, () => this.api.invoke(getPortfolioSummary));
  }

  houseSummary(id: string): Promise<PortfolioSummary> {
    return this.api.invoke(getHouseSummary, { id });
  }

  houses(archived?: boolean): Promise<House[]> {
    return this.api.invoke(listHouses, archived === undefined ? {} : { archived });
  }

  house(id: string): Promise<House> {
    return this.api.invoke(getHouse, { id });
  }

  saveHouse(id: string | null, body: HouseInput): Promise<House> {
    return this.write(() =>
      id ? this.api.invoke(updateHouse, { id, body }) : this.api.invoke(createHouse, { body }),
    );
  }

  deleteHouse(id: string): Promise<void> {
    return this.write(() => this.api.invoke(deleteHouse, { id }));
  }

  bookings(houseId: string): Promise<Booking[]> {
    return this.api.invoke(listBookings, { houseId });
  }

  saveBooking(houseId: string, id: string | null, body: BookingInput): Promise<Booking> {
    return this.write(() =>
      id
        ? this.api.invoke(updateBooking, { houseId, id, body })
        : this.api.invoke(createBooking, { houseId, body }),
    );
  }

  deleteBooking(houseId: string, id: string): Promise<void> {
    return this.write(() => this.api.invoke(deleteBooking, { houseId, id }));
  }

  maintenance(houseId: string): Promise<MaintenanceTask[]> {
    return this.api.invoke(listMaintenance, { houseId });
  }

  saveMaintenance(
    houseId: string,
    id: string | null,
    body: MaintenanceInput,
  ): Promise<MaintenanceSaved> {
    return this.write(() =>
      id
        ? this.api.invoke(updateMaintenance, { houseId, id, body })
        : this.api.invoke(createMaintenance, { houseId, body }),
    );
  }

  deleteMaintenance(houseId: string, id: string): Promise<void> {
    return this.write(() => this.api.invoke(deleteMaintenance, { houseId, id }));
  }

  ledger(houseId: string): Promise<LedgerEntry[]> {
    return this.api.invoke(listLedger, { houseId });
  }

  saveLedgerEntry(houseId: string, id: string | null, body: LedgerInput): Promise<LedgerEntry> {
    return this.write(() =>
      id
        ? this.api.invoke(updateLedgerEntry, { houseId, id, body })
        : this.api.invoke(createLedgerEntry, { houseId, body }),
    );
  }

  deleteLedgerEntry(houseId: string, id: string): Promise<void> {
    return this.write(() => this.api.invoke(deleteLedgerEntry, { houseId, id }));
  }

  private async write<T>(call: () => Promise<T>): Promise<T> {
    try {
      return await call();
    } finally {
      this.cache.forget(SUMMARY);
    }
  }
}

/** What to tell the user when a houses call failed. */
export function houseProblem(e: unknown, fallback: string): string {
  const status = httpStatus(e);
  const body = (e as { error?: unknown } | null)?.error;
  if (status === 409 && typeof body === 'string' && body) return body;
  if (status === 400) return problemText(e);
  if (status === 404) return 'This house no longer exists, or it is not yours.';
  if (status === 401) return 'Your session ended. Sign in again.';
  if (status === 0) return 'The houses service cannot be reached.';
  return `${fallback} (HTTP ${status})`;
}
