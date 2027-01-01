// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The figures of all of a user’s houses together.

import type { LedgerCategory, RentalMode } from './houses';

export type UpcomingKind =
  'check-in' | 'check-out' | 'maintenance' | 'move-in' | 'move-out' | 'rent';

export interface UpcomingItem {
  date: string;
  kind: UpcomingKind;
  houseId: string;
  houseName: string;
  itemId: string;
  title: string;
  overdue: boolean;
}

export interface MonthFigures {
  /** yyyy-mm */
  month: string;
  income: number;
  costs: number;
  net: number;
  occupancy: number | null;
}

/**
 * What a purchase earned over the last 12 full months, before the mortgage. There is none when the owner has not
 * entered enough for one; the pages then leave it out and say nothing.
 */
export interface RoiFigures {
  income: number;
  /** All costs but the mortgage. */
  costs: number;
  net: number;
  purchasePrice: number;
  /** Net over the purchase price. */
  rate: number;
  mortgage: number;
  /** How many houses these figures are of. */
  houses: number;
}

export interface HouseFigures {
  id: string;
  name: string;
  postcode: string | null;
  placeId: string | null;
  currency: string;
  rentalMode: RentalMode;
  archived: boolean;
  occupancyMonth: number | null;
  incomeMonth: number;
  incomeYtd: number;
  netYtd: number;
  net12m: number;
  roi: RoiFigures | null;
  openTasks: number;
  overdueTasks: number;
  /** Guests at the platforms who wait for an answer. */
  requests: number;
  /** How many of its bookings, now or to come, share a night with another one or a tenancy. */
  doubleBookings: number;
  /** Something with the platforms needs the owner, or keeps failing. */
  channelProblem: boolean;
  /** Reviews that tell of a danger the owner has not dealt with. */
  urgentReviews: number;
  /** What guests keep complaining about, without what a task is open for. */
  reviewProblems: string[];
  /** Replies to reviews that wait to be read and posted. */
  repliesReady: number;
  next: UpcomingItem | null;
}

/**
 * The figures of all of a user's active houses, or of one house. Income is confirmed bookings (net, spread over their
 * nights) plus ledger income; costs are ledger expenses. Money is never added across currencies: it is of the houses in
 * `currency`, while the counts, the occupancy and the timeline are of all of them. `months` runs oldest first and ends with this month.
 */
export interface PortfolioSummary {
  asOf: string;
  currency: string | null;
  /** Every currency the houses are in, the one of most houses first. */
  currencies: string[];
  houseCount: number;
  occupancyMonth: number | null;
  occupancy12m: number | null;
  incomeMonth: number;
  incomeLastMonth: number;
  incomeYtd: number;
  costsMonth: number;
  costsYtd: number;
  netYtd: number;
  overdueTasks: number;
  dueSoonTasks: number;
  checkInsWeek: number;
  months: MonthFigures[];
  upcoming: UpcomingItem[];
  houses: HouseFigures[];
  /** Of the houses in `currency` that have one. */
  roi: RoiFigures | null;
}

/** The money of a period, of the houses in one currency. It counts as in `PortfolioSummary`. */
export interface CurrencyMoney {
  currency: string;
  income: number;
  costs: number;
  net: number;
  months: MonthFigures[];
  /** What the income and the costs are made of, the largest first. */
  incomeParts: MoneyPart[];
  costParts: MoneyPart[];
  houses: HouseMoney[];
}

export interface MoneyPart {
  /** Null: bookings. */
  category: LedgerCategory | null;
  amount: number;
}

export interface HouseMoney {
  id: string;
  name: string;
  income: number;
  costs: number;
  net: number;
}
