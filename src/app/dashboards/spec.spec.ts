// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { chartsOfSpec } from './tile-data';
import { describe, expect, it } from 'vitest';
import type { TileSpec } from '../data/dashboard-types';
import type { RuleDto } from '../api/generated/models';
import {
  applyFilters,
  customDays,
  customDaysLabel,
  formLimited,
  formSplit,
  specToForm,
  splitChoices,
  customRange,
  filtersFromSaved,
  formPicked,
  pickedFields,
  takesWorkflowSet,
  sameWorkflows,
  savedFilters,
  specWorkflows,
  workflowFields,
  workflowsText,
  hasFilters,
  olderData,
  formReady,
  formSpec,
  newTileId,
  templates,
  TileForm,
} from './spec';

const NOW = Date.parse('2026-12-05T12:00:00Z') / 1000;

describe('templates', () => {
  const rule = (workflow: string, name: string): RuleDto => ({
    workflow,
    name,
    kind: 'sequence',
    description: null,
    within: null,
    steps: [],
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
  });

  it('offers blank, operations, all workflows, and one per workflow', () => {
    const t = templates(
      ['monitoring-errors', 'printer-faults'],
      [rule('monitoring-errors', 'payment')],
    );
    expect(t.map((x) => x.id)).toEqual([
      'blank',
      'operations',
      'all',
      'wf:monitoring-errors',
      'wf:printer-faults',
    ]);
    expect(t[1].tiles).toHaveLength(4);
  });

  it('shows all workflows in one heatmap tile, however many there are', () => {
    const many = Array.from({ length: 40 }, (_, i) => `wf-${i}`);
    const all = templates(many, []).find((x) => x.id === 'all')!;
    expect(all.tiles.map((x) => x.spec.kind)).toEqual(['workflows', 'attention', 'agents']);
    expect(all.tiles[0].spec.workflow).toBeUndefined();
  });

  it('adds a workflow’s rules to its template', () => {
    const t = templates(['monitoring-errors'], [rule('monitoring-errors', 'payment')]);
    const kinds = t.find((x) => x.id === 'wf:monitoring-errors')!.tiles.map((x) => x.spec.kind);
    expect(kinds).toEqual(['total', 'timeline', 'terminals', 'ruleOutcomes', 'ruleDurations']);
  });

  it('offers only blank and operations without workflows', () => {
    expect(templates([], []).map((x) => x.id)).toEqual(['blank', 'operations']);
  });

  it('offers one template of rules for the workflows that only run rules', () => {
    const t = templates(
      ['reboots'],
      [
        rule('terminal-modes', 'out-of-service-duration'),
        rule('terminal-modes', 'offline-duration'),
      ],
      ['terminal-modes'],
    );
    expect(t.map((x) => x.id)).toEqual(['blank', 'operations', 'all', 'wf:reboots', 'rules']);
    const alone = t.find((x) => x.id === 'rules')!;
    expect(alone.tiles.map((x) => x.spec.kind)).toEqual([
      'ruleOutcomes',
      'ruleDurations',
      'ruleOutcomes',
      'ruleDurations',
    ]);
    expect(alone.tiles[0].spec.workflow).toBe('terminal-modes');
    // The workflow's own template does not borrow rules that run elsewhere.
    expect(t.find((x) => x.id === 'wf:reboots')!.tiles.map((x) => x.spec.kind)).toEqual([
      'total',
      'timeline',
      'terminals',
    ]);
  });
});

describe('newTileId', () => {
  it('makes different ids', () => {
    expect(newTileId()).not.toBe(newTileId());
  });
});

