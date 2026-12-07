// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { SummaryTotalDto } from '../api/generated/models';

/**
 * Summary totals of several workflows, asked one workflow at a time (fbmcp-c's summaries filter by one workflow),
 * added up per group: the same workflow (when grouped by it), terminal and day. Runs are added too, so a run that
 * covered two of the workflows counts twice; matches are exact.
 */
export function mergeTotals(lists: readonly (readonly SummaryTotalDto[])[]): SummaryTotalDto[] {
  const out = new Map<string, SummaryTotalDto>();
  for (const list of lists) {
    for (const r of list) {
      const key = JSON.stringify([r.workflow, r.terminal, r.day]);
      const seen = out.get(key);
      if (!seen) {
        out.set(key, { ...r, matched: Number(r.matched), runs: Number(r.runs) });
        continue;
      }
      seen.matched = Number(seen.matched) + Number(r.matched);
      seen.runs = Number(seen.runs) + Number(r.runs);
      seen.firstTs = earliest(seen.firstTs, r.firstTs);
      seen.lastTs = latest(seen.lastTs, r.lastTs);
    }
  }
  return [...out.values()];
}

function earliest(a: string | null, b: string | null): string | null {
  if (!a || !b) return a ?? b;
  return Date.parse(a) <= Date.parse(b) ? a : b;
}

function latest(a: string | null, b: string | null): string | null {
  if (!a || !b) return a ?? b;
  return Date.parse(a) >= Date.parse(b) ? a : b;
}
