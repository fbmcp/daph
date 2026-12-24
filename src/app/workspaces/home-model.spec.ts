// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import type { DashboardPreset } from '../core/dataset';
import type { SummaryTotal } from '../data/models/analytics';
import type { WorkflowCard } from '../overview/overview-numbers';
import { firstName, greeting, headline, summarize, sumAligned } from './home-model';
import type { WorkspaceDef } from './shared/workspace-resolver';

const card = (id: string, days: number[], last24h: number, timed = true) =>
  ({
    id,
    days,
    last24h,
    timed,
    rules: [],
    terminals24h: [],
    terminalBaseline: {},
  }) as unknown as WorkflowCard;

const ws = (
  ids: string[],
  preset: DashboardPreset = 'monitoring',
  dedupeRows: Record<string, number> = {},
) =>
  ({
    slug: 'atm',
    preset,
    workflows: ids.map((id) => ({
      dto: {
        id,
        dedupe: dedupeRows[id] != null ? { rows: dedupeRows[id], at: '', runId: 'r1' } : null,
      },
      dataset: {},
    })),
    ruleSets: [],
  }) as unknown as WorkspaceDef;

const total = (workflow: string, matched: number, firstTs?: string, lastTs?: string) =>
  ({
    workflow,
    matched,
    firstTs: firstTs ?? null,
    lastTs: lastTs ?? null,
    day: null,
    terminal: null,
    runs: 1,
  }) as SummaryTotal;

