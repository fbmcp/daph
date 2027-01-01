// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

/** What is deleted by itself after some time. */
export type Kept =
  | 'guests'
  | 'tenants'
  | 'codeViews'
  | 'supportVisits'
  | 'messages'
  | 'visits'
  | 'actions'
  | 'assistant';

export interface KeepingPeriod {
  what: string;
  /** 0: as long as the account exists. */
  days: number;
}
