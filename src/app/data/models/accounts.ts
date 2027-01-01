// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

/** What a new user signs in with besides the password. */
export type SecondStep = 'app' | 'passkey';

/** A sum the browser does before it may send the form (see `solve`). */
export interface Puzzle {
  text: string;
  bits: number;
}

/** What the sign-up page needs. Only an open sign-up has the rest. */
export type SignUpOffer =
  | { open: false }
  | { open: true; terms: string; privacy: string; termsVersion: string; puzzle: Puzzle };

export interface SignUpForm {
  email: string;
  factor: SecondStep;
  termsVersion: string;
  puzzle: string;
  answer: string;
  /** Somebody asked them to help with houses. Their account has only that until they add a house of their own. */
  invited: boolean;
}

/** How a lost second step ended. */
export type RecoveryOutcome =
  'done' | 'cancelled-by-user' | 'cancelled-by-admin' | 'not-for-this-user';

/** The texts of the portal's operator, and which of them the user agreed to. */
export interface OwnTerms {
  page: string;
  privacy: string;
  agreement: string;
  suppliers: string;
  guestNotice: string;
  version: string;
  /** The newest version the user agreed to; null: none. */
  accepted: string | null;
  acceptedAt: string | null;
}

/** The user's own account. */
export interface OwnAccount {
  email: string | null;
  /** They run the portal: another admin removes their account. */
  staff: boolean;
  /** When it is deleted; null: nobody asked for it. */
  deletedAt: string | null;
  /** Null for staff. */
  terms: OwnTerms | null;
}

export type DepartureOutcome =
  'done' | 'stopped-by-user' | 'stopped-by-admin' | 'not-for-this-user';

/** What the deletion of an account does now. It can be stopped only while it waits. */
export type DepartureStep =
  'waiting' | 'closing' | 'forgetting' | 'messages' | 'again' | 'keys' | 'account' | 'mailProvider';

/** An account that is being deleted, or was. */
export interface Departure {
  id: string;
  /** Null once it ended. */
  email: string | null;
  /** The admin who was asked for it; null: the user did it alone. */
  startedBy: string | null;
  startedAt: string;
  dueAt: string;
  endedAt: string | null;
  outcome: DepartureOutcome | null;
  step: DepartureStep;
  /** What is not finished in this step. */
  waitsFor: string[];
}

/** A user without their second step, who gets a new one after some days. */
export interface Recovery {
  id: string;
  email: string;
  startedBy: string;
  startedAt: string;
  dueAt: string;
  endedAt: string | null;
  /** Null while it waits. */
  outcome: RecoveryOutcome | null;
}
