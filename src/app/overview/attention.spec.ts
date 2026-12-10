// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { AgentDto, WorkItemDto } from '../api/generated/models';
import {
  agentSignals,
  ago,
  attention,
  AttentionItem,
  compareToUsual,
  DEFAULT_THRESHOLDS,
  eventSignals,
  isOnline,
  MAX_ITEMS,
  ruleSignals,
  sumByDay,
  RuleNumbers,
  runSignals,
  thresholdsOf,
  usualDay,
  WorkflowNumbers,
  workflowRows,
} from './attention';

const NOW = Date.parse('2026-12-05T12:00:00Z') / 1000;
const isoAgo = (s: number) => new Date((NOW - s) * 1000).toISOString();

function workflow(over: Partial<WorkflowNumbers> = {}): WorkflowNumbers {
  return {
    id: 'printer-faults',
    days: Array(14).fill(1000),
    last24h: 1000,
    terminals24h: [
      { terminal: 'T-001', count: 500 },
      { terminal: 'T-002', count: 500 },
    ],
    terminalBaseline: { 'T-001': 7000, 'T-002': 7000 },
    ...over,
  };
}

function rule(over: Partial<RuleNumbers> = {}): RuleNumbers {
  return {
    workflow: 'monitoring-errors',
    name: 'payment',
    kind: 'sequence',
    last24h: { count: 1000, completed: 980, failures: 20, failed: 20, timed: 1000, p95: 4000 },
    baseline: {
      count: 14000,
      completed: 13720,
      failures: 280,
      failed: 280,
      timed: 14000,
      p95: 4000,
    },
    ...over,
  };
}

describe('usualDay', () => {
  it('averages the baseline days, 0 without any', () => {
    expect(usualDay([10, 20, 30])).toBe(20);
    expect(usualDay([])).toBe(0);
  });
});

describe('eventSignals', () => {
  it('says nothing about a usual day', () => {
    expect(eventSignals(workflow())).toEqual([]);
  });

  it('raises a spike of at least twice the usual day, naming the terminal behind it', () => {
    const items = eventSignals(
      workflow({
        last24h: 2600,
        terminals24h: [
          { terminal: 'T-031', count: 2100 },
          { terminal: 'T-001', count: 500 },
        ],
        terminalBaseline: { 'T-031': 7000, 'T-001': 7000 },
      }),
    );
    expect(items).toHaveLength(1);
    expect(items[0].kind).toBe('events');
    expect(items[0].text).toBe(
      'printer-faults: 2.6× more events than usual in the last 24 hours, mostly T-031',
    );
    expect(items[0].why).toBe('2,600 events; usually 1,000 a day');
    expect(items[0].link.query).toEqual({ wf: 'printer-faults', range: '24h', t: 'T-031' });
    expect(items[0].spark).toHaveLength(15);
  });

  it('ignores small numbers, however large the ratio', () => {
    expect(eventSignals(workflow({ days: Array(14).fill(10), last24h: 90 }))).toEqual([]);
  });

  it('raises a terminal far above its own usual day when the workflow total looks normal', () => {
    const items = eventSignals(
      workflow({
        last24h: 1200,
        terminals24h: [
          { terminal: 'T-001', count: 900 },
          { terminal: 'T-002', count: 300 },
        ],
        terminalBaseline: { 'T-001': 1400, 'T-002': 12600 },
      }),
    );
    expect(items.map((i) => i.kind)).toEqual(['terminal']);
    expect(items[0].text).toBe('T-001: 9.0× its usual printer-faults events');
  });

  it('does not repeat the terminal it named in the spike', () => {
    const items = eventSignals(
      workflow({
        last24h: 3000,
        terminals24h: [{ terminal: 'T-031', count: 2500 }],
        terminalBaseline: { 'T-031': 1400 },
      }),
    );
    expect(items.map((i) => i.kind)).toEqual(['events']);
  });

  it('copes with a new workflow without baseline days', () => {
    expect(eventSignals(workflow({ days: [], terminalBaseline: {} }))).toEqual([
      expect.objectContaining({ kind: 'terminal' }),
      expect.objectContaining({ kind: 'terminal' }),
    ]);
  });
});

