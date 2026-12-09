// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { Condition, encodeWhere } from '../filters/global-filter';
import type { Outcome, RulePick } from '../graphs/rules';
import { dimensionLensId, SOURCE_LENS } from './lens';
import type { Pick } from './scope';

export type DrillMetric = 'events' | 'outcomes' | 'duration';

export interface DrillScope {
  workflows: readonly string[];
  source?: string;
  category?: { name: string; value?: string };
  rule?: RulePick;
  outcome?: Outcome;
  where: readonly Condition[];
  zoomedText?: string | null;
  preset?: string;
  search?: string;
}

export interface ScopeChip {
  id: string;
  kind: 'workflow' | 'source' | 'category' | 'rule' | 'outcome' | 'condition' | 'zoom' | 'search';
  label: string;
  mono?: boolean;
  /** Query-param patch applied when the chip's ✕ is clicked. */
  removeParams: Record<string, string | null>;
}

/** Resolves the active trend metric from the URL's `view` and `measure` parameters. */
export function parseDrillMetric(
  view: string | undefined,
  measure: string | undefined,
): DrillMetric {
  if (view === 'flows') return measure === 'duration' ? 'duration' : 'outcomes';
  return 'events';
}

/** Query-param patch to switch the trend panel's metric. */
export function metricParams(metric: DrillMetric): Record<string, string | null> {
  if (metric === 'events') {
    return { view: null, rule: null, outcome: null, measure: null, row: null, tab: null };
  }
  return {
    view: 'flows',
    measure: metric === 'duration' ? 'duration' : null,
    row: null,
    tab: null,
  };
}

/** Turns the active drill scope into ordered `Pick`s (drill/scope.ts) for budget and serialization. */
export function scopeToPicks(s: DrillScope): Pick[] {
  const picks: Pick[] = [];
  if (s.source) picks.push({ lens: SOURCE_LENS, value: s.source });
  if (s.rule) picks.push({ lens: 'rule', value: s.rule.name });
  if (s.outcome) picks.push({ lens: 'outcome', value: s.outcome });
  if (s.category?.value) picks.push({ lens: 'category', value: `${s.category.name}:${s.category.value}` });
  for (const c of s.where) {
    const val = c.values?.join(', ') ?? `${c.min ?? ''}..${c.max ?? ''}`;
    if (val) picks.push({ lens: dimensionLensId(c.field), value: val });
  }
  return picks;
}

/**
 * Removable scope chips shown under the filter bar: every narrowed dimension of the drill
 * (source, rule, outcome, category, drilled conditions, zoomed time, search) can be cleared
 * individually without resetting the rest of the view.
 */
export function scopeChips(s: DrillScope): ScopeChip[] {
  const out: ScopeChip[] = [];

  if (s.source) {
    out.push({
      id: `source:${s.source}`,
      kind: 'source',
      label: s.source,
      mono: true,
      removeParams: { t: null, row: null },
    });
  }

  if (s.rule) {
    out.push({
      id: `rule:${s.rule.workflow}:${s.rule.name}`,
      kind: 'rule',
      label: `rule: ${s.rule.name}`,
      mono: true,
      removeParams: { rule: null, outcome: null, row: null, tab: null },
    });
  }

  if (s.outcome) {
    out.push({
      id: `outcome:${s.outcome}`,
      kind: 'outcome',
      label: `outcome: ${s.outcome}`,
      removeParams: { outcome: null, row: null },
    });
  }

  if (s.category) {
    out.push({
      id: `cat:${s.category.name}:${s.category.value ?? ''}`,
      kind: 'category',
      label: s.category.value ? `${s.category.name}: ${s.category.value}` : s.category.name,
      removeParams: { cat: null, row: null },
    });
  }

  for (const c of s.where) {
    const rest = s.where.filter((x) => x.field !== c.field);
    const val = c.values?.length
      ? c.values.join(', ')
      : c.min !== undefined && c.max !== undefined
        ? `${c.min}–${c.max}`
        : c.min !== undefined
          ? `≥ ${c.min}`
          : `≤ ${c.max}`;
    out.push({
      id: `where:${c.field}`,
      kind: 'condition',
      label: `${c.field} = ${val}`,
      removeParams: { where: encodeWhere(rest) ?? null, row: null },
    });
  }

  if (s.zoomedText) {
    out.push({
      id: 'zoom',
      kind: 'zoom',
      label: s.zoomedText,
      removeParams: {
        range: !s.preset || s.preset === '30d' ? null : s.preset,
        from: null,
        to: null,
        row: null,
      },
    });
  }

  if (s.search?.trim()) {
    out.push({
      id: 'search',
      kind: 'search',
      label: `“${s.search.trim()}”`,
      removeParams: { q: null, row: null },
    });
  }

  return out;
}
