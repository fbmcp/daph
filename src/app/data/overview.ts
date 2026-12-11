// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

/** One workflow of the Overview: the last 24 hours against its baseline days. */
export interface WorkflowOverview {
  workflow: string;
  last24h: number;
  days: { day: string; matched: number }[];
  terminals24h: { terminal: string; count: number }[];
  terminalBaseline: { terminal: string; count: number }[];
}

/** Matched rows of one workflow, UTC day and terminal; what the totals were not split by is null. */
export interface DayTotal {
  workflow: string | null;
  terminal: string | null;
  day: string | null;
  matched: number;
}
