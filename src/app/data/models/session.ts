// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The portal's own session types. Repositories answer in these, so the compiler checks the backends' shapes against them
// there: a change shows up as a type error in data/ and not as a surprise in a view.

/** What a user may do. fbmcp-a makes the list from the user's roles; a word that is not here is never asked for. */
export type Permission =
  | 'data.read'
  | 'own.manage'
  | 'records.use'
  | 'records.share'
  | 'assistant.use'
  | 'account.manage'
  | 'operations.read'
  | 'users.search'
  | 'operations.manage'
  | 'support.use'
  | 'administration.use'
  | 'workflows.manage'
  | 'agents.manage'
  | 'detection.manage'
  | 'hygiene.manage'
  | 'reports.schedule'
  | 'alerting.manage'
  | 'ai.manage'
  | 'licenses.manage'
  | 'audit.read'
  | 'usage.read'
  | 'users.manage'
  | 'personal.read';

export interface SessionUser {
  permissions: Array<string>;
  roles: Array<string>;
  userId: string;
  userName: string;
}

export interface User {
  name: string;
  userId: string;
}
