// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { datasetOf } from '../core/dataset';
import { DAY } from '../graphs/view';
import { lensOptions, parseLens } from './lens';
import { addPick, decodePicks, encodePicks, removePick } from './scope';
import { BudgetScope, planBreakdown } from './scan-budget';
import { metricParams, parseDrillMetric, scopeChips, scopeToPicks } from './drill-state';
import { chooseDrillEndpoint } from './drill-source';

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
const monitoring = datasetOf({ dataset: { shape: 'events', fields: { branch: 'dimension' } } } as never);

describe('lensOptions', () => {
  it('offers source first for events, then rules, categories and dimensions', () => {
    const o = lensOptions({
      datasets: [monitoring],
      hasRules: true,
      hasCategories: true,
      hasEvents: true,
    });
    expect(o.map((x) => x.id)).toEqual(['source', 'rule', 'outcome', 'category', 'dim:branch']);
  });

  it('offers only dimensions for a records workflow, never personal fields', () => {
    const o = lensOptions({
      datasets: [site],
      hasRules: false,
      hasCategories: false,
      hasEvents: false,
    });
    expect(o.map((x) => x.id)).toEqual(['dim:sex', 'dim:site']);
    expect(o[0].label).toBe('Sex');
  });

  it('says how many workflows have a dimension that not all have', () => {
    const o = lensOptions({
      datasets: [site, monitoring],
      hasRules: false,
      hasCategories: false,
      hasEvents: false,
    });
    expect(o.find((x) => x.id === 'dim:site')?.inCount).toEqual({ have: 1, of: 2 });
  });

  it('ignores a lens id the workflows do not offer', () => {
    const o = lensOptions({
      datasets: [monitoring],
      hasRules: false,
      hasCategories: false,
      hasEvents: true,
    });
    expect(parseLens('dim:branch', o)?.field).toBe('branch');
    expect(parseLens('rule', o)).toBeUndefined();
    expect(parseLens(undefined, o)).toBeUndefined();
  });
});

describe('scope picks', () => {
  it('round-trips through the URL, including odd characters', () => {
    const picks = [
      { lens: 'source', value: 'T-007' },
      { lens: 'dim:site', value: 'A;B=C' },
    ];
    expect(decodePicks(encodePicks(picks))).toEqual(picks);
    expect(encodePicks([])).toBeUndefined();
  });

  it('drops malformed and repeated levels', () => {
    expect(decodePicks('noequals;source=T-1;source=T-2;=x;a=%E0')).toEqual([
      { lens: 'source', value: 'T-1' },
    ]);
  });

  it('picking a lens again replaces its value; going back drops what came after', () => {
    const base = [
      { lens: 'source', value: 'T-1' },
      { lens: 'dim:site', value: 'A' },
    ];
    expect(addPick(base, { lens: 'source', value: 'T-2' })[0].value).toBe('T-2');
    expect(removePick(base, 'source')).toEqual([]);
    expect(removePick(base, 'dim:site')).toEqual([base[0]]);
  });
});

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

describe('drill-state and drill-source', () => {
  it('parses and builds metric params for events, outcomes, and duration', () => {
    expect(parseDrillMetric(undefined, undefined)).toBe('events');
    expect(parseDrillMetric('flows', undefined)).toBe('outcomes');
    expect(parseDrillMetric('flows', 'duration')).toBe('duration');

    expect(metricParams('events')).toMatchObject({ view: null, rule: null, measure: null });
    expect(metricParams('outcomes')).toMatchObject({ view: 'flows', measure: null });
    expect(metricParams('duration')).toMatchObject({ view: 'flows', measure: 'duration' });
  });

  it('builds removable scope chips and picks for active drill levels', () => {
    const scopeInput = {
      workflows: ['monitoring-errors'],
      source: 'T-007',
      category: { name: 'level', value: 'ERROR' },
      where: [
        { field: 'branch', values: ['Harbor'] },
        { field: 'site', values: ['Northgate'] },
      ],
      zoomedText: '12–13 May',
      preset: '7d',
      search: 'timeout',
    };
    const chips = scopeChips(scopeInput);
    expect(chips.map((c) => c.kind)).toEqual([
      'source',
      'category',
      'condition',
      'condition',
      'zoom',
      'search',
    ]);
    expect(chips[0].removeParams).toEqual({ t: null, row: null });
    // Removing one condition keeps the other encoded in `where`.
    expect(chips[2].removeParams['where']).toContain('site');
    expect(chips[2].removeParams['where']).not.toContain('branch');
    expect(chips[4].removeParams).toEqual({ range: '7d', from: null, to: null, row: null });

    const picks = scopeToPicks(scopeInput);
    expect(picks.map((p) => p.lens)).toEqual(['source', 'category', 'dim:branch', 'dim:site']);
  });

  it('chooses drill endpoint: untimed datasets always allowed, timed wide 2D refused', () => {
    expect(
      chooseDrillEndpoint({
        untimed: true,
        workflows: 1,
        rangeSeconds: 30 * DAY,
        source: false,
        filters: 2,
        lens: 'dimension',
        second: true,
      }),
    ).toEqual({ ok: true, engine: 'query-rollup' });

    expect(
      chooseDrillEndpoint({
        untimed: false,
        workflows: 1,
        rangeSeconds: 30 * DAY,
        source: false,
        filters: 0,
        lens: 'dimension',
        second: true,
      }).ok,
    ).toBe(false);
  });
});
