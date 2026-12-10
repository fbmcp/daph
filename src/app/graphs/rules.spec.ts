// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { RowDto, RuleDto, RuleTotalDto } from '../api/generated/models';
import {
  compareFailures,
  compareP95,
  dailyOutcomeChart,
  durationData,
  formatDuration,
  isOutcome,
  parseRule,
  ruleCards,
  ruleParam,
  ruleRows,
  ruleTimeline,
  stepNames,
  summarizeRuleRow,
  terminalRanks,
} from './rules';
import { DAY } from './view';

const none = { count: 0, min: null, avg: null, max: null, p50: null, p95: null, p99: null };

function total(t: Partial<RuleTotalDto>): RuleTotalDto {
  return {
    rule: 'payment',
    workflow: null,
    day: null,
    terminal: null,
    outcome: null,
    count: 0,
    runs: 1,
    durations: none,
    firstTs: null,
    lastTs: null,
    ...t,
  };
}

const payment: RuleDto = {
  workflow: 'monitoring',
  name: 'payment',
  kind: 'sequence',
  description: null,
  within: '5m',
  steps: [
    { name: 'start', mode: 'required' },
    { name: 'auth', mode: 'expected' },
    { name: 'error', mode: 'forbidden' },
    { name: 'end', mode: 'required' },
  ],
  inConfig: true,
  hasResults: true,
};

function row(attrs: Record<string, string>): RowDto {
  return {
    id: 1,
    masked: [],
    receivedAt: '2026-12-01T10:00:02Z',
    runId: 'r1',
    instance: 'w1',
    cycleId: 'C1',
    backupDir: '/b',
    workflow: 'monitoring',
    workflowRevision: 1,
    configHash: 'sha256:abc',
    terminal: 'T-1',
    archive: 'a.zip',
    innerArchive: '',
    file: 'monitoring.log',
    line: 10,
    raw: 'PAYMENT START',
    ts: '2026-12-01T10:00:00Z',
    eventTs: null,
    eventDate: null,
    eventTime: null,
    rule: 'payment',
    attrs,
  };
}

describe('parseRule', () => {
  it('splits at the last colon, as workflow ids may hold one', () => {
    expect(parseRule('monitoring:payment')).toEqual({ workflow: 'monitoring', name: 'payment' });
    expect(parseRule('team:monitoring:card-read')).toEqual({ workflow: 'team:monitoring', name: 'card-read' });
    expect(ruleParam({ workflow: 'monitoring', name: 'payment' })).toBe('monitoring:payment');
  });

  it('refuses a missing workflow or an invalid name', () => {
    expect(parseRule(undefined)).toBeUndefined();
    expect(parseRule('payment')).toBeUndefined();
    expect(parseRule(':payment')).toBeUndefined();
    expect(parseRule('monitoring:Pay ment')).toBeUndefined();
  });
});

describe('isOutcome', () => {
  it('knows the four outcomes', () => {
    expect(isOutcome('failed')).toBe(true);
    expect(isOutcome('count')).toBe(false);
    expect(isOutcome(undefined)).toBe(false);
  });
});

describe('formatDuration', () => {
  it('reads like a person would say it', () => {
    expect(formatDuration(850)).toBe('850 ms');
    expect(formatDuration(1250)).toBe('1.25 s');
    expect(formatDuration(12_340)).toBe('12.3 s');
    expect(formatDuration(125_000)).toBe('2 min 5 s');
    expect(formatDuration(3_780_000)).toBe('1 h 3 min');
    expect(formatDuration(null)).toBe('—');
    expect(formatDuration('2000')).toBe('2 s');
  });
});

