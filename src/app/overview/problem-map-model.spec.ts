// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { RuleNumbers, WorkflowNumbers } from './attention';
import {
  availableLenses,
  dimensionsMap,
  ruleCell,
  rulesMap,
  sourceCell,
  sourcesMap,
} from './problem-map-model';

function wf(over: Partial<WorkflowNumbers> = {}): WorkflowNumbers {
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

describe('sourceCell', () => {
  it('is calm for a source near its usual day', () => {
    const c = sourceCell('w', 'T-1', 520, 500);
    expect(c.tone).toBe('calm');
    expect(c.score).toBe(0);
  });

  it('is hot at 4× its usual day and 200 events more', () => {
    const c = sourceCell('w', 'T-1', 2000, 500);
    expect(c.tone).toBe('hot');
    expect(c.text).toBe('×4.0');
    expect(c.link.query).toMatchObject({ wf: 'w', t: 'T-1', range: '24h' });
  });

  it('is hot "new" where there usually are none', () => {
    const c = sourceCell('w', 'T-9', 300, 0);
    expect(c.tone).toBe('hot');
    expect(c.text).toBe('new');
  });

  it('is not hot below the minimum extra, however big the ratio', () => {
    expect(sourceCell('w', 'T-1', 50, 10).tone).toBe('calm');
  });

  it('does not call a source quiet only because it is missing from a full list', () => {
    // Usually 800 a day, not among the busiest, which are all above 600: it may well be at 700.
    expect(sourceCell('w', 'T-1', 0, 800, undefined, 600).tone).toBe('calm');
    // Usually 8,000 a day and not among listed counts of 600 or more: at most 600 is quiet.
    expect(sourceCell('w', 'T-1', 0, 8000, undefined, 600).tone).toBe('silent');
  });

  it('is silent when a usually busy source stops', () => {
    const c = sourceCell('w', 'T-1', 0, 800);
    expect(c.tone).toBe('silent');
    expect(c.text).toBe('silent');
  });
});

describe('sourcesMap', () => {
  it('gives each workflow its own strip, the unusual sources first', () => {
    const quiet = wf({ id: 'a' });
    const hot = wf({
      id: 'b',
      terminals24h: [
        { terminal: 'T-001', count: 500 },
        { terminal: 'T-007', count: 5000 },
      ],
      terminalBaseline: { 'T-001': 7000, 'T-007': 7000 },
    });
    const m = sourcesMap([quiet, hot]);
    expect(m.rows.map((r) => r.id)).toEqual(['b', 'a']);
    expect(m.rows[0].cells.map((c) => c.key)).toEqual(['T-007', 'T-001']);
    expect(m.rows[0].cells[0].tone).toBe('hot');
    expect(m.rows[1].score).toBe(0);
  });

  it('counts hot sources that do not fit the strip', () => {
    const terminals24h = Array.from({ length: 5 }, (_, i) => ({ terminal: `T-${i}`, count: 5000 }));
    const terminalBaseline = Object.fromEntries(terminals24h.map((t) => [t.terminal, 7000]));
    const m = sourcesMap([wf({ terminals24h, terminalBaseline })], 3);
    expect(m.rows[0].cells.length).toBe(3);
    expect(m.rows[0].hiddenHot).toBe(2);
  });

  it('puts a hot source ahead of a quiet one', () => {
    const m = sourcesMap([
      wf({
        terminals24h: [
          { terminal: 'T-001', count: 5000 },
          { terminal: 'T-002', count: 500 },
        ],
        terminalBaseline: { 'T-001': 7000, 'T-002': 7000, 'T-003': 70_000 },
      }),
    ]);
    expect(m.rows[0].cells.slice(0, 2).map((c) => c.key)).toEqual(['T-001', 'T-003']);
  });

  it('does not flag sources missing from a full list of 20 as quiet', () => {
    const terminals24h = Array.from({ length: 20 }, (_, i) => ({
      terminal: `T-${i}`,
      count: 600 + i,
    }));
    const terminalBaseline = Object.fromEntries(terminals24h.map((t) => [t.terminal, 600 * 14]));
    terminalBaseline['T-missing'] = 400 * 14; // usually 400, so at most 600 now is not quiet
    const m = sourcesMap([wf({ terminals24h, terminalBaseline })]);
    expect(m.rows[0].cells.find((c) => c.key === 'T-missing')?.tone).toBe('calm');
  });

  it('leaves out workflows that are not timed', () => {
    expect(sourcesMap([wf({ timed: false })]).rows).toEqual([]);
  });
});

describe('rulesMap', () => {
  it('flags a rule whose flows fail more often than usual', () => {
    const bad = rule({
      name: 'refund',
      last24h: { count: 1000, completed: 700, failures: 300, failed: 300, timed: 1000, p95: 4000 },
    });
    const m = rulesMap([{ ...wf({ id: 'monitoring-errors' }), rules: [rule(), bad] }]);
    expect(m.rows[0].cells[0].key).toBe('refund');
    expect(m.rows[0].cells[0].tone).toBe('hot');
    expect(m.rows[0].cells[1].tone).toBe('calm');
  });

  it('has no row for a workflow without rules', () => {
    expect(rulesMap([{ ...wf(), rules: [] }]).rows).toEqual([]);
  });

  it('a rule with no flows is empty', () => {
    const idle = rule({
      last24h: { count: 0, completed: 0, failures: 0, failed: 0, timed: 0, p95: null },
    });
    expect(ruleCell(idle).tone).toBe('empty');
  });
});

describe('dimensionsMap', () => {
  it('turns dataset peer signals into hot cells and calm datasets into a calm row', () => {
    const m = dimensionsMap([
      {
        id: 'grades',
        signals: [
          {
            kind: 'peer',
            score: 2.2,
            short: '−22%',
            text: 'Northgate average score is 22% below all rows',
            why: 'Peer comparison',
            link: { path: ['/explore'], query: { wf: 'grades', dim: 'site', val: 'Northgate' } },
          },
        ],
      },
      { id: 'roster', signals: [], extra: '120 subjects' },
    ]);
    expect(m.lens).toBe('dimensions');
    expect(m.rows[0].id).toBe('grades');
    expect(m.rows[0].cells[0]).toMatchObject({
      key: 'site: Northgate',
      tone: 'hot',
      text: '−22%',
    });
    expect(m.rows[1].id).toBe('roster');
    expect(m.rows[1].cells[0]).toMatchObject({ key: '120 subjects', tone: 'calm' });
  });
});

describe('availableLenses', () => {
  it('offers only lenses with something to show', () => {
    expect(availableLenses([{ ...wf(), rules: [] }])).toEqual(['sources']);
    expect(availableLenses([{ ...wf(), rules: [rule()] }])).toEqual(['sources', 'rules']);
    expect(availableLenses([{ ...wf({ timed: false }), rules: [] }])).toEqual([]);
    expect(
      availableLenses([{ ...wf(), rules: [rule()] }], [{ id: 'grades', signals: [] }]),
    ).toEqual(['sources', 'rules', 'dimensions']);
  });
});
