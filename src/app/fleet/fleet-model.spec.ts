// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import type { SummaryTotalDto } from '../api/generated/models';
import { DEFAULT_THRESHOLDS } from '../overview/attention';
import {
  buildFleet,
  cellState,
  cellText,
  fleetSummary,
  groupSites,
  idPrefix,
  parseTerminalMap,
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
    const c = buildFleet([row('a', 'T-001', 0)], [], 14, {}, [row('a', 'T-001', 9), row('a', 'T-002', 9)]);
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

describe('terminal map', () => {
  it('reads what it understands and ignores the rest', () => {
    const map = parseTerminalMap({
      terminals: {
        'T-001': { site: ' Athens ', x: 10, y: 150 },
        'T-002': { site: '', x: 'no' },
        'T-003': 'nonsense',
      },
    });
    expect(map['T-001']).toEqual({ site: 'Athens', x: 10, y: 100 });
    expect(map['T-002']).toEqual({ site: undefined, x: undefined, y: undefined });
    expect(map['T-003']).toBeUndefined();
    expect(parseTerminalMap(null)).toEqual({});
    expect(parseTerminalMap({ terminals: [] })).toEqual({});
  });

  it('groups by site, the worst first, with unmapped ones last', () => {
    const cells = buildFleet(
      [row('a', 'T-001', 1000), row('a', 'T-002', 5000), row('a', 'T-003', 1000)],
      [row('a', 'T-001', 14_000), row('a', 'T-002', 14_000), row('a', 'T-003', 14_000)],
      14,
    );
    const sites = groupSites(cells, {
      'T-001': { site: 'Athens', x: 1, y: 2 },
      'T-002': { site: 'Patras', x: 3, y: 4 },
    });
    expect(sites.map((s) => s.name)).toEqual(['Patras', 'Athens', 'Not on the map']);
    expect(sites[0].worst).toBe('alert');
    expect(sites[0].hasPlan).toBe(true);
    expect(sites[2].hasPlan).toBe(false);
  });

  it('is one group without a map', () => {
    const cells = buildFleet([row('a', 'T-001', 1)], [], 14);
    expect(groupSites(cells).map((s) => s.name)).toEqual(['All terminals']);
  });

  it('prefixes ids', () => {
    expect(idPrefix('T-031')).toBe('T');
    expect(idPrefix('atm7')).toBe('ATM');
    expect(idPrefix('42')).toBe('Other');
  });
});

describe('cellText', () => {
  it('says why', () => {
    const [c] = buildFleet([row('a', 'T-002', 5000)], [row('a', 'T-002', 14_000)], 14);
    expect(cellText(c)).toBe('T-002: 5,000 events in 24 h, 5.0× its usual day (a)');
  });
});
