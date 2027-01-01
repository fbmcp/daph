// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The people who help with a user's houses, and what the owner sees of their work (fbmcp-crud's real-estate API).

/**
 * A coordinator looks after guests and tasks. A cleaner sees when to clean, and nothing about guests. A co-owner gets the
 * houses too, with everything in them: that is only ever said in an invitation.
 */
export type HouseRole = 'co-owner' | 'coordinator' | 'cleaner';

/** What someone may do at one house. */
export interface MemberHouse {
  houseId: string;
  role: HouseRole;
  /** Phone and email of guests and tenants. Only a coordinator can have it. */
  seesContacts: boolean;
  /** The codes of doors and lockers. Each look is noted. */
  seesCodes: boolean;
}

export interface TeamPerson {
  id: string;
  /** The houses they help with belong to several owners together; null: to the user alone. */
  ownership: string | null;
  name: string | null;
  email: string;
  houses: MemberHouse[];
  addedAt: string;
}

export interface TeamPersonInput {
  name: string | null;
  houses: MemberHouse[];
}

/** An invitation that nobody has accepted yet. */
export interface Invitation {
  id: string;
  ownership: string | null;
  email: string;
  name: string | null;
  role: HouseRole;
  houseIds: string[];
  seesContacts: boolean;
  seesCodes: boolean;
  createdAt: string;
  expiresAt: string;
}

export type InvitationInput = Omit<Invitation, 'id' | 'ownership' | 'createdAt' | 'expiresAt'>;

/** Houses that the user owns together with others. */
export interface Ownership {
  id: string;
  /** The user manages them: only they add and remove owners, and delete a house. */
  manages: boolean;
  houseIds: string[];
  owners: CoOwner[];
}

export interface CoOwner {
  id: string;
  email: string;
  you: boolean;
  manages: boolean;
  addedAt: string;
}

export interface Team {
  people: TeamPerson[];
  invitations: Invitation[];
  ownerships: Ownership[];
}

export interface CodeInput {
  /** What it opens, such as "Front door". */
  label: string;
  code: string;
}

export interface HouseCode extends CodeInput {
  id: string;
  houseId: string;
  updatedAt: string;
}

/** Someone has looked at a code. */
export interface CodeView {
  id: string;
  houseId: string;
  /** Null: they do not help any more. */
  person: string | null;
  /** What the code opens; null: it is deleted. */
  code: string | null;
  at: string;
}

export type CleaningState = 'planned' | 'done' | 'cancelled';

/** The cleaning after a stay. */
export interface Cleaning {
  id: string;
  houseId: string;
  arrivesOn: string;
  /** The day to clean. */
  leavesOn: string;
  nextArrival: string | null;
  state: CleaningState;
  /** The next guest comes on the same day. */
  urgent: boolean;
  /** It should have been done on an earlier day. */
  late: boolean;
  doneAt: string | null;
  /** Null: the owner, or someone who does not help any more. */
  doneBy: string | null;
}

/** What was said about a task. */
export interface TaskComment {
  id: string;
  text: string;
  writtenAt: string;
  yours: boolean;
  /** Who wrote it, when it was not the user; null: nobody who is known any more. */
  author: string | null;
}