describe('ruleSignals', () => {
  it('says nothing about a usual day', () => {
    expect(ruleSignals(rule())).toEqual([]);
  });

  it('raises a failure share at least twice the usual one', () => {
    const items = ruleSignals(
      rule({
        last24h: { count: 1000, completed: 939, failures: 61, failed: 40, timed: 1000, p95: 4000 },
      }),
    );
    expect(items).toHaveLength(1);
    expect(items[0].text).toBe('monitoring-errors › payment: 6.1% of flows failed or timed out');
    expect(items[0].why).toBe('usually 2.0%');
    expect(items[0].short).toBe('payment: 6.1% failed or timed out (usually 2.0%)');
    expect(items[0].link.query).toEqual({
      wf: 'monitoring-errors',
      range: '24h',
      view: 'flows',
      rule: 'monitoring-errors:payment',
      outcome: 'failed',
    });
  });

  it('says "timed out" and links to the timeouts when nothing failed', () => {
    const items = ruleSignals(
      rule({
        name: 'card-read',
        last24h: { count: 1000, completed: 950, failures: 50, failed: 0, timed: 1000, p95: 4000 },
      }),
    );
    expect(items[0].text).toBe('monitoring-errors › card-read: 5.0% of flows timed out');
    expect(items[0].link.query?.['outcome']).toBe('timeout');
  });

  it('needs a few failures before it says anything', () => {
    const items = ruleSignals(
      rule({
        last24h: { count: 100, completed: 90, failures: 10, failed: 10, timed: 100, p95: 4000 },
      }),
    );
    expect(items).toEqual([]);
  });

  it('raises flows that got slower', () => {
    const items = ruleSignals(
      rule({
        last24h: { count: 1000, completed: 980, failures: 20, failed: 20, timed: 1000, p95: 8200 },
      }),
    );
    expect(items.map((i) => i.kind)).toEqual(['slow']);
    expect(items[0].why).toBe('usually up to 4 s');
  });
});

describe('runSignals', () => {
  const run = (over: Partial<WorkItemDto>): WorkItemDto =>
    ({
      workId: 'w1',
      workflowId: 'monitoring-errors',
      status: 'finished',
      resultStatus: 'failed',
      finishedAt: isoAgo(600),
      claimedBy: 'ag-07',
      cancelRequested: false,
      ...over,
    }) as WorkItemDto;

  it('lists failed and abandoned runs of the last 24 hours', () => {
    const items = runSignals(
      [
        run({}),
        run({ workId: 'w2', status: 'abandoned', resultStatus: null }),
        run({ workId: 'w3', resultStatus: 'succeeded' }),
        run({ workId: 'w4', finishedAt: isoAgo(2 * 86_400) }),
      ],
      NOW,
    );
    expect(items.map((i) => i.text)).toEqual(['monitoring-errors run failed', 'monitoring-errors run abandoned']);
    expect(items[0].why).toBe('finished 10 min ago on ag-07');
    expect(items[0].link).toEqual({ path: ['/settings/runs', 'w1'] });
  });

  it('folds many failed runs into one item', () => {
    const items = runSignals(
      [run({}), run({ workId: 'w2', workflowId: 'printer-faults' }), run({ workId: 'w3' })],
      NOW,
    );
    expect(items).toHaveLength(1);
    expect(items[0].text).toBe('3 runs failed in the last 24 hours');
    expect(items[0].why).toBe('workflows monitoring-errors, printer-faults');
  });
});

describe('agentSignals', () => {
  const agent = (over: Partial<AgentDto>): AgentDto =>
    ({
      id: 'ag-1',
      displayName: null,
      disabled: false,
      online: true,
      lastSeenAt: isoAgo(30),
      ...over,
    }) as AgentDto;

  it('treats an agent unseen for 15 minutes as offline', () => {
    expect(isOnline(agent({}), NOW)).toBe(true);
    expect(isOnline(agent({ lastSeenAt: isoAgo(20 * 60) }), NOW)).toBe(false);
    expect(isOnline(agent({ online: false }), NOW)).toBe(false);
  });

  it('lists enabled agents that are offline, never disabled ones', () => {
    expect(
      agentSignals([agent({}), agent({ id: 'ag-2', disabled: true, online: false })], NOW),
    ).toEqual([]);
    const one = agentSignals([agent({ id: 'ag-3', online: false, lastSeenAt: isoAgo(7200) })], NOW);
    expect(one[0].text).toBe('Agent ag-3 is offline');
    expect(one[0].why).toBe('last seen 2 h ago');
  });
});

