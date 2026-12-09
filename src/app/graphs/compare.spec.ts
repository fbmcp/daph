// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { datasetOf } from '../core/dataset';
import { answer, byBand, columnsOf, pairs, pearson, strength, type Column } from './compare';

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
});
