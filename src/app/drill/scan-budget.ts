// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { DAILY_FROM } from '../graphs/view';
import { LensKind } from './lens';

/**
 * fbmcp-c answers from cheap aggregates (summaries, histograms, rollups) until a question needs a raw scan of the
 * segments: attribute filters, two dimensions, a time bucket on a dimension. The broader the scope, the cheaper the
 * answer must be, so a scan only runs once the scope is narrow. This decides which endpoint a breakdown may use, or
 * says why none (docs/performance/aggregates-only.md).
 */
export type Engine =
  /** `summaries/totals`, per UTC day and source (3 days or more). */
  | 'summaries'
  /** `rows/histogram` by source (under 3 days). */
  | 'histogram'
  /** `categories` and `categories/totals`. */
  | 'categories'
  /** `rules/totals` and friends. */
  | 'rules'
  /** `POST /query`, answered from the per-run rollups: one workflow, one dimension, no filters. */
  | 'query-rollup'
  /** `POST /query`, a scan of the segments. */
  | 'query-scan';

export interface BudgetScope {
  /** How many workflows are in view; 0 means all of them. */
  workflows: number;
  rangeSeconds: number;
  /** A source is picked. */
  source: boolean;
  /** Attribute conditions on the scope: a dimension value picked, a global-filter condition. */
  filters: number;
  lens: LensKind;
  /** A second dimension is asked for. */
  second: boolean;
}

/** A scan may run on a range this short, or once a source is picked. */
export const SCAN_MAX_RANGE = 7 * 86_400;

export type Plan = { ok: true; engine: Engine } | { ok: false; reason: string };

const refuse = (reason: string): Plan => ({ ok: false, reason });
const use = (engine: Engine): Plan => ({ ok: true, engine });

export function planBreakdown(s: BudgetScope): Plan {
  const daily = s.rangeSeconds >= DAILY_FROM;
  const narrow = s.rangeSeconds <= SCAN_MAX_RANGE || s.source;
  const needsScan = s.filters > 0 || s.second;

  if (s.lens === 'rule' || s.lens === 'outcome') {
    if (needsScan)
      return refuse('Flows cannot be narrowed by a value. Remove the value, or open the records.');
    return use('rules');
  }

  if (s.lens === 'dimension') {
    if (s.workflows !== 1) return refuse('Pick one workflow to break down by this field.');
    if (!needsScan) return use('query-rollup');
    return narrow
      ? use('query-scan')
      : refuse('Narrow the time to 7 days or pick a source to break down further.');
  }

  if (s.lens === 'category') {
    if (needsScan)
      return refuse(
        'Categories cannot be narrowed by a value. Remove the value, or open the records.',
      );
    return use('categories');
  }

  // Source.
  if (!needsScan) return use(daily ? 'summaries' : 'histogram');
  if (s.workflows !== 1) return refuse('Pick one workflow to narrow by a value.');
  return narrow
    ? use('query-scan')
    : refuse('Narrow the time to 7 days or pick a source to narrow by a value.');
}
