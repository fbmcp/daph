// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// A user's report: headings, text, charts, tables and KPI rows, exported as DOCX or PDF.

import type { DashboardVisibility, TileSpec } from '../dashboard-types';

export type ReportBlockType = 'heading' | 'text' | 'chart' | 'table' | 'kpis' | 'pageBreak';

export interface ReportKpi {
  label: string;
  value: string;
  note?: string | null;
}

/** The numbers of a chart as they were drawn when the report was finalised: a small table, ready to export. */
export interface ChartSnapshot {
  /** How the export draws it: one number, bars, lines (one per series) or a table. */
  shape: 'number' | 'bars' | 'lines' | 'table';
  /** Category or time labels, one per point. */
  labels: string[];
  series: { name: string; values: (number | null)[] }[];
  /** For a number: the value and how it compares. */
  value?: number | null;
  compare?: string | null;
  /** When the numbers were read. */
  at: string;
}

export interface ReportBlock {
  id: string;
  type: ReportBlockType;
  /** Heading or paragraph text (**bold** allowed), or a chart's caption. */
  text?: string | null;
  level?: 1 | 2 | 3 | null;
  title?: string | null;
  spec?: TileSpec | null;
  snapshot?: ChartSnapshot | null;
  columns?: string[] | null;
  rows?: string[][] | null;
  kpis?: ReportKpi[] | null;
  /** Written by the assistant. */
  ai?: boolean | null;
  /** For assistant text: the data reads behind its numbers. */
  sources?: string[] | null;
  /** For assistant text: the numbers were read again since, so it may no longer match them. */
  stale?: boolean | null;
}

export type ReportStatus = 'draft' | 'final';

export interface ReportDocument {
  id: string;
  title: string;
  preset: string | null;
  range: string | null;
  from: string | null;
  to: string | null;
  blocks: ReportBlock[];
  status: ReportStatus;
  finalizedAt: string | null;
  visibility: DashboardVisibility;
  mine: boolean;
  ownerName: string;
  eTag: string;
  createdAt: string;
  updatedAt: string;
}

export interface ReportSummary {
  id: string;
  title: string;
  preset: string | null;
  status: ReportStatus;
  visibility: DashboardVisibility;
  mine: boolean;
  ownerName: string;
  blocks: number;
  updatedAt: string;
}

/** What a save sends: the whole report. */
export interface ReportContent {
  title: string;
  preset: string | null;
  range: string | null;
  from: string | null;
  to: string | null;
  blocks: ReportBlock[];
  status: ReportStatus;
  visibility: DashboardVisibility;
}
