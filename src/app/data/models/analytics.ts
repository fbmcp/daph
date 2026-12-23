// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The portal's own analytics types. Repositories answer in these, so the compiler checks the backends' shapes against them
// there: a change shows up as a type error in data/ and not as a surprise in a view.

export interface CategorySeries {
  day: string | null;
  matched: number | string;
  name: string;
  runs: number | string;
  value: string;
}

export interface CategoryTotal {
  firstTs: string | null;
  lastTs: string | null;
  matched: number | string;
  name: string;
  runs: number | string;
  value: string;
}

export interface CategoryTotalPage {
  items: Array<CategoryTotal>;
  page: number | string;
  pageSize: number | string;
  total: number | string;
}

export interface Join {
  cells?: Array<JoinCell> | null;
  cohort?: null | JoinCohort;
  columns: Array<JoinColumn>;
  groups?: Array<JoinGroup> | null;
  items: Array<JoinRow>;
  matched: number | string;
  overall?: null | JoinGroup;
  page: number | string;
  pageSize: number | string;
  subjectField: string;
  total: number | string;
  workflows: Array<JoinWorkflow>;
}

export interface JoinCell {
  stats: {
    [key: string]: JoinStats;
  };
  subjects: number | string;
  value: string | null;
  value2: string | null;
}

export interface JoinCohort {
  groups: Array<JoinCohortGroup>;
  subjects: number | string;
}

export interface JoinCohortGroup {
  subjects: number | string;
  value: string | null;
}

export interface JoinColumn {
  field: string;
  kind: string;
  name: string;
  workflow: string;
}

export interface JoinColumnRequest {
  field?: string | null;
  kind?: string | null;
  name?: string | null;
  workflow?: string | null;
}

export interface JoinGroup {
  stats: {
    [key: string]: JoinStats;
  };
  subjects: number | string;
  value: string | null;
}

export interface JoinRequest {
  columns?: Array<JoinColumnRequest> | null;
  desc?: boolean | null;
  from?: string | null;
  groupBy?: string | null;
  groupBy2?: string | null;
  page?: number | string | null;
  pageSize?: number | string | null;
  sort?: string | null;
  subject?: string | null;
  to?: string | null;
  top?: number | string | null;
  where?: Array<JoinWhereRequest> | null;
}

export interface JoinRow {
  subject: string;
  values: {};
}

export interface JoinStats {
  max: number | string;
  mean: number | string;
  median: number | string;
  min: number | string;
  n: number | string;
}

export interface JoinWhereRequest {
  column?: string | null;
  max?: number | string | null;
  min?: number | string | null;
  values?: Array<string> | null;
}

export interface JoinWorkflow {
  missing: number | string;
  subjects: number | string;
  workflow: string;
}

export interface MeasureDistribution {
  exact: boolean;
  invalid: number | string;
  max: number | string | null;
  mean: number | string | null;
  min: number | string | null;
  n: number | string;
  p10: number | string | null;
  p25: number | string | null;
  p50: number | string | null;
  p75: number | string | null;
  p90: number | string | null;
  points: Array<MeasurePoint>;
  sum: number | string;
}

export interface MeasurePoint {
  count: number | string;
  value: number | string;
}

export interface MeasureTotal {
  invalid: number | string;
  max: number | string | null;
  mean: number | string | null;
  min: number | string | null;
  n: number | string;
  p10: number | string | null;
  p50: number | string | null;
  p90: number | string | null;
  runs: number | string;
  sum: number | string;
  value: string;
}

export interface MeasureTotalPage {
  items: Array<MeasureTotal>;
  page: number | string;
  pageSize: number | string;
  total: number | string;
}

export interface MeasureAsOfItem {
  day: string;
  mean: number | string | null;
  n: number | string;
  sum: number | string;
  value: string;
}

export interface MeasuresAsOf {
  asOf: string;
  items: Array<MeasureAsOfItem>;
}

export interface ExportSide {
  at: string;
  rows: number | string;
  runId: string;
}

export interface MeasureChange {
  afterMean: number | string | null;
  afterN: number | string | null;
  beforeMean: number | string | null;
  beforeN: number | string | null;
  dimension: string;
  measure: string;
  score: number | string;
  value: string;
}

export interface MeasureChanges {
  current: ExportSide | null;
  items: Array<MeasureChange>;
  previous: ExportSide | null;
}

export interface QueryCohortGroup {
  count: number | string;
  value: string | null;
}

export interface QueryCohortResult {
  entities: number | string;
  groups: Array<QueryCohortGroup>;
}

export interface QueryFilter {
  field: string;
  max?: number | string | null;
  min?: number | string | null;
  op: string;
  value?: string | null;
  values?: Array<string> | null;
  workflow?: string | null;
}

export interface QueryGroupBy {
  bucket?: string | null;
  field: string;
  workflow?: string | null;
}

export interface QueryMetric {
  agg: string;
  alias?: string | null;
  field?: string | null;
}

export interface QueryRequest {
  desc?: boolean;
  filters?: Array<QueryFilter> | null;
  groupBy?: Array<QueryGroupBy> | null;
  metrics?: Array<QueryMetric> | null;
  page?: number | string;
  pageSize?: number | string;
  sortBy?: string | null;
  time?: null | QueryTime;
  top?: null | QueryTop;
  workflow: string;
  workflows?: Array<string> | null;
}

export interface QueryResponse {
  cohort?: null | QueryCohortResult;
  elapsedMs: number | string;
  engine: string;
  groupColumns: Array<string>;
  metricColumns: Array<string>;
  overall: {
    [key: string]: number | string | null;
  };
  page: number | string;
  pageSize: number | string;
  rows: Array<QueryResultRow>;
  totalGroups: number | string;
  totalRows: number | string;
}

export interface QueryResultRow {
  count: number | string;
  keys: Array<string>;
  values: {
    [key: string]: number | string | null;
  };
}

export interface QueryTime {
  bucket?: string | null;
  from?: string | null;
  to?: string | null;
}

export interface QueryTop {
  desc?: boolean;
  limit: number | string;
  metric: string;
}

export interface SummaryTotal {
  day: string | null;
  firstTs: string | null;
  lastTs: string | null;
  matched: number | string;
  runs: number | string;
  terminal: string | null;
  workflow: string | null;
}

/** What the totals of a set of workflows are asked with. */
export interface TotalsParams {
  RunId?: string;
  Terminal?: string;
  ConfigHash?: string;
  From?: string;
  To?: string;
  By?: string;
  Page?: number | string;
  PageSize?: number | string;
}