describe('formSpec', () => {
  const form = (over: Partial<TileForm> = {}): TileForm => ({
    kind: 'total',
    workflow: '',
    terminal: '',
    rule: '',
    category: '',
    attr: '',
    agg: 'avg',
    range: 'last_7d',
    compare: true,
    chart: '',
    ...over,
  });

  it('builds a measures tile that reads every row, and fills the form back', () => {
    const f = form({
      kind: 'measures',
      workflow: 'subject-scores',
      range: 'every',
      measure: 'score',
      dimension: 'studytime',
      measureAgg: 'avg',
    });
    const spec = formSpec(f);
    expect(spec).toEqual({
      kind: 'measures',
      title: 'Average score by studytime · subject-scores',
      workflow: 'subject-scores',
      measure: 'score',
      dimension: 'studytime',
      agg: 'avg',
      limit: 10,
    });
    expect(specToForm(spec)).toMatchObject({
      kind: 'measures',
      range: 'every',
      measure: 'score',
      dimension: 'studytime',
      measureAgg: 'avg',
    });
  });

  it('groups a measure by a linked workflow, which needs both the value and the field', () => {
    const f = form({
      kind: 'measures',
      workflow: 'subject-scores',
      range: 'every',
      dimensionWorkflow: 'subject-directory',
      measureAgg: 'sum',
    });
    expect(formReady(f)).toBe(false);
    const ready = { ...f, measure: 'score', dimension: 'Medu' };
    expect(formReady(ready)).toBe(true);
    // A sum over subjects is not offered: it becomes the average.
    expect(formSpec(ready)).toMatchObject({ dimensionWorkflow: 'subject-directory', agg: 'avg' });
    expect(formReady(form({ kind: 'measures', workflow: 'subject-scores', range: 'every' }))).toBe(
      true,
    );
    expect(formReady(form({ kind: 'measures', range: 'every' }))).toBe(false);
  });

  it('builds a two-factor tile, which needs the value and the first factor', () => {
    const f = form({
      kind: 'measures',
      workflow: 'subject-scores',
      range: 'every',
      measure: 'score',
      dimension: 'studytime',
      dimension2: 'Medu',
      dimension2Workflow: 'subject-directory',
      measureAgg: 'sum',
    });
    expect(formReady(f)).toBe(true);
    expect(formReady({ ...f, dimension: '' })).toBe(false);
    const spec = formSpec(f);
    // A sum over subjects is not offered: it becomes the average.
    expect(spec).toMatchObject({
      dimension2: 'Medu',
      dimension2Workflow: 'subject-directory',
      agg: 'avg',
      title: 'Average score by studytime and Medu · subject-scores',
    });
    expect(specToForm(spec)).toMatchObject({
      dimension2: 'Medu',
      dimension2Workflow: 'subject-directory',
    });
    expect(chartsOfSpec(spec)).toEqual(['heatmap', 'table']);
  });

  it('builds a "who the best are" tile, without an agg', () => {
    const f = form({
      kind: 'measures',
      workflow: 'subject-scores',
      range: 'every',
      measure: 'score',
      dimension: 'Medu',
      dimensionWorkflow: 'subject-directory',
      measureAgg: 'avg',
      top: 10,
    });
    const spec = formSpec(f);
    expect(spec).toMatchObject({ top: 10, dimensionWorkflow: 'subject-directory' });
    expect(spec.agg).toBeUndefined();
    expect(spec.title).toBe('Top 10 by score, by Medu · subject-scores');
    expect(formReady({ ...f, measure: '' })).toBe(false);
    expect(specToForm(spec).top).toBe(10);
    expect(chartsOfSpec(spec)).toEqual(['bar', 'table']);
  });

  it('builds a total over all workflows, compared', () => {
    expect(formSpec(form())).toEqual({
      kind: 'total',
      title: 'Events · all workflows',
      range: 'last_7d',
      compare: 'previousPeriod',
    });
  });

  it('splits a timeline of all workflows by workflow', () => {
    expect(formSpec(form({ kind: 'timeline' }))).toMatchObject({ by: 'workflow', limit: 8 });
    expect(formSpec(form({ kind: 'timeline', workflow: 'monitoring-errors' })).by).toBeUndefined();
  });

  it('names the rule, category or number it shows', () => {
    expect(
      formSpec(form({ kind: 'ruleDurations', workflow: 'monitoring-errors', rule: 'payment' })),
    ).toMatchObject({
      workflow: 'monitoring-errors',
      rule: 'payment',
      title: 'Payment: how long',
    });
    expect(
      formSpec(
        form({ kind: 'attribute', workflow: 'monitoring-errors', attr: 'latency', agg: 'max' }),
      ),
    ).toMatchObject({ attr: 'latency', agg: 'max', title: 'max latency · monitoring-errors' });
  });

  it('builds status tiles without range, terminal or chart', () => {
    expect(
      formSpec(form({ kind: 'attention', workflow: 'monitoring-errors', terminal: 'T-1' })),
    ).toEqual({
      kind: 'attention',
      title: 'Needs attention · monitoring-errors',
      workflow: 'monitoring-errors',
    });
    expect(formSpec(form({ kind: 'runs' }))).toEqual({ kind: 'runs', title: 'Newest runs' });
    expect(formSpec(form({ kind: 'agents', workflow: 'monitoring-errors' }))).toEqual({
      kind: 'agents',
      title: 'Agents',
    });
    expect(formSpec(form({ kind: 'note', note: '  Call Maria  ' }))).toEqual({
      kind: 'note',
      title: 'Note',
      note: 'Call Maria',
    });
  });

  it('builds a workflows tile without a workflow', () => {
    const s = formSpec(form({ kind: 'workflows', workflow: 'monitoring-errors', terminal: 'T-1' }));
    expect(s).toEqual({
      kind: 'workflows',
      title: 'All workflows on T-1',
      range: 'last_7d',
      terminal: 'T-1',
      limit: 10,
    });
  });

  it('compares only kinds that can be compared', () => {
    expect(
      formSpec(form({ kind: 'ruleOutcomes', workflow: 'w', rule: 'r' })).compare,
    ).toBeUndefined();
  });
});

