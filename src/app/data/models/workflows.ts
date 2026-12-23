// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The portal's own workflows types. Repositories answer in these, so the compiler checks the backends' shapes against them
// there: a change shows up as a type error in data/ and not as a surprise in a view.

import type { Dedupe } from './runs';

export type JsonNode = any;

export interface JsonObject {}

export interface NamedRowSeries {
  avg: Array<number | string | null>;
  counts: Array<number | string>;
  first: Array<number | string | null>;
  key: string | null;
  last: Array<number | string | null>;
  max: Array<number | string | null>;
  min: Array<number | string | null>;
  sum: Array<number | string | null>;
  total: number | string;
}

export interface PortalUploadResponse {
  fileCount: number | string;
  runId: string;
  totalBytes: number | string;
  workflowId: string;
}

export interface PortalUploadStatus {
  available: boolean;
  maxFiles: number | string;
  maxUploadBytes: number | string;
  reason: string | null;
}

export interface Revision {
  agentId: string | null;
  config: JsonObject;
  eTag: string;
  hash: string | null;
  revision: number | string;
  source: string;
  updatedAt: string;
  updatedBy: string;
  warnings: Array<string>;
  workflowId: string;
}

export interface Workflow {
  dataset: null | JsonObject;
  description: string | null;
  id: string;
  latestRevision: number | string;
  dedupe: null | Dedupe;
  /** "api" or "db" when it reads a source, else it reads archives. */
  source?: string | null;
  thresholds: null | JsonObject;
  updatedAt: string;
}

/** The stored position and the read lease of a workflow that reads an API or a database. */
export interface SourceReadState {
  cursor?: string | null;
  cursorAgentId?: string | null;
  leaseAgentId?: string | null;
  leaseRunId?: string | null;
  savedAt?: string | null;
}

export interface WorkflowGroup {
  name: string;
  workflows: Array<string>;
}

export interface WorkflowGroups {
  eTag: string;
  groups: Array<WorkflowGroup>;
}
