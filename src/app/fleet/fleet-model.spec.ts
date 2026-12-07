// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import type { SummaryTotalDto } from '../api/generated/models';
import { DEFAULT_THRESHOLDS } from '../overview/attention';
import {
  buildFleet,
  cellState,
  cellText,
  changeText,
  dailyByTerminal,
  filterCells,
  fleetSummary,
  lastSeenByTerminal,
  sinceText,
} from './fleet-model';

const row = (workflow: string, terminal: string, matched: number): SummaryTotalDto =>
  ({
    workflow,
    terminal,
    matched,
    runs: 1,
    day: null,
    firstTs: null,
    lastTs: null,
  }) as SummaryTotalDto;

describe('cellState', () => {
  const t = DEFAULT_THRESHOLDS; // 4x and at least 200 more
  it('is alert at four times the usual day with enough extra', () => {
    expect(cellState(4000, 1000, t)).toBe('alert');
  });
  it('is not alert when the extra is small', () => {
    expect(cellState(40, 10, t)).toBe('normal');
  });
  it('is watch from half the distance', () => {
    expect(cellState(2500, 1000, t)).toBe('watch');
  });
  it('is alert where there usually is nothing', () => {
    expect(cellState(500, 0, t)).toBe('alert');
  });
  it('is quiet when a busy terminal sends almost nothing', () => {
    expect(cellState(10, 1000, t)).toBe('quiet');
    expect(cellState(0, 1000, t)).toBe('quiet');
  });
  it('does not call a normally silent terminal quiet', () => {
    expect(cellState(0, 20, t)).toBe('normal');
  });
});

describe('buildFleet', () => {
  it('lists a terminal that sent nothing in either window as normal', () => {
    const c = buildFleet([row('a', 'T-001', 0)], [], 14, {}, [
      row('a', 'T-001', 9),
      row('a', 'T-002', 9),
    ]);
    expect(c.map((x) => x.terminal).sort()).toEqual(['T-001', 'T-002']);
    expect(c.find((x) => x.terminal === 'T-002')?.state).toBe('normal');
  });

  const now24 = [row('a', 'T-001', 1000), row('a', 'T-002', 5000), row('a', 'T-003', 0)];
  const baseline = [
    row('a', 'T-001', 14_000),
    row('a', 'T-002', 14_000),
    row('a', 'T-003', 14_000),
  ];
  const cells = buildFleet(now24, baseline, 14);

  it('compares each terminal with its own usual day, worst first', () => {
    expect(cells.map((c) => [c.terminal, c.state])).toEqual([
      ['T-002', 'alert'],
      ['T-003', 'quiet'],
      ['T-001', 'normal'],
    ]);
    expect(cells[0].ratio).toBe(5);
    expect(cells[0].workflow).toBe('a');
    expect(cells[2].workflow).toBeNull();
  });

  it('includes terminals that only appear in the baseline, as sending nothing', () => {
    const c = buildFleet([], [row('a', 'T-009', 14_000)], 14);
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ state: 'quiet', count: 0, usual: 1000 });
  });

  it('names the worst workflow and adds the numbers up', () => {
    const c = buildFleet(
      [row('a', 'T-001', 100), row('b', 'T-001', 6000)],
      [row('a', 'T-001', 1400), row('b', 'T-001', 14_000)],
      14,
    );
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({ state: 'alert', workflow: 'b', count: 6100, usual: 1100 });
  });

  it('uses a workflow own thresholds', () => {
    const lax = { ...DEFAULT_THRESHOLDS, terminalRatio: 100 };
    const c = buildFleet([row('a', 'T-001', 5000)], [row('a', 'T-001', 14_000)], 14, { a: lax });
    expect(c[0].state).not.toBe('alert');
  });

  it('summarizes', () => {
    expect(fleetSummary(cells)).toEqual({ total: 3, alert: 1, watch: 0, quiet: 1, normal: 1 });
  });
});

describe('dailyByTerminal', () => {
  const first = Date.parse('2026-12-01T00:00:00Z');
  const day = (terminal: string, d: string | null, matched: number) =>
    ({ ...row('a', terminal, matched), day: d }) as SummaryTotalDto;

  it('puts each day in its slot and fills missing days with 0', () => {
    const m = dailyByTerminal(
      [day('T-1', '2026-12-01', 5), day('T-1', '2026-12-03', 7), day('T-1', '2026-12-03', 1)],
      first,
      4,
    );
    expect(m.get('T-1')).toEqual([5, 0, 8, 0]);
  });

  it('skips rows without a day or outside the window', () => {
    const m = dailyByTerminal(
      [day('T-1', null, 9), day('T-1', '2026-11-30', 9), day('T-1', '2026-12-05', 9)],
      first,
      4,
    );
    expect(m.get('T-1')).toBeUndefined();
  });
});

describe('lastSeenByTerminal', () => {
  it('keeps the newest time per terminal', () => {
    const at = (terminal: string, lastTs: string | null) =>
      ({ ...row('a', terminal, 1), lastTs }) as SummaryTotalDto;
    const m = lastSeenByTerminal([
      at('T-1', '2026-12-01T10:00:00Z'),
      at('T-1', '2026-12-02T09:00:00Z'),
      at('T-2', null),
    ]);
    expect(m.get('T-1')).toBe('2026-12-02T09:00:00Z');
    expect(m.has('T-2')).toBe(false);
  });
});

describe('sinceText', () => {
  const now = Date.parse('2026-12-07T12:00:00Z');
  it('says how long ago', () => {
    expect(sinceText('2026-12-07T11:59:40Z', now)).toBe('just now');
    expect(sinceText('2026-12-07T11:48:00Z', now)).toBe('12 min ago');
    expect(sinceText('2026-12-07T07:00:00Z', now)).toBe('5 h ago');
    expect(sinceText('2026-12-04T12:00:00Z', now)).toBe('3 days ago');
  });
  it('is a dash when unknown', () => {
    expect(sinceText(null, now)).toBe('—');
    expect(sinceText('nonsense', now)).toBe('—');
  });
});

describe('changeText', () => {
  it('compares with the usual day', () => {
    expect(changeText({ count: 340, usual: 100 })).toBe('+240%');
    expect(changeText({ count: 5, usual: 100 })).toBe('−95%');
    expect(changeText({ count: 100, usual: 100 })).toBe('±0%');
    expect(changeText({ count: 3, usual: 0 })).toBe('new');
    expect(changeText({ count: 0, usual: 0 })).toBe('—');
  });
});

describe('filterCells', () => {
  const cells = buildFleet(
    [row('pay', 'T-001', 5000), row('a', 'T-002', 1000)],
    [row('pay', 'T-001', 14_000), row('a', 'T-002', 14_000)],
    14,
  );
  it('filters by state and by terminal or workflow', () => {
    expect(filterCells(cells, 'alert').map((c) => c.terminal)).toEqual(['T-001']);
    expect(filterCells(cells, null, 't-002').map((c) => c.terminal)).toEqual(['T-002']);
    expect(filterCells(cells, null, 'PAY').map((c) => c.terminal)).toEqual(['T-001']);
    expect(filterCells(cells, 'quiet', 'T-001')).toEqual([]);
  });
});

describe('cellText', () => {
  it('says why', () => {
    const [c] = buildFleet([row('a', 'T-002', 5000)], [row('a', 'T-002', 14_000)], 14);
    expect(cellText(c)).toBe('T-002: 5,000 events in 24 h, 5.0× its usual day (a)');
  });
});
