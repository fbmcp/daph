// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The portal's own records types. Repositories answer in these, so the compiler checks the backends' shapes against them
// there: a change shows up as a type error in data/ and not as a surprise in a view.

import type { JsonObject, NamedRowSeries } from './workflows';

export interface Row {
  archive: string;
  attrs: JsonObject;
  backupDir: string;
  configHash: string;
  cycleId: string;
  eventDate: string | null;
  eventTime: string | null;
  eventTs: number | string | null;
  file: string;
  id: number | string;
  innerArchive: string;
  instance: string;
  line: number | string;
  masked: Array<string>;
  raw: string;
  receivedAt: string;
  rule: string;
  runId: string;
  terminal: string;
  ts: string | null;
  workflow: string;
  workflowRevision: number | string | null;
}

export interface RowAttr {
  attr: string;
  count: number | string;
  max: number | string;
  min: number | string;
}

export interface RowPage {
  items: Array<Row>;
  page: number | string;
  pageSize: number | string;
  total: number | string;
}

export interface RowSeries {
  avg: Array<number | string | null>;
  bucketSeconds: number | string;
  buckets: number | string;
  counts: Array<number | string>;
  first: Array<number | string | null>;
  last: Array<number | string | null>;
  max: Array<number | string | null>;
  min: Array<number | string | null>;
  series?: Array<NamedRowSeries> | null;
  start: string;
  sum: Array<number | string | null>;
  total: number | string;
}
