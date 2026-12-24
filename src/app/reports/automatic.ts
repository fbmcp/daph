// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type {
  AutomaticReport,
  ReportCadence,
  ReportContent,
  ReportDocument,
  ReportSummary,
} from '../data/models/reports';
import { contentOf } from './report-blocks';

export const CADENCES: { id: ReportCadence; label: string; hint: string }[] = [
  { id: 'daily', label: 'Daily', hint: 'One full day, compared with the same day a week earlier' },
  { id: 'weekly', label: 'Weekly', hint: 'Monday to Sunday, compared with the week before' },
  { id: 'monthly', label: 'Monthly', hint: 'A calendar month, compared with the month before' },
];

/** The automatic reports of one workspace, newest period first. */
export interface AutomaticGroup {
  key: string;
  workspace: string;
  preset: string | null;
  reports: ReportSummary[];
}

export function automaticGroups(list: readonly ReportSummary[]): AutomaticGroup[] {
  const groups = new Map<string, AutomaticGroup>();
  for (const r of list) {
    if (!r.automatic) continue;
    const key = `${r.preset}/${r.automatic.workspace}`;
    const g = groups.get(key) ?? {
      key,
      workspace: r.automatic.workspace,
      preset: r.preset,
      reports: [],
    };
    g.reports.push(r);
    groups.set(key, g);
  }
  // By the end of the period: a month that just ended comes before the weeks inside it.
  for (const g of groups.values())
    g.reports.sort((a, b) => (b.to ?? '').localeCompare(a.to ?? '') || a.id.localeCompare(b.id));
  return [...groups.values()].sort((a, b) => a.workspace.localeCompare(b.workspace));
}

/** The newest automatic report of a workspace, or null. */
export function latestAutomatic(
  list: readonly ReportSummary[],
  preset: string,
  workspace: string,
): ReportSummary | null {
  return (
    automaticGroups(list).find((g) => g.preset === preset && g.workspace === workspace)
      ?.reports[0] ?? null
  );
}

/** One line about the AI summary, or null when there is nothing to say: it is there, or nobody asked for it. */
export function aiLine(a: AutomaticReport): string | null {
  switch (a.ai) {
    case 'pending':
      return 'The AI summary is being written. It appears here by itself.';
    case 'off':
    case 'failed':
      return `Made without an AI summary. ${a.aiNote ?? ''}`.trim();
    default:
      return null;
  }
}

/** A user's own copy of a report, to change: a private draft with the same blocks and numbers. */
export function copyOf(r: ReportDocument): ReportContent {
  return {
    ...contentOf(r),
    title: `${r.title.slice(0, 113)} (copy)`,
    status: 'draft',
    visibility: 'private',
  };
}
