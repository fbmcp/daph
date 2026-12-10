// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { datasetOf } from '../core/dataset';
import { DAY } from '../graphs/view';
import { BudgetScope, planBreakdown } from './scan-budget';

const site = datasetOf({
  dataset: {
    shape: 'records',
    fields: {
      site: 'dimension',
      sex: { role: 'dimension', label: 'Sex' },
      name: 'personal',
      pupil: 'personal',
      age: 'measure',
    },
  },
} as never);
const monitoring = datasetOf({
  dataset: { shape: 'events', fields: { branch: 'dimension' } },
} as never);

const scope = (over: Partial<BudgetScope> = {}): BudgetScope => ({
  workflows: 0,
  rangeSeconds: 30 * DAY,
  source: false,
  filters: 0,
  lens: 'source',
  second: false,
  ...over,
});

describe('planBreakdown', () => {
  it('uses summaries for sources over 3 days or more, the histogram under', () => {
    expect(planBreakdown(scope())).toEqual({ ok: true, engine: 'summaries' });
    expect(planBreakdown(scope({ rangeSeconds: DAY }))).toEqual({ ok: true, engine: 'histogram' });
  });

  it('uses the rollup for one dimension of one workflow with no filters', () => {
    expect(planBreakdown(scope({ lens: 'dimension', workflows: 1 }))).toEqual({
      ok: true,
      engine: 'query-rollup',
    });
  });

  it('asks for one workflow before breaking down by a dimension', () => {
    const p = planBreakdown(scope({ lens: 'dimension', workflows: 3 }));
    expect(p.ok).toBe(false);
  });

  it('scans only when the range is short or a source is picked', () => {
    const wide = scope({ lens: 'dimension', workflows: 1, filters: 1 });
    expect(planBreakdown(wide).ok).toBe(false);
    expect(planBreakdown({ ...wide, rangeSeconds: 7 * DAY })).toEqual({
      ok: true,
      engine: 'query-scan',
    });
    expect(planBreakdown({ ...wide, source: true })).toEqual({ ok: true, engine: 'query-scan' });
  });

  it('never scans an all-workflows or several-workflow scope', () => {
    expect(planBreakdown(scope({ filters: 1, rangeSeconds: DAY, workflows: 0 })).ok).toBe(false);
    expect(planBreakdown(scope({ filters: 1, rangeSeconds: DAY, workflows: 2 })).ok).toBe(false);
  });

  it('a second dimension is a scan', () => {
    const p = planBreakdown(
      scope({ lens: 'dimension', workflows: 1, second: true, rangeSeconds: 2 * DAY }),
    );
    expect(p).toEqual({ ok: true, engine: 'query-scan' });
  });

  it('rules and categories use their own aggregates and refuse value filters', () => {
    expect(planBreakdown(scope({ lens: 'rule' }))).toEqual({ ok: true, engine: 'rules' });
    expect(planBreakdown(scope({ lens: 'category' }))).toEqual({ ok: true, engine: 'categories' });
    expect(planBreakdown(scope({ lens: 'rule', filters: 1 })).ok).toBe(false);
    expect(planBreakdown(scope({ lens: 'category', filters: 1 })).ok).toBe(false);
  });
});