describe('timeline splits and limits', () => {
  const form = (over: Partial<TileForm> = {}): TileForm => ({
    kind: 'timeline',
    workflow: '',
    terminal: '',
    rule: '',
    category: '',
    attr: '',
    agg: 'avg',
    range: 'last_7d',
    compare: false,
    chart: '',
    ...over,
  });

  it('splits by source, with the picked limit and a title that says so', () => {
    expect(
      formSpec(form({ workflow: 'monitoring-errors', by: 'terminal', limit: 5 })),
    ).toMatchObject({
      by: 'terminal',
      limit: 5,
      title: 'Events per source · monitoring-errors',
    });
  });

  it('draws one line when asked, even over all workflows', () => {
    const s = formSpec(form({ by: 'none' }));
    expect(s.by).toBeUndefined();
    expect(s.limit).toBeUndefined();
  });

  it('offers a workflow split only over all workflows', () => {
    expect(splitChoices('').map((c) => c.by)).toContain('workflow');
    expect(splitChoices('monitoring-errors').map((c) => c.by)).not.toContain('workflow');
    expect(formSplit({ by: 'workflow', workflow: 'monitoring-errors' })).toBe('none');
  });

  it('asks "how many" only where there is a list or several lines', () => {
    expect(formLimited(form({ workflow: 'w' }))).toBe(false);
    expect(formLimited(form({ workflow: 'w', by: 'file' }))).toBe(true);
    expect(formLimited(form({ kind: 'terminals' }))).toBe(true);
    expect(formLimited(form({ kind: 'total' }))).toBe(false);
  });

  it('keeps the text filter for timelines and numbers only', () => {
    expect(formSpec(form({ text: ' timeout ' })).text).toBe('timeout');
    expect(formSpec(form({ kind: 'total', text: 'timeout' })).text).toBeUndefined();
  });

  it('takes no limit for a category trend (fbmcp-c refuses one)', () => {
    expect(
      formSpec(form({ kind: 'categoryTrend', workflow: 'w', category: 'fault' })).limit,
    ).toBeUndefined();
  });
});

describe('specToForm', () => {
  it('fills the form a spec was made from, so editing changes nothing until asked', () => {
    const specs: TileSpec[] = [
      { kind: 'timeline', title: 't', workflow: 'w', range: 'last_7d', by: 'terminal', limit: 5 },
      { kind: 'terminals', title: 't', range: 'last_24h', limit: 10, compare: 'previousPeriod' },
      {
        kind: 'attribute',
        title: 't',
        workflow: 'w',
        attr: 'latency',
        agg: 'max',
        text: 'card',
        from: '2026-11-29T00:00:00.000Z',
        to: '2026-12-03T00:00:00.000Z',
      },
    ];
    for (const spec of specs) {
      const { title: _, ...again } = formSpec(specToForm(spec));
      const { title: __, ...want } = spec;
      expect(again).toEqual(want);
    }
  });
});

