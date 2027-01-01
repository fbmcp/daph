// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { CrudApi } from '../crud-api/crud-api';
import {
  answerChannelRequest,
  checkChannel,
  closeChannel,
  createBooking,
  createFact,
  createHouse,
  createLedgerEntry,
  createMaintenance,
  createTenancy,
  deleteBooking,
  deleteFact,
  deleteGuest,
  deleteHouse,
  deleteLedgerEntry,
  deleteMaintenance,
  deleteTenancy,
  deleteTenant,
  discardReviewReply,
  getCalendar,
  getGuestCopy,
  getTenantCopy,
  getChannel,
  getHouse,
  getHouseSummary,
  getMoney,
  getPortfolioSummary,
  getReviewSummary,
  getBookingContact,
  getTenancyContact,
  setBookingOtherPerson,
  setBookingSamePerson,
  setTenancyOtherPerson,
  setTenancySamePerson,
  linkChannelAccount,
  listAllLedger,
  listAllMaintenance,
  listAllTenancies,
  listBookings,
  listFacts,
  listHouses,
  listLedger,
  listMaintenance,
  listPeople,
  listPrices,
  listReviews,
  listTenancies,
  markReviewSeen,
  openChannel,
  payRent,
  postReviewReply,
  saveReviewReply,
  setPrices,
  setReviewTopics,
  updateBooking,
  updateFact,
  updateHouse,
  updateLedgerEntry,
  updateMaintenance,
  updateTenancy,
} from '../crud-api/generated/functions';
import { ALL_ROWS, firstRows, Page } from './pages';
import { httpStatus, problemText, tooMuch } from './problem';
import { RequestCache } from './request-cache';
import type {
  Booking,
  BookingInput,
  CalendarHouse,
  FactInput,
  GuestCopy,
  House,
  HouseFact,
  HouseFacts,
  HouseInput,
  LedgerEntry,
  LedgerInput,
  MaintenanceInput,
  MaintenanceSaved,
  MaintenanceTask,
  Night,
  Person,
  StayContact,
  PricesInput,
  Tenancy,
  TenancyInput,
} from './models/houses';
import type { PlatformAnswer, PlatformStatus } from './models/platforms';
import type { CurrencyMoney, PortfolioSummary } from './models/portfolio';
import type { Review, ReviewFilter, ReviewSummary } from './models/reviews';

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

  /** The money figures are of the houses in one currency; null: the one most houses are in. */
  summary(currency: string | null = null, fresh = false): Promise<PortfolioSummary> {
    if (fresh) this.cache.forgetAll(SUMMARY);
    return this.cache.read(`${SUMMARY}:${currency ?? ''}`, () =>
      this.api.invoke(getPortfolioSummary, currency ? { currency } : {}),
    );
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

  /** The latest `count` bookings of a house. */
  bookings(houseId: string, count: number): Promise<Page<Booking>> {
    return firstRows(count, (page, pageSize) =>
      this.api.invoke(listBookings, { houseId, page, pageSize }),
    );
  }

  /** Every booking that holds a night between two days; `to` is not included. */
  async bookingsBetween(houseId: string, from: string, to: string): Promise<Booking[]> {
    const { items } = await firstRows<Booking>(ALL_ROWS, (page, pageSize) =>
      this.api.invoke(listBookings, { houseId, from, to, page, pageSize }),
    );
    return items;
  }

  /** Read only when a stay is opened, so lists never carry anyone's contact details. */
  contact({ kind, houseId, id }: StayRef): Promise<StayContact> {
    return this.api.invoke(kind === 'booking' ? getBookingContact : getTenancyContact, {
      houseId,
      id,
    });
  }

  /** Whoever stays is the person of another stay too. */
  samePerson({ kind, houseId, id }: StayRef, stayId: string): Promise<StayContact> {
    return this.api.invoke(kind === 'booking' ? setBookingSamePerson : setTenancySamePerson, {
      houseId,
      id,
      body: { stayId },
    });
  }

  /** Whoever stays is not the person of the other stays. */
  otherPerson({ kind, houseId, id }: StayRef): Promise<StayContact> {
    return this.api.invoke(kind === 'booking' ? setBookingOtherPerson : setTenancyOtherPerson, {
      houseId,
      id,
    });
  }

  /** Everything kept about whoever stays, in all their stays. */
  guestCopy({ kind, houseId, id }: StayRef): Promise<GuestCopy> {
    return this.api.invoke(kind === 'booking' ? getGuestCopy : getTenantCopy, { houseId, id });
  }

  /** Takes the person out of all their stays. The nights and the money stay. */
  deleteGuest({ kind, houseId, id }: StayRef): Promise<void> {
    return this.write(() =>
      this.api.invoke(kind === 'booking' ? deleteGuest : deleteTenant, { houseId, id }),
    );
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

  tenancies(houseId: string): Promise<Tenancy[]> {
    return this.api.invoke(listTenancies, { houseId });
  }

  saveTenancy(houseId: string, id: string | null, body: TenancyInput): Promise<Tenancy> {
    return this.write(() =>
      id
        ? this.api.invoke(updateTenancy, { houseId, id, body })
        : this.api.invoke(createTenancy, { houseId, body }),
    );
  }

  /** The rent that was paid stays in the ledger. */
  deleteTenancy(houseId: string, id: string): Promise<void> {
    return this.write(() => this.api.invoke(deleteTenancy, { houseId, id }));
  }

  /** Writes the rent of one due day in the ledger, as paid in full. */
  payRent(houseId: string, id: string, dueOn: string, paidOn: string): Promise<Tenancy> {
    return this.write(() => this.api.invoke(payRent, { houseId, id, body: { dueOn, paidOn } }));
  }

  /** What each night costs, from the first to the last day given. */
  prices(houseId: string, from: string, to: string): Promise<Night[]> {
    return this.api.invoke(listPrices, { houseId, from, to });
  }

  savePrices(houseId: string, body: PricesInput): Promise<Night[]> {
    return this.write(() => this.api.invoke(setPrices, { houseId, body }));
  }

  /** The first `count` tasks of a house: the open ones by the day they are due, then the others, the latest first. */
  maintenance(houseId: string, count: number): Promise<Page<MaintenanceTask>> {
    return firstRows(count, (page, pageSize) =>
      this.api.invoke(listMaintenance, { houseId, page, pageSize }),
    );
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

  /** The latest `count` entries of a house. */
  ledger(houseId: string, count: number): Promise<Page<LedgerEntry>> {
    return firstRows(count, (page, pageSize) =>
      this.api.invoke(listLedger, { houseId, page, pageSize }),
    );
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

  /** What the owner wrote for guests and tenants, the oldest first. */
  facts(houseId: string): Promise<HouseFacts> {
    return this.api.invoke(listFacts, { houseId });
  }

  saveFact(houseId: string, id: string | null, body: FactInput): Promise<HouseFact> {
    return id
      ? this.api.invoke(updateFact, { houseId, id, body })
      : this.api.invoke(createFact, { houseId, body });
  }

  deleteFact(houseId: string, id: string): Promise<void> {
    return this.api.invoke(deleteFact, { houseId, id });
  }

  /** Who holds the nights of every active house; `to` is not included. */
  calendar(from: string, to: string): Promise<CalendarHouse[]> {
    return this.api.invoke(getCalendar, { from, to });
  }

  /** The open tasks of every active house, and those done since a day. */
  allMaintenance(doneSince: string): Promise<MaintenanceTask[]> {
    return this.api.invoke(listAllMaintenance, { doneSince });
  }

  /** Every guest and tenant of the active houses, the latest stay first. */
  people(): Promise<Person[]> {
    return this.api.invoke(listPeople, {});
  }

  allTenancies(): Promise<Tenancy[]> {
    return this.api.invoke(listAllTenancies, {});
  }

  /** What was entered for every active house from a day until before another one; bookings are not in it. */
  allLedger(from: string, to: string): Promise<LedgerEntry[]> {
    return this.api.invoke(listAllLedger, { from, to });
  }

  /** The money of a period, once per currency; `to` is not included. */
  money(from: string, to: string): Promise<CurrencyMoney[]> {
    return this.api.invoke(getMoney, { from, to });
  }

  platforms(houseId: string): Promise<PlatformStatus> {
    return this.api.invoke(getChannel, { houseId });
  }

  putOnPlatforms(houseId: string): Promise<PlatformStatus> {
    return this.write(() => this.api.invoke(openChannel, { houseId }));
  }

  /** Closes all its nights there; the bookings already made stay. */
  takeOffPlatforms(houseId: string): Promise<PlatformStatus> {
    return this.write(() => this.api.invoke(closeChannel, { houseId }));
  }

  /** The address of the page where an account is linked. It opens once. */
  async accountPage(houseId: string): Promise<string> {
    return (await this.api.invoke(linkChannelAccount, { houseId })).url;
  }

  /** Asks the platforms for news now. */
  checkPlatforms(houseId: string): Promise<void> {
    return this.api.invoke(checkChannel, { houseId });
  }

  answerRequest(houseId: string, requestId: string, body: PlatformAnswer): Promise<void> {
    return this.write(() => this.api.invoke(answerChannelRequest, { houseId, requestId, body }));
  }

  /** The first `count` reviews, the newest first. */
  reviews(filter: ReviewFilter, count: number): Promise<Page<Review>> {
    return firstRows(count, (page, pageSize) =>
      this.api.invoke(listReviews, { ...filter, page, pageSize }),
    );
  }

  /** Of one house, or of all active ones. */
  reviewSummary(houseId?: string): Promise<ReviewSummary> {
    return this.api.invoke(getReviewSummary, { houseId });
  }

  /** What a review is about, as the owner says. It then stays so. */
  setReviewTopics(id: string, topics: { topic: string; good: boolean }[]): Promise<Review> {
    return this.write(() => this.api.invoke(setReviewTopics, { id, body: { topics } }));
  }

  /** The owner has dealt with the danger it tells of. */
  dealtWith(id: string): Promise<void> {
    return this.write(() => this.api.invoke(markReviewSeen, { id }));
  }

  /** Keeps the text. Nothing is posted. */
  saveReply(id: string, text: string): Promise<Review> {
    return this.write(() => this.api.invoke(saveReviewReply, { id, body: { text } }));
  }

  discardReply(id: string): Promise<void> {
    return this.write(() => this.api.invoke(discardReviewReply, { id }));
  }

  /** Posts exactly this text at the platform, for everyone to read. Only for a text that its owner approved. */
  postReply(id: string, text: string): Promise<Review> {
    return this.write(() => this.api.invoke(postReviewReply, { id, body: { text } }));
  }

  /** The user's houses became more or fewer in another way than by adding or deleting one. */
  forget(): void {
    this.cache.forgetAll(SUMMARY);
  }

  private async write<T>(call: () => Promise<T>): Promise<T> {
    try {
      return await call();
    } finally {
      this.cache.forgetAll(SUMMARY);
    }
  }
}

/** One booking or tenancy. */
export interface StayRef {
  kind: 'booking' | 'tenancy';
  houseId: string;
  id: string;
}

/** What to tell the user when a houses call failed. */
export function houseProblem(e: unknown, fallback: string): string {
  const status = httpStatus(e);
  const body = (e as { error?: unknown } | null)?.error;
  const wait = tooMuch(e);
  if (wait) return wait;
  if (status === 409 && typeof body === 'string' && body) return body;
  if (status === 400) return problemText(e);
  if (status === 404) return 'This house no longer exists, or it is not yours.';
  if (status === 401) return 'Your session ended. Sign in again.';
  if (status === 0) return 'The houses service cannot be reached.';
  return `${fallback} (HTTP ${status})`;
}
