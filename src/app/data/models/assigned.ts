// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// What someone sees who helps with the houses of others (fbmcp-crud's real-estate API). The service leaves out what the
// person may not know, so nothing here has to be hidden.

import type {
  MaintenanceCategory,
  MaintenancePriority,
  MaintenanceStatus,
  Recurrence,
} from './houses';
import type { CleaningState, HouseRole } from './team';

export interface AssignedHouse {
  id: string;
  name: string;
  address: string;
  postcode: string;
  neighbourhood: string | null;
  city: string | null;
  country: string | null;
  role: HouseRole;
  seesContacts: boolean;
  seesCodes: boolean;
}

export interface AssignedCleaning {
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
  doneByYou: boolean;
}

/** A stay at a house that the user coordinates. */
export interface AssignedStay {
  id: string;
  houseId: string;
  kind: 'booking' | 'tenancy';
  guest: string | null;
  guests: number | null;
  from: string;
  /** Null: no end is agreed. */
  to: string | null;
  confirmed: boolean;
}

export interface AssignedContact {
  phone: string | null;
  email: string | null;
}

export interface AssignedCode {
  id: string;
  houseId: string;
  label: string;
}

export interface AssignedTaskInput {
  title: string;
  category: MaintenanceCategory;
  priority: MaintenancePriority;
  dueDate: string;
  vendor: string | null;
  notes: string | null;
}

export interface AssignedTask extends AssignedTaskInput {
  id: string;
  houseId: string;
  status: MaintenanceStatus;
  completedOn: string | null;
  recurrence: Recurrence;
  overdue: boolean;
  addedByYou: boolean;
}

/** Something is broken or missing at a house. */
export interface ProblemInput {
  title: string;
  notes: string | null;
  urgent: boolean;
}

export type NoticeKind = 'new' | 'moved' | 'cancelled' | 'urgent' | 'tomorrow';

/** What changed in the cleanings of the user. */
export interface Notice {
  id: string;
  houseId: string;
  kind: NoticeKind;
  leavesOn: string;
  /** The day it was on, when it moved. */
  before: string | null;
  createdAt: string;
  seen: boolean;
}
