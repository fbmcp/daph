// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// A house on the booking platforms: its accounts and the requests that wait for an answer.

/** What an account on a platform does for a house; "reading": the bookings it already had are on their way. */
export type PlatformAccountState = 'off' | 'wrong-amount' | 'reading' | 'selling';

export interface PlatformAccount {
  id: string;
  /** Such as Airbnb. */
  platform: string;
  state: PlatformAccountState;
  error: string | null;
}

/** A guest on a platform who waits for an answer. */
export interface PlatformRequest {
  id: string;
  /** A stay, a change to one they have, or a question. */
  kind: 'booking' | 'change' | 'inquiry';
  guestName: string;
  /** Null: the platform's dates could not be read. */
  checkIn: string | null;
  checkOut: string | null;
  guests: number | null;
  amount: number | null;
  currency: string | null;
  /** When the platform stops waiting; null: it does not say. */
  answerBy: string | null;
  /** Why it cannot be accepted. */
  clash: string | null;
}

/** How a house stands on the platforms. */
export interface PlatformStatus {
  /** Whether this installation can sell on platforms at all. */
  available: boolean;
  /** Null: the house was never put on them. */
  state: 'open' | 'closed' | null;
  /** An account can be linked now. */
  ready: boolean;
  /** Its free nights are open there. */
  live: boolean;
  /** Changes are on their way. */
  waiting: boolean;
  lastSentAt: string | null;
  lastReceivedAt: string | null;
  lastCheckedAt: string | null;
  error: string | null;
  /** The details the platforms need and the house does not have. */
  missing: { field: string; text: string }[];
  accounts: PlatformAccount[];
  requests: PlatformRequest[];
}

export type DeclineReason =
  'dates-not-available' | 'not-a-good-fit' | 'waiting-for-better-reservation' | 'not-comfortable';

export interface PlatformAnswer {
  accept: boolean;
  reason?: DeclineReason;
  /** What the guest reads with a no. */
  message?: string;
}