describe('ruleCards', () => {
  it('adds outcomes up per rule, with shares and durations', () => {
    const perRule = [total({ count: 10, durations: { ...none, count: 9, p95: 4000 } })];
    const perOutcome = [
      total({ outcome: 'completed', count: 8 }),
      total({ outcome: 'failed', count: 1 }),
      total({ outcome: 'timeout', count: 1 }),
    ];
    const [c] = ruleCards([payment], perRule, perOutcome);
    expect(c.count).toBe(10);
    expect(c.completedShare).toBe(0.8);
    expect(c.outcomes.map((o) => o.count)).toEqual([8, 1, 1, 0]);
    expect(c.durations?.p95).toBe(4000);
  });

  it('gives a rule without instances a zero count and no shares', () => {
    const [c] = ruleCards([payment], [], []);
    expect(c.count).toBe(0);
    expect(c.completedShare).toBeNull();
    expect(c.durations).toBeNull();
  });
});

describe('dailyOutcomeChart', () => {
  it('puts each day and outcome in its bar, leaving out outcomes with none', () => {
    const from = 20 * DAY;
    const c = dailyOutcomeChart(
      [
        total({ day: '1970-01-21', outcome: 'completed', count: 5 }),
        total({ day: '1970-01-22', outcome: 'failed', count: 2 }),
      ],
      { from, to: from + 3 * DAY },
    );
    expect(c.x.length).toBe(3);
    expect(c.series.map((s) => s.label)).toEqual(['completed', 'failed']);
    expect([...c.series[0].counts]).toEqual([5, 0, 0]);
    expect([...c.series[1].counts]).toEqual([0, 2, 0]);
    expect(c.series[1].colorToken).toBe('--danger');
  });
});

describe('durationData', () => {
  it('leaves buckets without a timed instance as gaps', () => {
    const d = durationData({
      start: '1970-01-01T00:00:00Z',
      bucketSeconds: 60,
      buckets: 2,
      points: [{ count: 3, min: 10, avg: 20, max: 40, p50: 18, p95: 38, p99: 40 }, none],
    });
    expect([...d.x]).toEqual([0, 60]);
    expect(d.p50[0]).toBe(18);
    expect(Number.isNaN(d.p50[1])).toBe(true);
    expect(d.count[1]).toBe(0);
  });
});

describe('terminalRanks', () => {
  const perTerminal = [
    total({ terminal: 'T-1', count: 10, durations: { ...none, count: 10, p95: 900 } }),
    total({ terminal: 'T-2', count: 5, durations: { ...none, count: 5, p95: 3000 } }),
    total({ terminal: 'T-3', count: 2 }),
  ];
  const perOutcome = [
    total({ terminal: 'T-1', outcome: 'failed', count: 4 }),
    total({ terminal: 'T-3', outcome: 'failed', count: 1 }),
  ];

  it('ranks the slowest by p95, leaving out terminals with no timed instance', () => {
    expect(terminalRanks(perTerminal, perOutcome, false).map((r) => r.terminal)).toEqual([
      'T-2',
      'T-1',
    ]);
  });

  it('ranks by failed instances, leaving out terminals with none', () => {
    const list = terminalRanks(perTerminal, perOutcome, true);
    expect(list.map((r) => [r.terminal, r.failed])).toEqual([
      ['T-1', 4],
      ['T-3', 1],
    ]);
  });
});

