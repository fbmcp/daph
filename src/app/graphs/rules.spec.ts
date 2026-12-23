// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { RowDto, RuleDto, RuleTotalDto } from '../api/generated/models';
import {
  dailyOutcomeChart,
  durationData,
  formatDuration,
  isOutcome,
  ruleTimeline,
  stepNames,
  summarizeRuleRow,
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
  condition: null,
  display: {
    caseIsProblem: false,
    caseMany: 'cases',
    caseOne: 'case',
    impact: null,
    layout: 'periods',
    minLengthMs: null,
    outcomes: {},
    question: 'Payment',
    show: 'always',
    splitBy: null,
  },
  filterFields: [],
  writesRows: false,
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
    expect(c.series.map((s) => s.label)).toEqual(['Ended', 'Broken off']);
    expect(dailyOutcomeChart([], { from: 0, to: 86_400 }).series).toEqual([]);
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