describe('customDaysLabel', () => {
  const now = Date.parse('2026-12-06T12:00:00Z');
  it('leaves out this year, and keeps another', () => {
    expect(customDaysLabel('2026-11-29', '2026-12-05', now)).toMatch(/Nov.*Dec/);
    expect(customDaysLabel('2026-11-29', '2026-12-05', now)).not.toContain('2026');
    expect(customDaysLabel('2025-12-29', '2026-01-05', now)).toContain('2025');
  });
  it('is null for days out of order', () => {
    expect(customDaysLabel('2026-12-05', '2026-11-29', now)).toBeNull();
  });
});

describe('formReady', () => {
  const base: TileForm = {
    kind: 'ruleOutcomes',
    workflow: '',
    terminal: '',
    rule: '',
    category: '',
    attr: '',
    agg: 'avg',
    range: 'last_7d',
    compare: false,
    chart: '',
  };

  it('needs a workflow and a rule for rule tiles, nothing for events', () => {
    expect(formReady(base)).toBe(false);
    expect(formReady({ ...base, workflow: 'monitoring-errors' })).toBe(false);
    expect(formReady({ ...base, workflow: 'monitoring-errors', rule: 'payment' })).toBe(true);
    expect(formReady({ ...base, kind: 'total' })).toBe(true);
  });

  it('needs text for a note, nothing for the other status tiles', () => {
    expect(formReady({ ...base, kind: 'note' })).toBe(false);
    expect(formReady({ ...base, kind: 'note', note: '  ' })).toBe(false);
    expect(formReady({ ...base, kind: 'note', note: 'Hi' })).toBe(true);
    expect(formReady({ ...base, kind: 'agents' })).toBe(true);
  });
});

describe('applyFilters', () => {
  it('keeps every row of a measure tile without a range', () => {
    const m = {
      kind: 'measures' as const,
      title: 'Subjects per site',
      workflow: 'subject-directory',
      dimension: 'site',
    };
    expect(applyFilters(m, { range: 'last_7d' })).toEqual({ spec: m, kept: ['every row'] });
    const ranged = { ...m, range: 'last_30d' };
    expect(applyFilters(ranged, { range: 'last_7d' }).spec.range).toBe('last_7d');
  });

  const total: TileSpec = { kind: 'total', title: 'x', range: 'last_7d' };

  it('leaves a tile alone without filters', () => {
    expect(applyFilters(total, {})).toEqual({ spec: total, kept: [] });
  });

  it('sets the range, workflow and terminal of a tile that has none of its own', () => {
    expect(
      applyFilters(total, {
        range: 'last_24h',
        workflows: ['monitoring-errors'],
        terminal: 'T-013',
      }),
    ).toEqual({
      spec: { ...total, range: 'last_24h', workflow: 'monitoring-errors', terminal: 'T-013' },
      kept: [],
    });
  });

  it('keeps a fixed time, another workflow and another terminal, and says so', () => {
    const own: TileSpec = {
      kind: 'ruleOutcomes',
      title: 'x',
      workflow: 'printer-faults',
      rule: 'r',
      terminal: 'T-001',
      from: '2026-11-01T00:00:00Z',
      to: '2026-11-02T00:00:00Z',
    };
    const r = applyFilters(own, {
      range: 'last_24h',
      workflows: ['monitoring-errors'],
      terminal: 'T-013',
    });
    expect(r.spec).toEqual(own);
    expect(r.kept).toEqual([
      'its own time',
      'its own workflow, printer-faults',
      'its own source, T-001',
    ]);
  });

  it('drops the split by workflow once one workflow is picked', () => {
    const t: TileSpec = {
      kind: 'timeline',
      title: 'x',
      range: 'last_7d',
      by: 'workflow',
      limit: 8,
    };
    const s = applyFilters(t, { workflows: ['monitoring-errors'] }).spec;
    expect(s.by).toBeUndefined();
    expect(s.limit).toBeUndefined();
  });

  it('keeps a workflows tile on every workflow under a workflow filter', () => {
    const spec: TileSpec = { kind: 'workflows', title: 'w', range: 'last_7d' };
    expect(
      applyFilters(spec, { workflows: ['monitoring-errors'], range: 'last_24h' }).spec,
    ).toEqual({
      ...spec,
      range: 'last_24h',
    });
  });

  it('does not narrow top sources or categories to one terminal', () => {
    const t: TileSpec = { kind: 'terminals', title: 'x', range: 'last_7d' };
    expect(applyFilters(t, { terminal: 'T-013' })).toEqual({ spec: t, kept: [] });
    const c: TileSpec = { kind: 'categories', title: 'x', range: 'last_7d', category: 'fault' };
    expect(applyFilters(c, { terminal: 'T-013' })).toEqual({ spec: c, kept: [] });
  });
});

