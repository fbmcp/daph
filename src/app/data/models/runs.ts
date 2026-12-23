// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The portal's own runs types. Repositories answer in these, so the compiler checks the backends' shapes against them
// there: a change shows up as a type error in data/ and not as a surprise in a view.

import type { JsonObject } from './workflows';

export interface Run {
  agentId: string;
  configHash: string | null;
  createdAt: string;
  cycleId: string | null;
  finishedAt: string | null;
  firstEventAt: string | null;
  lastEventAt: string | null;
  lastSeq: number | string;
  origin: string;
  revision: number | string | null;
  rowCount: number | string;
  runId: string;
  /** A dedupe workflow's run: pending, done or dropped; null otherwise. */
  dedupe: string | null;
  status: string;
  workId: string | null;
  workflowId: string;
}

export interface RunDetail {
  result: null | JsonObject;
  run: Run;
}

export interface RunEvent {
  data: JsonObject;
  seq: number | string;
  time: string;
  type: string;
}

export interface RunPage {
  items: Array<Run>;
  page: number | string;
  pageSize: number | string;
  total: number | string;
}

/** A dedupe workflow's stored data: its last deduped run, when, and the rows stored now. */
export interface Dedupe {
  at: string;
  rows: number | string;
  runId: string;
}

export interface WorkItem {
  archives: Array<string>;
  attempts: number | string;
  cancelRequested: boolean;
  claimedAt: string | null;
  claimedBy: string | null;
  createdAt: string;
  finishedAt: string | null;
  leaseExpiresAt: string | null;
  maxAttempts: number | string;
  offeredTo: string | null;
  requestId: string | null;
  requestedBy: string;
  resultStatus: string | null;
  revision: number | string | null;
  runId: string | null;
  setNames: Array<string>;
  status: string;
  targetAgentId: string | null;
  updatedAt: string;
  workId: string;
  workflowId: string;
}

export interface WorkItemPage {
  items: Array<WorkItem>;
  page: number | string;
  pageSize: number | string;
  total: number | string;
}
