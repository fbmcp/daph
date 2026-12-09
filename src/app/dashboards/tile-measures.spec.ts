// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { JoinCellDto, JoinGroupDto, MeasureTotalDto } from '../api/generated/models';
import { chartOf, chartsOfSpec } from './tile-data';
import {
  crossGrid,
  cohortData,
  crossJoin,
  topJoin,
  groupedAgg,
  groupedJoin,
  groupedRanking,
  measureAgg,
  measureDays,
  measureRanking,
  measureSort,
  measureWhat,
  ordinalKey,
  rankBarPct,
  rankMax,
  spreadAxis,
  spreadPos,
} from './tile-measures';

const total = (
  value: string,
  n: number,
  mean: number | null,
  p90: number | null = null,
): MeasureTotalDto => ({
  value,
  n,
  mean,
  p90,
  p10: null,
  p50: null,
  min: null,
  max: null,
  sum: 0,
  invalid: 0,
  runs: 1,
});

describe('measure tiles', () => {
  it('count rows without a measure and average with one', () => {
    expect(measureAgg({})).toBe('n');
    expect(measureAgg({ measure: 'grade' })).toBe('avg');
    expect(measureWhat({ measure: 'grade', agg: 'p90' })).toBe('90th percentile of grade');
    expect(measureWhat({})).toBe('Rows');
  });

  it('rank by the value and leave out values without a number', () => {
    const rows = measureRanking(
      [total('Math', 395, 10.4), total('Portuguese', 649, 11.6), total('Art', 3, null)],
      'avg',
      10,
    );
    expect(rows.map((r) => r.name)).toEqual(['Portuguese', 'Math']);
    expect(measureRanking([total('', 686, 11)], 'n', 10)[0]).toEqual({
      name: 'All rows',
      value: 686,
      delta: null,
      low: null,
      high: null,
      n: 686,
    });
  });

  it('put values on a scale in the scale order, and keep highest first otherwise', () => {
    const study = measureRanking(
      [
        total('5-10 h', 100, 12.35),
        total('> 10 h', 30, 12.34),
        total('2-5 h', 300, 11.24),
        total('< 2 h', 200, 10.54),
      ],
      'avg',
      10,
    );
    expect(study.map((r) => r.name)).toEqual(['< 2 h', '2-5 h', '5-10 h', '> 10 h']);
    const mixed = measureRanking(
      [total('Higher', 5, 12), total('Primary', 5, 10), total('3', 5, 11)],
      'avg',
      10,
    );
    expect(mixed.map((r) => r.name)).toEqual(['Higher', '3', 'Primary']);
    expect(ordinalKey('< 2 h')).toBe(1.5);
    expect(ordinalKey('Higher')).toBeNull();
  });

  it('keep the 10th and 90th percentiles and fit an axis around them', () => {
    const rows = measureRanking([{ ...total('Math', 395, 10.4, 16), p10: 6 }], 'avg', 10);
    expect(rows[0]).toEqual({ name: 'Math', value: 10.4, delta: null, low: 6, high: 16, n: 395 });
    const axis = spreadAxis(rows);
    expect(axis).toEqual({ min: 6, max: 16 });
    expect(spreadPos(10.4, axis)).toBeCloseTo(44);
    expect(spreadAxis([{ name: 'a', value: 5, delta: null }])).toEqual({ min: 4, max: 6 });
    expect(spreadAxis([{ name: 'a', value: 10, delta: null }], 20)).toEqual({ min: 10, max: 20 });
  });

  it('scale rank bars against the true maximum even when ordered rows do not start with it', () => {
    const rows = [
      { name: 'none', value: 0, delta: null },
      { name: 'primary', value: 25, delta: null },
      { name: 'higher', value: 100, delta: null },
    ];
    const max = rankMax(rows);
    expect(max).toBe(100);
    expect(rankBarPct(rows[0].value, max)).toBe(0);
    expect(rankBarPct(rows[1].value, max)).toBe(25);
    expect(rankBarPct(rows[2].value, max)).toBe(100);
    expect(rankBarPct(0, 0)).toBe(0);
  });

  it('sort percentiles by group size on the server', () => {
    expect(measureSort('avg')).toBe('mean');
    expect(measureSort('p90')).toBe('n');
  });

  it('offer pie and donut only for values that add up', () => {
    expect(chartsOfSpec({ kind: 'measures', title: 't', measure: 'grade' })).toEqual([
      'bar',
      'spread',
      'table',
    ]);
    expect(chartsOfSpec({ kind: 'measures', title: 't' })).toContain('donut');
    expect(chartsOfSpec({ kind: 'measures', title: 't' })).not.toContain('spread');
    expect(chartOf({ kind: 'measures', title: 't', measure: 'grade', chart: 'pie' })).toBe('bar');
    expect(chartOf({ kind: 'measureSpread', title: 't', measure: 'grade' })).toBe('histogram');
  });

  it('read whole UTC days for a range', () => {
    expect(measureDays(null)).toEqual({});
    expect(measureDays({ from: 0, to: 86_400 * 2, days: 2, label: '' })).toEqual({
      From: '1970-01-01',
      To: '1970-01-03',
    });
  });
});