describe('status tiles', () => {
  it('follow only the workflow filter, and agents and notes not even that', () => {
    const f = { range: 'last_24h', workflows: ['monitoring-errors'], terminal: 'T-013' };
    const att: TileSpec = { kind: 'attention', title: 'x' };
    expect(applyFilters(att, f)).toEqual({
      spec: { ...att, workflow: 'monitoring-errors' },
      kept: [],
    });
    const agents: TileSpec = { kind: 'agents', title: 'x' };
    expect(applyFilters(agents, f)).toEqual({ spec: agents, kept: [] });
    const note: TileSpec = { kind: 'note', title: 'x', note: 'hi' };
    expect(applyFilters(note, f)).toEqual({ spec: note, kept: [] });
  });
});

describe('custom dates', () => {
  it('turns two UTC days, both included, into a fixed from–to', () => {
    expect(customRange('2026-08-01', '2026-08-07')).toEqual({
      from: '2026-08-01T00:00:00.000Z',
      to: '2026-08-08T00:00:00.000Z',
    });
    expect(customRange('2026-08-01', '2026-08-01')?.to).toBe('2026-08-02T00:00:00.000Z');
  });

  it('refuses a missing day, days out of order, and more than 366 days', () => {
    expect(customRange('', '2026-08-07')).toBeNull();
    expect(customRange('2026-08-07', '2026-08-01')).toBeNull();
    expect(customRange('2025-01-01', '2026-01-02')).toBeNull();
    expect(customRange('2025-01-01', '2026-01-01')).not.toBeNull();
  });

  it('gives the picked days back for the date inputs', () => {
    expect(customDays('2026-08-01T00:00:00Z', '2026-08-08T00:00:00Z')).toEqual({
      from: '2026-08-01',
      to: '2026-08-07',
    });
    expect(customDays(undefined, undefined)).toEqual({ from: '', to: '' });
  });
});

describe('olderData', () => {
  const end = Date.parse('2026-08-08T00:00:00Z') / 1000;

  it('offers the days up to the newest data when the range has none', () => {
    const o = olderData(end, NOW - 7 * 86_400, 7);
    expect(o).toMatchObject({ from: '2026-08-01', to: '2026-08-07' });
  });

  it('offers nothing when the range has data, or there is no data at all', () => {
    expect(olderData(NOW, NOW - 86_400, 7)).toBeNull();
    expect(olderData(null, NOW - 86_400, 7)).toBeNull();
  });

  it('ends on the day of the newest data when it ends inside a day', () => {
    const mid = Date.parse('2026-08-07T15:30:00Z') / 1000;
    expect(olderData(mid, NOW, 1)).toMatchObject({ from: '2026-08-07', to: '2026-08-07' });
  });
});

describe('fixed time in the form and the filter bar', () => {
  const form: TileForm = {
    kind: 'total',
    workflow: '',
    terminal: '',
    rule: '',
    category: '',
    attr: '',
    agg: 'avg',
    range: 'custom',
    from: '2026-08-01',
    to: '2026-08-07',
    compare: true,
    chart: '',
  };

  it('makes a tile with a fixed from–to and no range name', () => {
    const spec = formSpec(form);
    expect(spec.range).toBeUndefined();
    expect(spec.from).toBe('2026-08-01T00:00:00.000Z');
    expect(spec.to).toBe('2026-08-08T00:00:00.000Z');
  });

  it('is not ready until both days are set and in order', () => {
    expect(formReady(form)).toBe(true);
    expect(formReady({ ...form, to: '' })).toBe(false);
    expect(formReady({ ...form, from: '2026-08-09' })).toBe(false);
    // Status tiles have no time, so their dates do not matter.
    expect(formReady({ ...form, kind: 'agents', to: '' })).toBe(true);
  });

  it('gives fixed filter dates to tiles of a range name, and keeps a tile’s own fixed time', () => {
    const f = { from: '2026-08-01T00:00:00Z', to: '2026-08-08T00:00:00Z' };
    expect(hasFilters(f)).toBe(true);
    expect(applyFilters({ kind: 'total', title: 'x', range: 'last_7d' }, f).spec).toEqual({
      kind: 'total',
      title: 'x',
      ...f,
    });
    const own: TileSpec = {
      kind: 'total',
      title: 'x',
      from: '2026-11-01T00:00:00Z',
      to: '2026-11-02T00:00:00Z',
    };
    expect(applyFilters(own, f)).toEqual({ spec: own, kept: ['its own time'] });
    expect(applyFilters({ kind: 'runs', title: 'x' }, f).spec).toEqual({
      kind: 'runs',
      title: 'x',
    });
  });
});

