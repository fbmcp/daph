// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { datasetOf } from '../core/dataset';
import {
  answer,
  byBand,
  chunkColumns,
  columnsOf,
  formatMetric,
  pairs,
  pearson,
  scaleFor,
  strength,
  type Column,
  type Group,
} from './compare';

const grade: Column = {
  name: 'g',
  label: 'g',
  workflow: 'grades',
  kind: 'mean',
  field: 'grade',
  numeric: true,
};
const incidents: Column = {
  name: 'i',
  label: 'i',
  workflow: 'incidents',
  kind: 'count',
  numeric: true,
};
const sex: Column = {
  name: 's',
  label: 's',
  workflow: 'students',
  kind: 'dimension',
  field: 'sex',
  numeric: false,
};
const row = (subject: string, values: Record<string, unknown>) => ({ subject, values });

describe('compare', () => {
  it('lists the row count, each measure and each dimension but not the subject or personal fields', () => {
    const d = datasetOf({
      dataset: {
        shape: 'records',
        subject: { field: 'student_id', label: 'Student' },
        fields: { student_id: 'dimension', sex: 'dimension', name: 'personal', age: 'measure' },
      },
    });
    expect(
      columnsOf('students', d, { one: 'student', many: 'students' }).map((c) => c.name),
    ).toEqual(['students.count', 'students.mean.age', 'students.dimension.sex']);
  });

  it('reads a missing row count as 0 and drops subjects without a grade', () => {
    const r = pairs([row('a', { g: 14, i: null }), row('b', { g: null, i: 2 })], grade, incidents);
    expect(r.pairs).toEqual([{ subject: 'a', x: 14, y: 0 }]);
    expect(r.left).toEqual({ total: 2, used: 1, noX: 1, noY: 0 });
  });

  it('finds a perfect and no correlation', () => {
    expect(pearson([1, 2, 3, 4], [2, 4, 6, 8])).toBeCloseTo(1);
    expect(pearson([1, 2, 3], [5, 5, 5])).toBeNull();
    expect(pearson([1, 2], [1, 2])).toBeNull();
    expect(strength(-0.02)).toBe('No relation');
    expect(strength(0.4)).toBe('A moderate positive relation');
  });

  it('cuts subjects into bands of about equal size and keeps equal values together', () => {
    const ps = Array.from({ length: 10 }, (_, i) => ({
      subject: `s${i}`,
      x: i < 6 ? 10 : i,
      y: i,
    }));
    const bands = byBand(ps, 5);
    expect(bands.at(-1)!.n).toBe(6);
    expect(bands.reduce((a, b) => a + b.n, 0)).toBe(10);
  });

  it('shows the share with incidents per grade band', () => {
    const items = Array.from({ length: 10 }, (_, i) => row(`s${i}`, { g: i, i: i < 5 ? 1 : null }));
    const a = answer(items, grade, incidents);
    expect(a.mode).toBe('bands');
    expect(a.groups[0].shareAbove0).toBe(1);
    expect(a.groups.at(-1)!.shareAbove0).toBe(0);
    expect(a.r).toBeLessThan(0);
  });

  it('groups by category with mean and quartiles', () => {
    const a = answer(
      [row('a', { s: 'F', g: 10 }), row('b', { s: 'F', g: 14 }), row('c', { s: 'M', g: 12 })],
      sex,
      { ...grade, name: 'g' },
    );
    expect(a.mode).toBe('categories');
    expect(a.groups[0]).toMatchObject({ label: 'F', n: 2, mean: 12, median: 12 });
  });

  it('puts date texts in months, oldest first', () => {
    const date = { ...sex, name: 'd' };
    const a = answer(
      [
        row('a', { d: '2025-09-02', g: 1 }),
        row('b', { d: '2025-08-20', g: 3 }),
        row('c', { d: '2025-08-30', g: 5 }),
      ],
      date,
      grade,
    );
    expect(a.groups.map((g) => g.label)).toEqual(['2025-08', '2025-09']);
    expect(a.groups[0].mean).toBe(4);
  });

  it('anchors scaleFor at zero for positive data, covers IQR and mean, and handles negatives and zeros', () => {
    const mk = (q1: number, mean: number, q3: number): Group => ({
      label: 'g',
      n: 10,
      mean,
      sd: 1,
      q1,
      median: mean,
      q3,
      shareAbove0: 1,
      subjects: [],
    });
    expect(scaleFor([mk(0, 2.724, 4), mk(0, 2.45, 4)], 2.71)).toEqual({ min: 0, max: 4 });
    expect(scaleFor([mk(1, 5.2, 4)], 5.2)).toEqual({ min: 0, max: 6 });
    expect(scaleFor([mk(-3.2, -1, 1.4)], 0)).toEqual({ min: -5, max: 2 });
    expect(scaleFor([mk(0, 0, 0)], 0)).toEqual({ min: 0, max: 1 });
  });

  it('reports little difference with a small-sample caution for imbalanced groups with overlapping spreads', () => {
    const paid: Column = {
      name: 'grades.dimension.paid_classes',
      label: 'paid classes · grades',
      shortLabel: 'paid classes',
      workflow: 'grades',
      kind: 'dimension',
      field: 'paid_classes',
      numeric: false,
    };
    const incCount: Column = {
      name: 'incidents.count',
      label: 'number of incidents · incidents',
      shortLabel: 'incidents',
      one: 'incident',
      many: 'incidents',
      workflow: 'incidents',
      kind: 'count',
      numeric: true,
    };
    const patternNo = [0, 0, 1, 2, 3, 4, 9]; // ~2.71 mean, wide spread
    const patternYes = [0, 1, 2, 3, 6]; // 2.40 mean
    const items = [
      ...Array.from({ length: 646 }, (_, i) =>
        row(`n${i}`, { [paid.name]: 'No', [incCount.name]: patternNo[i % patternNo.length] }),
      ),
      ...Array.from({ length: 40 }, (_, i) =>
        row(`y${i}`, { [paid.name]: 'Yes', [incCount.name]: patternYes[i % patternYes.length] }),
      ),
    ];
    const a = answer(items, paid, incCount, 'students');
    expect(a.verdict.tone).toBe('neutral');
    expect(a.verdict.headline).toBe('Little difference between No and Yes');
    expect(a.verdict.caution).toContain('Yes has only 40 students');
  });

  it('flags a clear signal between well-separated groups, identical groups, and single groups', () => {
    const grp: Column = {
      name: 'g.dim',
      label: 'group',
      shortLabel: 'group',
      workflow: 'w',
      kind: 'dimension',
      field: 'dim',
      numeric: false,
    };
    const score: Column = {
      name: 'w.mean.score',
      label: 'score (average) · w',
      shortLabel: 'score',
      workflow: 'w',
      kind: 'mean',
      field: 'score',
      numeric: true,
    };
    const separated = [
      ...Array.from({ length: 30 }, (_, i) =>
        row(`a${i}`, { [grp.name]: 'High', [score.name]: 16 + (i % 3) }),
      ),
      ...Array.from({ length: 30 }, (_, i) =>
        row(`b${i}`, { [grp.name]: 'Low', [score.name]: 8 + (i % 3) }),
      ),
    ];
    const sig = answer(separated, grp, score);
    expect(sig.verdict.tone).toBe('signal');
    expect(sig.verdict.headline).toBe('High has a higher average score than Low');
    expect(sig.verdict.caution).toBeUndefined();

    const tied = [
      row('a1', { [grp.name]: 'A', [score.name]: 10 }),
      row('a2', { [grp.name]: 'A', [score.name]: 14 }),
      row('b1', { [grp.name]: 'B', [score.name]: 10 }),
      row('b2', { [grp.name]: 'B', [score.name]: 14 }),
    ];
    const eq = answer(tied, grp, score);
    expect(eq.verdict.tone).toBe('neutral');
    expect(eq.verdict.headline).toBe('No difference between A and B');

    const single = answer([row('a1', { [grp.name]: 'Only', [score.name]: 12 })], grp, score);
    expect(single.verdict.tone).toBe('neutral');
    expect(single.verdict.headline).toBe('Only one group');
  });

  it('summarizes numeric band comparisons with correlation and band averages', () => {
    const gCol: Column = { ...grade, shortLabel: 'grade' };
    const iCol: Column = {
      ...incidents,
      shortLabel: 'incidents',
      one: 'incident',
      many: 'incidents',
    };
    const items = Array.from({ length: 20 }, (_, i) => row(`s${i}`, { g: i + 1, i: 20 - i }));
    const a = answer(items, gCol, iCol, 'students');
    expect(a.mode).toBe('bands');
    expect(a.verdict.tone).toBe('signal');
    expect(a.verdict.headline).toBe('A strong negative relation');
    expect(a.verdict.detail).toContain('Lowest band');
    expect(a.verdict.detail).toContain('highest band');
  });

  it('orders categorical groups using dataset.order when configured', () => {
    const d = datasetOf({
      dataset: {
        shape: 'records',
        subject: { field: 'id', label: 'Student' },
        fields: { id: 'dimension', level: 'dimension', score: 'measure' },
        order: { level: ['low', 'medium', 'high'] },
      },
    });
    const cols = columnsOf('w', d, { one: 'row', many: 'rows' });
    const levelCol = cols.find((c) => c.field === 'level')!;
    const scoreCol = cols.find((c) => c.field === 'score')!;
    const a = answer(
      [
        row('1', { [levelCol.name]: 'high', [scoreCol.name]: 90 }),
        row('2', { [levelCol.name]: 'high', [scoreCol.name]: 92 }),
        row('3', { [levelCol.name]: 'high', [scoreCol.name]: 94 }),
        row('4', { [levelCol.name]: 'low', [scoreCol.name]: 60 }),
        row('5', { [levelCol.name]: 'medium', [scoreCol.name]: 75 }),
        row('6', { [levelCol.name]: 'medium', [scoreCol.name]: 77 }),
      ],
      levelCol,
      scoreCol,
    );
    expect(a.groups.map((g) => g.label)).toEqual(['low', 'medium', 'high']);
  });

  it('formats metrics cleanly across integers, decimals, tiny numbers, and FieldMeta', () => {
    expect(formatMetric(4)).toBe('4');
    expect(formatMetric(2.724)).toBe('2.72');
    expect(formatMetric(0.0042)).toBe('0.0042');
    expect(formatMetric(NaN)).toBe('—');
    expect(
      formatMetric(0.75, {
        ...grade,
        meta: { role: 'measure', format: 'percent', unit: 'ratio' },
      }),
    ).toBe('75%');
    expect(
      formatMetric(12.345, {
        ...grade,
        meta: { role: 'measure', unit: 'pts' },
      }),
    ).toBe('12.35 pts');
  });

  it('splits candidate columns into batches of at most 7', () => {
    const cols = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ ...incidents, name: `c${i}` }));
    expect(chunkColumns(cols(0))).toEqual([]);
    expect(chunkColumns(cols(5)).map((b) => b.length)).toEqual([5]);
    expect(chunkColumns(cols(7)).map((b) => b.length)).toEqual([7]);
    expect(chunkColumns(cols(8)).map((b) => b.length)).toEqual([7, 1]);
    expect(chunkColumns(cols(15)).map((b) => b.length)).toEqual([7, 7, 1]);
  });

  it('ignores rows that only carry values of other columns in a multi-column batch', () => {
    const other: Column = { ...incidents, name: 'o', workflow: 'other' };
    const items = [
      row('a', { g: 10, i: 2, o: null }),
      row('b', { g: null, i: null, o: 5 }),
      row('c', { g: 12, i: null, o: null }),
    ];
    const r = pairs(items, grade, incidents);
    expect(r.left.total).toBe(2);
    expect(r.left.noX).toBe(0);
    expect(r.pairs.map((p) => p.subject)).toEqual(['a', 'c']);
    expect(other.name).toBe('o');
  });

  it('marks strong correlations related and noise unrelated, in step with the verdict tone', () => {
    const strong = Array.from({ length: 40 }, (_, i) => row(`s${i}`, { g: i, i: 40 - i }));
    const a = answer(strong, grade, incidents);
    expect(a.relevance.related).toBe(true);
    expect(a.relevance.tier).toBe('strong');
    expect(a.verdict.tone).toBe('signal');

    const noise = Array.from({ length: 40 }, (_, i) => row(`s${i}`, { g: i, i: (i * 7) % 5 }));
    const b = answer(noise, grade, incidents);
    expect(b.relevance.related).toBe(false);
    expect(b.relevance.score).toBe(0);
    expect(b.verdict.tone).toBe('neutral');
  });

  it('marks categories related only when two populated groups clearly differ', () => {
    const score: Column = { ...grade, name: 'sc' };
    const mk = (label: string, n: number, base: number) =>
      Array.from({ length: n }, (_, i) => row(`${label}${i}`, { s: label, sc: base + (i % 3) }));

    const clear = answer([...mk('A', 30, 10), ...mk('B', 30, 20)], sex, score);
    expect(clear.relevance.related).toBe(true);
    expect(clear.relevance.score).toBeGreaterThan(0);
    expect(clear.verdict.tone).toBe('signal');

    const same = answer([...mk('A', 30, 10), ...mk('B', 30, 10)], sex, score);
    expect(same.relevance.related).toBe(false);
    expect(same.verdict.tone).toBe('neutral');

    // A single-member outlier group must not hide a real difference between two populated groups.
    const withOutlier = answer(
      [...mk('A', 30, 10), ...mk('B', 30, 20), ...mk('Z', 1, 100)],
      sex,
      score,
    );
    expect(withOutlier.relevance.related).toBe(true);
    expect(withOutlier.verdict.tone).toBe('signal');
  });
});