describe('measure tiles grouped by a linked workflow', () => {
  const group = (value: string | null, n: number, mean: number, median = mean): JoinGroupDto => ({
    value,
    subjects: n,
    stats: { value: { n, mean, median, min: mean - 1, max: mean + 1 } },
  });

  it('ask fbmcp-c for each subject’s average, grouped by the other workflow’s dimension', () => {
    const spec = {
      kind: 'measures' as const,
      title: 'Grade per school',
      workflow: 'school-grades',
      measure: 'grade',
      dimension: 'school',
      dimensionWorkflow: 'school-students',
    };
    expect(groupedJoin(spec, { From: '2026-01-01' })).toEqual({
      columns: [
        { name: 'value', workflow: 'school-grades', kind: 'mean', field: 'grade' },
        { name: 'group', workflow: 'school-students', kind: 'dimension', field: 'school' },
      ],
      groupBy: 'group',
      from: '2026-01-01',
      to: null,
    });
  });

  it('rank the groups by the agg over their subjects', () => {
    const groups = [group('MS', 234, 10.4), group('GP', 452, 11.5), group(null, 3, 9)];
    expect(groupedRanking(groups, 'avg', 10).map((r) => [r.name, r.value])).toEqual([
      ['GP', 11.5],
      ['MS', 10.4],
      ['No value', 9],
    ]);
    expect(groupedRanking(groups, 'n', 1).map((r) => [r.name, r.value])).toEqual([['GP', 452]]);
    expect(groupedRanking(groups, 'max', 10)[0].value).toBe(12.5);
    expect(groupedAgg({})).toBe('avg');
    expect(groupedAgg({ agg: 'median' })).toBe('median');
    expect(groupedAgg({ agg: 'p90' })).toBe('avg');
  });

  it('draw a bar or a table; a pie only for the subjects’ count; never a spread', () => {
    const spec = {
      kind: 'measures' as const,
      title: 't',
      workflow: 'g',
      measure: 'grade',
      dimension: 'school',
      dimensionWorkflow: 's',
    };
    expect(chartsOfSpec(spec)).toEqual(['bar', 'table']);
    expect(chartsOfSpec({ ...spec, agg: 'n' })).toEqual(['bar', 'table', 'pie', 'donut']);
  });
});