describe('workflow sets', () => {
  it('reads a spec’s workflows as a list', () => {
    expect(specWorkflows({})).toEqual([]);
    expect(specWorkflows({ workflow: 'a' })).toEqual(['a']);
    expect(specWorkflows({ workflows: ['a', 'b'] })).toEqual(['a', 'b']);
    expect(specWorkflows({ workflow: null, workflows: [] })).toEqual([]);
  });

  it('writes a list as none, workflow or workflows', () => {
    expect(workflowFields([])).toEqual({});
    expect(workflowFields(['a'])).toEqual({ workflow: 'a' });
    expect(workflowFields(['a', 'b'])).toEqual({ workflows: ['a', 'b'] });
    expect(workflowFields(Array.from({ length: 21 }, (_, i) => `w${i}`))).toEqual({});
  });

  it('compares sets, not order', () => {
    expect(sameWorkflows(['a', 'b'], ['b', 'a'])).toBe(true);
    expect(sameWorkflows(['a'], ['a', 'b'])).toBe(false);
    expect(sameWorkflows([], [])).toBe(true);
  });

  it('names up to three, then counts', () => {
    expect(workflowsText([])).toBe('all workflows');
    expect(workflowsText(['a', 'b', 'c'])).toBe('a, b, c');
    expect(workflowsText(['a', 'b', 'c', 'd'])).toBe('4 workflows');
  });

  it('round-trips saved filters: one as workflow, a set as workflows', () => {
    expect(filtersFromSaved({ workflow: 'a' }).workflows).toEqual(['a']);
    expect(filtersFromSaved({ workflows: ['a', 'b'] }).workflows).toEqual(['a', 'b']);
    expect(filtersFromSaved(null).workflows).toBeUndefined();
    expect(savedFilters({ workflows: ['a'] })).toMatchObject({ workflow: 'a', workflows: null });
    expect(savedFilters({ workflows: ['a', 'b'] })).toMatchObject({
      workflow: null,
      workflows: ['a', 'b'],
    });
    expect(savedFilters({})).toMatchObject({ workflow: null, workflows: null });
  });

  it('builds a tile of a set from the form', () => {
    const form: TileForm = {
      kind: 'total',
      workflow: '',
      workflows: ['a', 'b'],
      terminal: '',
      rule: '',
      category: '',
      attr: '',
      agg: 'avg',
      range: 'last_7d',
      compare: false,
      chart: '',
    };
    expect(formSpec(form)).toEqual({
      kind: 'total',
      title: 'Events · a, b',
      range: 'last_7d',
      workflows: ['a', 'b'],
    });
    expect(formSpec({ ...form, kind: 'timeline' })).toMatchObject({ by: 'workflow' });
    expect(formSpec({ ...form, kind: 'workflows' })).toMatchObject({
      title: 'Workflows · a, b',
      workflows: ['a', 'b'],
    });
    // A category belongs to one workflow: the set is dropped.
    const cat = formSpec({ ...form, kind: 'categories', category: 'fault' });
    expect(cat.workflows).toBeUndefined();
    expect(formSpec({ ...form, kind: 'runs' })).toMatchObject({ workflows: ['a', 'b'] });
    expect(specToForm(formSpec(form)).workflows).toEqual(['a', 'b']);
  });
});

