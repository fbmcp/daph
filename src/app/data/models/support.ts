// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// Support looking at an owner's houses, which the owner allows for a short time (fbmcp-crud's real-estate API).

/** One time that an owner let support look. */
export interface SupportVisit {
  id: string;
  ownership: string | null;
  houseIds: string[];
  createdAt: string;
  endsAt: string;
  /** When an owner ended it before its time. */
  endedAt: string | null;
  codeUsed: boolean;
  /** Each time support looked, the latest first. */
  looks: SupportLook[];
}

export interface SupportLook {
  /** Null: they used the code, and saw the names of the houses. */
  houseId: string | null;
  at: string;
}

/** The code is told to support. It is shown only once. */
export interface SupportAllowed {
  visit: SupportVisit;
  code: string;
}

/** For support: a visit that the user may make now. */
export interface OpenVisit {
  id: string;
  endsAt: string;
  houses: { id: string; name: string }[];
}

/** For support: a house with no name, contact, code, remark or message of anybody, and no street address. */
export interface SupportHouse {
  id: string;
  name: string;
  city: string | null;
  country: string | null;
  type: string;
  rentalMode: string;
  bedrooms: number | null;
  maxGuests: number | null;
  nightlyRate: number | null;
  monthlyRent: number | null;
  minNights: number | null;
  currency: string;
  timeZone: string | null;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
  hasContactEmail: boolean;
  hasContactPhone: boolean;
  stays: {
    kind: string;
    from: string;
    to: string | null;
    status: string | null;
    platform: string | null;
    amount: number;
    fees: number | null;
    fromPlatform: boolean;
    updatedAt: string;
  }[];
  /** Its connection to the booking platforms; null: it has none. */
  channel: {
    state: string;
    known: boolean;
    liveAt: string | null;
    nightsHeld: boolean;
    waiting: number;
    lastSentAt: string | null;
    lastReceivedAt: string | null;
    sendError: string | null;
    receiveError: string | null;
    attempts: number;
    retryAt: string | null;
  } | null;
  accounts: {
    platform: string;
    active: boolean;
    wrongAmount: boolean;
    importedAt: string | null;
    seenAt: string;
    error: string | null;
  }[];
  money: { month: string; income: number; expenses: number }[];
  tasks: {
    category: string;
    priority: string;
    dueDate: string;
    status: string;
    completedOn: string | null;
  }[];
  cleanings: { leavesOn: string; state: string; doneAt: string | null }[];
  reviews: {
    platform: string;
    score: number | null;
    writtenAt: string;
    replied: boolean;
    replyState: string;
    replyError: string | null;
  }[];
}