describe('two-factor tiles', () => {
  const cell = (
    value: string | null,
    value2: string | null,
    subjects: number,
    mean: number,
  ): JoinCellDto => ({
    value,
    value2,
    subjects,
    stats: { value: { n: subjects, mean, median: mean, min: mean, max: mean } },
  });

  it('join the measure with both dimensions, each from its own workflow', () => {
    const j = crossJoin(
      {
        kind: 'measures',
        title: 't',
        workflow: 'grades',
        measure: 'grade',
        dimension: 'studytime',
        dimension2: 'Medu',
        dimension2Workflow: 'students',
      },
      {},
    );
    expect(j.columns?.map((c) => [c.name, c.workflow, c.kind, c.field])).toEqual([
      ['value', 'grades', 'mean', 'grade'],
      ['group', 'grades', 'dimension', 'studytime'],
      ['group2', 'students', 'dimension', 'Medu'],
    ]);
    expect([j.groupBy, j.groupBy2]).toEqual(['group', 'group2']);
  });

  it('keep the largest groups of a wide grid and say how many were left out', () => {
    const wide = [
      cell('a', 'x', 50, 10),
      cell('b', 'x', 30, 11),
      cell('c', 'x', 2, 12),
      cell('a', 'y', 20, 9),
    ];
    const g = crossGrid(wide, 10, 'avg', { row: 'r', col: 'c' }, { rows: 2, cols: 5 });
    expect(g.rows.sort()).toEqual(['a', 'b']);
    expect(g.leftOut).toBe(1);
  });

  it('follow the order a workflow gives a dimension, with unlisted values last', () => {
    const order = ['none', 'primary', 'higher'];
    const rows = measureRanking(
      [total('higher', 5, 12), total('other', 5, 20), total('none', 5, 9), total('primary', 5, 10)],
      'avg',
      10,
      order,
    );
    expect(rows.map((r) => r.name)).toEqual(['none', 'primary', 'higher', 'other']);
    const g = crossGrid(
      [cell('x', 'higher', 5, 12), cell('x', 'none', 5, 9)],
      10,
      'avg',
      { row: 'r', col: 'c' },
      undefined,
      { cols: order },
    );
    expect(g.cols).toEqual(['none', 'higher']);
  });

  it('lay the cells out in scale order, leave unknown pairs empty and drop subjects without a value', () => {
    const g = crossGrid(
      [
        cell('2-5 h', 'Higher', 10, 12),
        cell('< 2 h', 'Higher', 4, 11),
        cell('< 2 h', 'Primary', 30, 9),
        cell(null, 'Higher', 5, 1),
        cell('2-5 h', null, 5, 1),
      ],
      11,
      'avg',
      { row: 'studytime', col: 'Medu' },
    );
    // Rows follow the scale; columns have no scale, so lowest average first.
    expect(g.rows).toEqual(['< 2 h', '2-5 h']);
    expect(g.cols).toEqual(['Primary', 'Higher']);
    expect(g.values).toEqual([
      [9, 11],
      [null, 12],
    ]);
    expect(g.n).toEqual([
      [30, 4],
      [null, 10],
    ]);
    expect(g.overall).toBe(11);
  });
});

describe('who the best are', () => {
  const group = (value: string | null, subjects: number): JoinGroupDto => ({
    value,
    subjects,
    stats: {},
  });

  it('ask for the top subjects by their average, grouped by the factor', () => {
    const j = topJoin(
      {
        kind: 'measures',
        title: 't',
        workflow: 'grades',
        measure: 'grade',
        dimension: 'Medu',
        dimensionWorkflow: 'students',
        top: 10,
      },
      {},
    );
    expect([j.groupBy, j.sort, j.desc, j.top]).toEqual(['group', 'value', true, 10]);
    expect(j.columns?.[1]).toMatchObject({
      workflow: 'students',
      field: 'Medu',
      kind: 'dimension',
    });
  });

  it('put the top group next to everyone, most common among the best first', () => {
    const c = cohortData(
      [group('Higher', 27), group('Primary', 40), group('Secondary', 33)],
      {
        subjects: 10,
        groups: [
          { value: 'Higher', subjects: 7 },
          { value: 'Secondary', subjects: 3 },
        ],
      },
      10,
      { factor: 'Medu', measure: 'grade' },
    );
    expect(c.rows.map((r) => [r.name, r.all, r.top])).toEqual([
      ['Higher', 27, 7],
      ['Secondary', 33, 3],
      ['Primary', 40, 0],
    ]);
    expect([c.allTotal, c.topTotal, c.topLabel]).toEqual([100, 10, 'Top 10 by grade']);
  });
});