describe('applyFilters with a set', () => {
  const f = { workflows: ['a', 'b'] };

  it('gives the set to a tile of all workflows and keeps its split', () => {
    const t: TileSpec = {
      kind: 'timeline',
      title: 'x',
      range: 'last_7d',
      by: 'workflow',
      limit: 8,
    };
    expect(applyFilters(t, f)).toEqual({ spec: { ...t, workflows: ['a', 'b'] }, kept: [] });
  });

  it('follows the filter without a lock when the tile has the same set in another order', () => {
    const t: TileSpec = { kind: 'total', title: 'x', range: 'last_7d', workflows: ['b', 'a'] };
    expect(applyFilters(t, f)).toEqual({ spec: t, kept: [] });
  });

  it('keeps another workflow or set, and says so', () => {
    const one: TileSpec = { kind: 'total', title: 'x', range: 'last_7d', workflow: 'c' };
    expect(applyFilters(one, f).kept).toEqual(['its own workflow, c']);
    const set: TileSpec = { kind: 'total', title: 'x', range: 'last_7d', workflows: ['c', 'd'] };
    expect(applyFilters(set, f)).toEqual({ spec: set, kept: ['its own workflows, c, d'] });
  });

  it('narrows the heatmap to a set, not to one workflow', () => {
    const h: TileSpec = { kind: 'workflows', title: 'w', range: 'last_7d' };
    expect(applyFilters(h, f).spec.workflows).toEqual(['a', 'b']);
    expect(applyFilters(h, { workflows: ['a'] }).spec).toEqual(h);
  });

  it('counts as a filter', () => {
    expect(hasFilters(f)).toBe(true);
    expect(hasFilters({ workflows: [] })).toBe(false);
  });
});

describe('the tile form’s workflow picker', () => {
  it('is offered where numbers add up across workflows', () => {
    expect(takesWorkflowSet('total')).toBe(true);
    expect(takesWorkflowSet('workflows')).toBe(true);
    expect(takesWorkflowSet('runs')).toBe(true);
    expect(takesWorkflowSet('categories')).toBe(false);
    expect(takesWorkflowSet('ruleOutcomes')).toBe(false);
    expect(takesWorkflowSet('note')).toBe(false);
  });

  it('shows one, a set or all as picked', () => {
    expect(formPicked({ workflow: 'a' })).toEqual(['a']);
    expect(formPicked({ workflow: '', workflows: ['a', 'b'] })).toEqual(['a', 'b']);
    expect(formPicked({ workflow: '' })).toEqual([]);
  });

  it('writes the choice so a set can be removed again', () => {
    expect(pickedFields(['a'])).toEqual({ workflow: 'a', workflows: undefined });
    expect(pickedFields(['a', 'b'])).toEqual({ workflow: '', workflows: ['a', 'b'] });
    expect(pickedFields([])).toEqual({ workflow: '', workflows: undefined });
  });

  it('round-trips an edited tile of a set back to all workflows', () => {
    const f = specToForm({ kind: 'total', title: 'x', range: 'last_7d', workflows: ['a', 'b'] });
    expect(formPicked(f)).toEqual(['a', 'b']);
    const all = formSpec({ ...f, ...pickedFields([]) });
    expect(all.workflow).toBeUndefined();
    expect(all.workflows).toBeUndefined();
  });
});

describe('tile thresholds', () => {
  it('survive editing, and only the kinds that compare take them', () => {
    const thresholds = { eventsRatio: 4, failMin: 2 };
    const attention = specToForm({ kind: 'attention', title: 'Needs attention', thresholds });
    expect(formSpec(attention).thresholds).toEqual(thresholds);
    expect(formSpec({ ...attention, kind: 'workflows', range: 'today' }).thresholds).toEqual({
      eventsRatio: 4,
    });
    expect('thresholds' in formSpec({ ...attention, kind: 'total', range: 'today' })).toBe(false);
    expect('thresholds' in formSpec({ ...attention, thresholds: {} })).toBe(false);
    const stored = specToForm({ kind: 'attention', title: 'a', thresholds: null });
    expect('thresholds' in formSpec(stored)).toBe(false);
  });

  it('are carried through the filter bar', () => {
    const spec = { kind: 'attention', title: 'a', thresholds: { failMin: 2 } } as const;
    expect(applyFilters(spec, { workflows: ['atm'] }).spec.thresholds).toEqual({ failMin: 2 });
  });
});
