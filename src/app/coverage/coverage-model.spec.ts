// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import type { AgentDto, OverviewWorkflowDto, SummaryTotalDto } from '../api/generated/models';
import {
  agentStorage,
  buildCoverage,
  coverageSummary,
  coverageText,
  dayNumber,
  dayString,
  failureRates,
  gapLabel,
  windowStart,
} from './coverage-model';

const TODAY = '2026-12-10';
const row = (terminal: string, day: string, runs = 1): SummaryTotalDto =>
  ({
    terminal,
    day,
    runs,
    matched: 0,
    workflow: null,
    firstTs: null,
    lastTs: null,
  }) as SummaryTotalDto;
/** Rows for a terminal on every day from `from` to `to`, minus `skip`. */
function days(terminal: string, from: string, to: string, skip: string[] = []): SummaryTotalDto[] {
  const out: SummaryTotalDto[] = [];
  for (let d = dayNumber(from); d <= dayNumber(to); d++)
    if (!skip.includes(dayString(d))) out.push(row(terminal, dayString(d)));
  return out;
}

describe('day helpers', () => {
  it('round-trip', () => {
    expect(dayString(dayNumber('2026-12-10'))).toBe('2026-12-10');
    expect(windowStart(TODAY, 30)).toBe('2026-11-10');
  });
});

describe('buildCoverage', () => {
  it('is ok for a source with every day', () => {
    const [r] = buildCoverage(days('T-001', '2026-11-10', '2026-12-09'), TODAY);
    expect(r.state).toBe('ok');
    expect(r.covered).toBe(30);
    expect(r.expected).toBe(30);
    expect(r.gaps).toEqual([]);
  });

  it('finds a gap in the middle', () => {
    const [r] = buildCoverage(
      days('T-009', '2026-11-10', '2026-12-09', ['2026-12-03', '2026-12-04', '2026-12-05']),
      TODAY,
    );
    expect(r.state).toBe('gaps');
    expect(r.missingDays).toBe(3);
    expect(r.gaps).toEqual([{ from: '2026-12-03', to: '2026-12-05', days: 3 }]);
    expect(gapLabel(r.gaps[0])).toBe('Dec 3 – Dec 5');
    expect(coverageText(r)).toBe('T-009: 3 days missing');
  });

  it('is stale when the data stopped', () => {
    const [r] = buildCoverage(days('T-022', '2026-11-10', '2026-12-06'), TODAY);
    expect(r.state).toBe('stale');
    expect(r.daysSince).toBe(3);
    expect(coverageText(r)).toBe('T-022: no data for 3 days');
  });

  it('treats a source one day behind as late, not missing', () => {
    const [r] = buildCoverage(days('T-003', '2026-11-10', '2026-12-08'), TODAY);
    expect(r.state).toBe('ok');
    expect(r.gaps).toEqual([]);
  });

  it('does not count a source before its first day', () => {
    const [r] = buildCoverage(days('T-050', '2026-12-01', '2026-12-09'), TODAY);
    expect(r.expected).toBe(9);
    expect(r.state).toBe('ok');
  });

  it('ignores today, rows without runs and days outside the window', () => {
    const rows = [
      ...days('T-001', '2026-12-08', '2026-12-09'),
      row('T-001', TODAY),
      row('T-002', '2026-12-09', 0),
      row('T-003', '2026-01-01'),
    ];
    const out = buildCoverage(rows, TODAY);
    expect(out.map((r) => r.terminal)).toEqual(['T-001']);
    expect(out[0].covered).toBe(2);
  });

  it('puts the worst first', () => {
    const rows = [
      ...days('T-001', '2026-11-10', '2026-12-09'),
      ...days('T-002', '2026-11-10', '2026-12-09', ['2026-12-01', '2026-12-02']),
      ...days('T-003', '2026-11-10', '2026-12-05'),
    ];
    expect(buildCoverage(rows, TODAY).map((r) => r.terminal)).toEqual(['T-003', 'T-002', 'T-001']);
  });
});

describe('coverageSummary', () => {
  it('counts states and the share of covered days', () => {
    const rows = buildCoverage(
      [
        ...days('T-001', '2026-12-05', '2026-12-09'),
        ...days('T-002', '2026-12-05', '2026-12-09', ['2026-12-07']),
      ],
      TODAY,
    );
    const s = coverageSummary(rows);
    expect(s).toMatchObject({ terminals: 2, ok: 1, gaps: 1, stale: 0 });
    expect(s.share).toBeCloseTo(9 / 10);
    expect(coverageSummary([]).share).toBe(1);
  });
});

describe('failureRates', () => {
  const win = (failed: number, completed: number) => ({ failed, completed });
  const wf = (name: string, now: [number, number], base: [number, number]) =>
    ({
      workflow: name,
      rules: [{ last24h: win(...now), baseline: win(...base) }],
    }) as unknown as OverviewWorkflowDto;
  it('divides failed by all that ran, worst first', () => {
    const out = failureRates([
      wf('a', [1, 99], [2, 98]),
      wf('b', [30, 70], [1, 99]),
      wf('c', [0, 0], [0, 0]),
    ]);
    expect(out.map((x) => x.workflow)).toEqual(['b', 'a', 'c']);
    expect(out[0].rate).toBeCloseTo(0.3);
    expect(out[0].baselineRate).toBeCloseTo(0.01);
    expect(out[2].rate).toBeNull();
  });
});

describe('agentStorage', () => {
  const agent = (native: unknown) =>
    ({ id: 'agent-1', displayName: null, native }) as unknown as AgentDto;
  it('reads what the agent reports, flat or under storage', () => {
    expect(
      agentStorage(agent({ retentionDays: 90, storageBytes: '2048', archives: 7 })),
    ).toMatchObject({
      retentionDays: 90,
      storageBytes: 2048,
      archives: 7,
    });
    expect(agentStorage(agent({ storage: { retentionDays: 30 } })).retentionDays).toBe(30);
  });
  it('is null when it says nothing', () => {
    expect(agentStorage(agent(null))).toMatchObject({
      name: 'agent-1',
      retentionDays: null,
      storageBytes: null,
      archives: null,
    });
  });
});