describe('home model', () => {
  it('sums daily series aligned on their last day', () => {
    expect(
      sumAligned([
        [1, 2, 3],
        [10, 20],
      ]),
    ).toEqual([1, 12, 23]);
    expect(sumAligned([])).toEqual([]);
  });

  it('sums only a monitoring workspace’s timed workflows and compares them with the usual day', () => {
    const s = summarize(ws(['a', 'b', 'c'], 'monitoring'), [
      card('a', [100, 100], 150),
      card('b', [50, 50], 50),
      card('c', [9, 9], 9, false),
      card('other', [1, 1], 1),
    ]);
    expect(s.figure).toBe(200);
    expect(s.figureLabel).toBe('events in the last 24 hours, against the usual day');
    expect(s.spark).toEqual([150, 150, 200]);
    expect(s.change?.label).toBeTruthy();
    expect(s.okLabel).toBe('No spikes');
    expect(s.empty).toBe(false);
    expect(s.issues).toEqual([]);
  });

  it('surfaces a mid-window spike on Home even when the final 24h is calm', () => {
    const s = summarize(ws(['errors'], 'monitoring'), [
      card('errors', [50, 50, 50, 50, 600, 50, 50], 55),
    ]);
    expect(s.issues.length).toBe(1);
    expect(s.issues[0]!.text).toContain('errors spiked to 600 in one day');
    expect(s.issues[0]!.why).toContain('12.0× usual day');
  });

  it('falls back to stored events for a monitoring workspace with no activity in the last 14 days', () => {
    const s = summarize(ws(['a'], 'monitoring'), [card('a', [0, 0], 0, true)], undefined, [
      total('a', 4200, '2025-01-01T00:00:00Z', '2025-06-30T00:00:00Z'),
    ]);
    expect(s.figure).toBe(4200);
    expect(s.change).toBeNull();
    expect(s.spark).toEqual([]);
    expect(s.figureLabel).toBe('events · Jan 2025 – Jun 2025');
  });

  it('has no figure for a workspace without data', () => {
    const s = summarize(ws(['c'], 'monitoring'), [card('c', [0], 0, false)]);
    expect(s.figure).toBeNull();
    expect(s.okLabel).toBe('No data yet');
    expect(s.empty).toBe(true);
  });

  it('shows total stored records without 0 / 0.0× or "No spikes" for hotels workspaces', () => {
    const hotelsWs = ws(['hotel-pnl', 'hotel-ops', 'hotel-bookings'], 'hotels', {
      'hotel-pnl': 120,
      'hotel-ops': 730,
    });
    const s = summarize(
      hotelsWs,
      [
        card('hotel-pnl', [], 0, false),
        card('hotel-ops', [], 0, false),
        // Bookings had baseline activity earlier, 0 in the last 24h: must NOT produce 0 / 0.0× or event spikes.
        card('hotel-bookings', [500, 500], 0, true),
      ],
      undefined,
      [
        total('hotel-pnl', 120, '2024-01-01T00:00:00Z', '2025-12-31T00:00:00Z'),
        total('hotel-bookings', 15000, '2024-02-01T00:00:00Z', '2025-11-15T00:00:00Z'),
      ],
    );
    expect(s.figure).toBe(15850);
    expect(s.change).toBeNull();
    expect(s.spark).toEqual([]);
    expect(s.okLabel).toBe('Up to date');
    expect(s.figureLabel).toBe('records · Jan 2024 – Dec 2025');
    expect(s.empty).toBe(false);
    expect(s.issues).toEqual([]);
  });

  it('does not raise event spike signals for non-monitoring workspaces', () => {
    const hotelsWs = ws(['hotel-bookings'], 'hotels');
    const s = summarize(hotelsWs, [card('hotel-bookings', [100, 100], 5000, true)], undefined, [
      total('hotel-bookings', 5200),
    ]);
    expect(s.issues).toEqual([]);
    expect(s.okLabel).toBe('Up to date');
  });

  it('uses preset-appropriate row nouns for real-estate and financial workspaces', () => {
    const re = summarize(ws(['sales'], 'real-estate'), [card('sales', [], 0, true)], undefined, [
      total('sales', 9000),
    ]);
    expect(re.figure).toBe(9000);
    expect(re.figureLabel).toBe('transactions stored');
    expect(re.okLabel).toBe('Up to date');

    const fin = summarize(ws(['btc'], 'financial'), [card('btc', [], 0, false)], undefined, [
      total('btc', 2400),
    ]);
    expect(fin.figure).toBe(2400);
    expect(fin.figureLabel).toBe('market bars stored');
  });

  it('adds the rule signals of a rules-only workflow to its workspace, not its events', () => {
    const slow = {
      ...card('modes', [], 0, false),
      rules: [
        {
          workflow: 'modes',
          name: 'out-of-service',
          kind: 'duration',
          last24h: { count: 20, completed: 20, failures: 0, badMs: 0, timed: 20, p95: 9000 },
          baseline: { count: 100, completed: 100, failures: 0, badMs: 0, timed: 100, p95: 1000 },
          baselineDays: 14,
          display: {
            caseIsProblem: false,
            question: 'How long are terminals down?',
            caseMany: 'outages',
            outcomes: {},
          },
        },
      ],
    } as unknown as WorkflowCard;
    const workspace = {
      slug: 'atm',
      preset: 'monitoring',
      workflows: [{ dto: { id: 'a' }, dataset: {} }],
      ruleSets: [{ dto: { id: 'modes' }, dataset: {} }],
    } as unknown as WorkspaceDef;
    const s = summarize(workspace, [card('a', [100, 100], 100), slow]);
    expect(s.figure).toBe(100);
    expect(s.issues.map((i) => i.kind)).toEqual(['slow']);
    expect(s.issues[0]!.text).toBe(
      'How long are terminals down? The slowest 5% of outages took over 9 s',
    );
  });

  it('greets by the hour and by first name', () => {
    expect(greeting(9)).toBe('Good morning');
    expect(greeting(14)).toBe('Good afternoon');
    expect(greeting(21)).toBe('Good evening');
    expect(firstName('ada.lovelace')).toBe('Ada');
    expect(firstName('ada.lovelace@example.org')).toBe('Ada');
    expect(firstName('gbrandtio')).toBeNull();
    expect(firstName(null)).toBeNull();
  });

  it('says how many things need a look with wording matched to the deployment', () => {
    expect(headline(0, 2, 'monitoring')).toContain('No spikes');
    expect(headline(1, 2, 'monitoring')).toBe('1 thing needs a look in the last 24 hours.');
    expect(headline(0, 1, 'houses')).toBe('Nothing needs you today.');
    expect(headline(0, 1, 'workspace')).toBe('Nothing needs a look today.');
    expect(headline(2, 1, 'workspace')).toBe('2 things need a look today.');
    expect(headline(3, 2, 'monitoring')).toBe('3 things need a look in the last 24 hours.');
    expect(headline(0, 0)).toContain('No workspaces yet');
  });
});