describe('rule rows', () => {
  const failed = row({
    outcome: 'failed',
    failed_step: 'error',
    duration_ms: '6000',
    start_ms: '0',
    start_file: 'monitoring.log',
    start_line: '10',
    start_raw: 'PAYMENT START',
    auth_ms: '2500',
    error_ms: '4000',
    end_ms: '6000',
    start_amount: '40',
  });

  it('summarizes the outcome, duration, failed step and captures', () => {
    const s = summarizeRuleRow(failed, payment);
    expect(s.outcome).toBe('failed');
    expect(s.kind).toBe('error');
    expect(s.duration).toBe('6 s');
    expect(s.failedStep).toBe('error');
    expect(s.captures).toEqual([{ key: 'start_amount', value: '40' }]);
  });

  it('orders the steps by config, else by time', () => {
    expect(stepNames(failed, payment)).toEqual(['start', 'auth', 'error', 'end']);
    expect(stepNames(row({ b_ms: '5', a_ms: '9', duration_ms: '9' }))).toEqual(['b', 'a']);
  });

  it('builds the timeline with gaps, missing steps and the failed step', () => {
    const steps = ruleTimeline(
      row({ outcome: 'failed', failed_step: 'auth', start_ms: '0', end_ms: '3000' }),
      payment,
    );
    expect(steps.map((s) => [s.name, s.ms, s.gap, s.failed])).toEqual([
      ['start', 0, null, false],
      ['auth', null, null, true],
      ['error', null, null, false],
      ['end', 3000, 3000, false],
    ]);
    expect(steps[1].mode).toBe('expected');
  });
});

/** A card of `payment` (or another rule) with these outcome counts and this p95. */
function card(o: {
  completed?: number;
  failed?: number;
  timeout?: number;
  p95?: number;
  name?: string;
}) {
  const rule = { ...payment, name: o.name ?? 'payment' };
  const n = (o.completed ?? 0) + (o.failed ?? 0) + (o.timeout ?? 0);
  const durations = o.p95 === undefined ? none : { ...none, count: n, p95: o.p95 };
  const perRule = [total({ rule: rule.name, count: n, durations })];
  const perOutcome = (['completed', 'failed', 'timeout'] as const).map((outcome) =>
    total({ rule: rule.name, outcome, count: o[outcome] ?? 0 }),
  );
  return ruleCards([rule], perRule, perOutcome)[0];
}

describe('rule comparisons', () => {
  it('compares the share of failed or timed out flows, red only past the thresholds', () => {
    const before = card({ completed: 950, failed: 30, timeout: 20 });
    const worse = compareFailures(card({ completed: 850, failed: 100, timeout: 50 }), before);
    expect(worse).toMatchObject({ label: '3.0×', tone: 'up' });
    // Twice the share, but only 4 such flows: grey.
    const few = compareFailures(
      card({ completed: 96, failed: 4 }),
      card({ completed: 98, failed: 2 }),
    );
    expect(few).toMatchObject({ label: '2.0×', tone: 'none' });
    expect(compareFailures(card({ completed: 10 }), undefined)).toBeNull();
    expect(
      compareFailures(card({ completed: 70, failed: 30 }), card({ completed: 100 })),
    ).toMatchObject({
      label: 'new',
      tone: 'up',
    });
  });

  it('compares the p95, red at 1.5× with enough timed flows', () => {
    expect(
      compareP95(card({ completed: 100, p95: 3000 }), card({ completed: 100, p95: 1000 })),
    ).toMatchObject({
      label: '3.0×',
      tone: 'up',
    });
    expect(
      compareP95(card({ completed: 100, p95: 1200 }), card({ completed: 100, p95: 1000 }))?.tone,
    ).toBe('none');
    expect(compareP95(card({ completed: 100 }), card({ completed: 100, p95: 1000 }))).toBeNull();
  });

  it('lists the rules that got worse first, then the busiest', () => {
    const now = [
      card({ name: 'big', completed: 5000, p95: 1000 }),
      card({ name: 'slow', completed: 100, p95: 4000 }),
      card({ name: 'small', completed: 50, p95: 1000 }),
    ];
    const before = [
      card({ name: 'big', completed: 5000, p95: 1000 }),
      card({ name: 'slow', completed: 100, p95: 1000 }),
      card({ name: 'small', completed: 50, p95: 1000 }),
    ];
    const rows = ruleRows(now, before);
    expect(rows.map((r) => r.card.rule.name)).toEqual(['slow', 'big', 'small']);
    expect(rows[0].score).toBe(4);
    expect(ruleRows(now, null).every((r) => r.fails === null && r.score === 0)).toBe(true);
  });
});
