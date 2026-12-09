// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { Dataset, personalFields, sourceLabel } from '../core/dataset';

/**
 * What "Break down by" can be. Sources, categories, rules, outcomes and a dataset's dimensions are all the same
 * question ("where is it?"), so one selector offers them, built from the workflows in view.
 */
export type LensKind = 'source' | 'category' | 'rule' | 'outcome' | 'dimension';

export interface LensOption {
  /** Stable id for the URL: `source`, `category`, `rule`, `outcome` or `dim:<field>`. */
  id: string;
  kind: LensKind;
  label: string;
  /** The dataset field, for a dimension. */
  field?: string;
  /** How many of the workflows in view have it ("2 of 4"); undefined when all do. */
  inCount?: { have: number; of: number };
}

export interface LensInput {
  datasets: readonly Dataset[];
  /** Some workflow in view has rules (flows). */
  hasRules: boolean;
  /** Some workflow in view counts categories. */
  hasCategories: boolean;
  /** Every workflow in view holds events over time (sources and categories are counted per day). */
  hasEvents: boolean;
}

export const SOURCE_LENS = 'source';

/** The lens ids a URL may carry; anything else is ignored. */
export function parseLens(
  raw: string | undefined,
  options: readonly LensOption[],
): LensOption | undefined {
  return raw ? options.find((o) => o.id === raw) : undefined;
}

export function dimensionLensId(field: string): string {
  return `dim:${field}`;
}

/**
 * The lenses for the workflows in view, the first being the default: source first for events, otherwise the first
 * dimension. Personal fields are never offered, as everywhere else.
 */
export function lensOptions(input: LensInput): LensOption[] {
  const { datasets } = input;
  const out: LensOption[] = [];
  if (input.hasEvents) out.push({ id: SOURCE_LENS, kind: 'source', label: sourceLabel(datasets) });
  if (input.hasRules) {
    out.push({ id: 'rule', kind: 'rule', label: 'Rule' });
    out.push({ id: 'outcome', kind: 'outcome', label: 'Outcome' });
  }
  if (input.hasCategories) out.push({ id: 'category', kind: 'category', label: 'Category' });

  const personal = personalFields(datasets);
  const have = new Map<string, number>();
  const label = new Map<string, string>();
  for (const d of datasets)
    for (const [field, role] of Object.entries(d.fields)) {
      if (role !== 'dimension' || personal.has(field)) continue;
      have.set(field, (have.get(field) ?? 0) + 1);
      if (!label.has(field)) label.set(field, d.fieldMeta[field]?.label ?? field);
    }
  const dims = [...have.entries()].sort(([a], [b]) => a.localeCompare(b));
  for (const [field, n] of dims)
    out.push({
      id: dimensionLensId(field),
      kind: 'dimension',
      label: label.get(field) ?? field,
      field,
      inCount: n < datasets.length ? { have: n, of: datasets.length } : undefined,
    });
  return out;
}
