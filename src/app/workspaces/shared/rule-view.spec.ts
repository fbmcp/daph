// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import type { Rule, RuleGroup, RuleResult } from '../../data/models/rules';
import { groupRows, isShown, lanes, ruleAnswer, ruleFilters } from './rule-view';

const HOUR = 3_600_000;

const rule = (display: object, more: object = {}): Rule =>
  ({
    name: 'r',
    workflow: 'w',
    condition: null,
    hasResults: true,
    filterFields: ['site'],
    display: {
      question: 'Q?',
      caseOne: 'outage',
      caseMany: 'outages',
      caseIsProblem: true,
      layout: 'periods',
      show: 'always',
      splitBy: 'site',
      impact: null,
      minLengthMs: null,
      outcomes: { completed: { label: 'Outage', tone: 'bad', hide: false } },
      ...display,
    },
    ...more,
  }) as unknown as Rule;

const group = (more: object): RuleGroup =>
  ({
    key: null,
    cases: 0,
    outcomes: {},
    totalMs: 0,
    badMs: 0,
    medianMs: null,
    maxMs: null,
    caseBuckets: null,
    watchedBuckets: null,
    watchedMs: null,
    impact: null,
    ...more,
  }) as RuleGroup;

const result = (total: object, more: object = {}): RuleResult => ({
  from: '2025-01-01T00:00:00Z',
  to: '2025-01-11T00:00:00Z',
  groupCount: 0,
  groups: [],
  items: [],
  trend: [],
  trendBucket: 'day',
  total: group(total),
  ...more,
});

const repeats = rule({
  caseOne: 'incident',
  caseMany: 'incidents',
  layout: 'groups',
  outcomes: {
    completed: { label: 'Repeated', tone: 'bad', hide: false },
    timeout: { label: 'Did not repeat', tone: 'good', hide: false },
    open: { label: 'Too early to tell', tone: 'neutral', hide: false },
  },
});

describe('rule view', () => {
  it('says how much time was lost, and its share of the time watched', () => {
    const r = result({
      cases: 12,
      totalMs: 24 * HOUR,
      badMs: 24 * HOUR,
      watchedMs: 240 * HOUR,
    });
    expect(ruleAnswer(rule({}), r)).toBe('12 outages, 24 h in total (10% of the time).');
  });

  it('leads with the bad result and says apart what is too early to tell', () => {
    const r = result({ cases: 301, outcomes: { completed: 26, timeout: 244, open: 31 } });
    expect(ruleAnswer(repeats, r)).toBe(
      'Of 301 incidents: 26 repeated (8.6%). Too early to tell: 31.',
    );
  });

  it('gives no share of a handful', () => {
    const r = result({ cases: 6, outcomes: { completed: 2, timeout: 4 } });
    expect(ruleAnswer(repeats, r)).toBe('Of 6 incidents: 2 repeated.');
    const rows = groupRows(
      repeats.display,
      result({}, { groups: [group({ key: 'A', cases: 6, outcomes: { completed: 2 } })] }),
    );
    expect(rows[0].text).toBe('2 of 6');
  });

  it('tells no cases apart from never evaluated', () => {
    expect(ruleAnswer(rule({}), result({}))).toBe('No outages in this period.');
    expect(ruleAnswer(rule({}, { hasResults: false }), result({}))).toMatch(/^No results yet/);
  });

  it('draws a case where it happened, cut at the edges of the period', () => {
    const r = result(
      {},
      {
        groups: [group({ key: 'A', totalMs: HOUR })],
        items: [
          {
            group: 'A',
            outcome: 'completed',
            start: '2024-12-31T00:00:00Z',
            end: '2025-01-02T00:00:00Z',
            buckets: null,
            durationMs: 48 * HOUR,
          },
        ],
      },
    );
    expect(lanes(rule({}), r, 5)[0].marks[0]).toMatchObject({ left: 0, width: 10 });
  });

  it('hides a rule that never shows, or that has nothing wrong', () => {
    const fine = result({ cases: 3, outcomes: { timeout: 3 } });
    expect(isShown({ ...repeats.display, show: 'never' }, fine)).toBe(false);
    expect(isShown({ ...repeats.display, show: 'problems' }, fine)).toBe(false);
    expect(isShown(repeats.display, fine)).toBe(true);
  });

  it('names the filters a rule cannot follow', () => {
    const filters = [
      { field: 'site', op: 'eq' as const, value: 'A' },
      { field: 'channel', op: 'eq' as const, value: 'web' },
    ];
    expect(ruleFilters(rule({}), filters, null)).toMatchObject({
      apply: [filters[0]],
      ignored: ['channel'],
    });
  });
});