describe('attention', () => {
  it('puts the worst first and keeps the list short', () => {
    const item = (score: number): AttentionItem => ({
      kind: 'events',
      text: `x${score}`,
      short: `x${score}`,
      why: '',
      score,
      link: { path: ['/explore'] },
    });
    const list = attention([
      [item(2), item(5)],
      Array.from({ length: 10 }, (_, i) => item(i / 10)),
    ]);
    expect(list).toHaveLength(MAX_ITEMS);
    expect(list.slice(0, 2).map((i) => i.score)).toEqual([5, 2]);
  });
});

describe('ago', () => {
  it('says how long ago in plain words', () => {
    expect(ago(isoAgo(5), NOW)).toBe('just now');
    expect(ago(isoAgo(240), NOW)).toBe('4 min ago');
    expect(ago(isoAgo(3 * 3600), NOW)).toBe('3 h ago');
    expect(ago(isoAgo(86_400 + 60), NOW)).toBe('yesterday');
    expect(ago(null, NOW)).toBe('never');
  });
});

describe('compareToUsual', () => {
  it('says how many times the usual, grey when close to it', () => {
    expect(compareToUsual(1013, 1000)).toEqual({
      label: '1.0×',
      tone: 'none',
      title: '+1.3% · usually 1,000',
    });
    expect(compareToUsual(1500, 1000)?.tone).toBe('none');
  });

  it('colors only a change past the events thresholds', () => {
    expect(compareToUsual(2700, 1000)).toMatchObject({ label: '2.7×', tone: 'up' });
    expect(compareToUsual(400, 1000)).toMatchObject({ label: '0.4×', tone: 'down' });
    // Twice as many, but too few events to matter.
    expect(compareToUsual(20, 10)?.tone).toBe('none');
    expect(compareToUsual(120, 10)?.label).toBe('12×');
  });

  it('calls events where there usually are none "new", and nothing at all null', () => {
    expect(compareToUsual(500, 0)).toMatchObject({ label: 'new', tone: 'up' });
    expect(compareToUsual(5, 0)?.tone).toBe('none');
    expect(compareToUsual(0, 0)).toBeNull();
  });
});

describe('sumByDay', () => {
  it('adds the lists day by day, lined up at their last value', () => {
    expect(
      sumByDay([
        [1, 2, 3],
        [10, 20],
      ]),
    ).toEqual([1, 12, 23]);
  });
  it('is empty without lists', () => {
    expect(sumByDay([])).toEqual([]);
  });
});

describe('workflowRows', () => {
  it('puts the unusual workflows first, each with its reasons, then the rest by name', () => {
    const rows = workflowRows([
      { ...workflow({ id: 'b-calm' }), rules: [] },
      { ...workflow({ id: 'a-calm' }), rules: [] },
      {
        ...workflow({
          id: 'printer-faults',
          last24h: 3000,
          terminals24h: [
            { terminal: 'T-031', count: 2500 },
            { terminal: 'T-002', count: 500 },
          ],
        }),
        rules: [],
      },
      {
        ...workflow({ id: 'monitoring-errors' }),
        rules: [
          rule({
            last24h: {
              count: 1000,
              completed: 900,
              failures: 100,
              failed: 100,
              timed: 1000,
              p95: 4000,
            },
          }),
        ],
      },
    ]);
    expect(rows.map((r) => r.id)).toEqual(['monitoring-errors', 'printer-faults', 'a-calm', 'b-calm']);
    expect(rows[0].reasons.map((i) => i.kind)).toEqual(['failures']);
    expect(rows[1].reasons[0].short).toBe('3.0× the usual events, mostly T-031');
    expect(rows[1].compare).toMatchObject({ label: '3.0×', tone: 'up' });
    expect(rows[2]).toMatchObject({
      score: 0,
      reasons: [],
      spark: [...Array(14).fill(1000), 1000],
    });
  });
});

describe('per-workflow thresholds', () => {
  it("start from the defaults and take a workflow's own numbers on top", () => {
    expect(thresholdsOf(null)).toEqual(DEFAULT_THRESHOLDS);
    expect(thresholdsOf({ eventsRatio: 3, bogus: 9, failMin: 'x' })).toEqual({
      ...DEFAULT_THRESHOLDS,
      eventsRatio: 3,
    });
  });

  it('change when a workflow is flagged', () => {
    const w = workflow({ last24h: 2500 });
    expect(eventSignals(w)).toHaveLength(1);
    expect(eventSignals({ ...w, thresholds: thresholdsOf({ eventsRatio: 3 }) })).toEqual([]);
    expect(compareToUsual(2500, 1000)?.tone).toBe('up');
    expect(compareToUsual(2500, 1000, thresholdsOf({ eventsRatio: 3 }))?.tone).toBe('none');
  });
});
