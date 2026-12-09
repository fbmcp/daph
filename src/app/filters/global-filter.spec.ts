// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { WorkflowDto } from '../api/generated/models';
import {
  carriedParams,
  cohortOnly,
  cohortQuery,
  conditionText,
  decodeWhere,
  encodeWhere,
  exactAttrs,
  fieldsOf,
  filterFromParams,
  filterToParams,
  fromSaved,
  isEmptyFilter,
  matches,
  reach,
  sameFilter,
  toSaved,
} from './global-filter';

const wf = (id: string, fields: Record<string, string>): WorkflowDto =>
  ({ id, dataset: { shape: 'records', fields } }) as unknown as WorkflowDto;

const students = wf('school-students', { student_id: 'id', school: 'dimension', age: 'measure', name: 'personal' });
const grades = wf('school-grades', { student_id: 'id', grade: 'measure', school: 'dimension', subject: 'dimension' });
const incidents = wf('school-incidents', { student_id: 'id', kind: 'dimension' });

describe('global filter URL', () => {
  it('round-trips values with separators and ranges', () => {
    const where = [
      { field: 'school', values: ['A;B', 'C|D', 'é'] },
      { field: 'age', min: 10, max: 12 },
      { field: 'grade', min: 12 },
    ];
    expect(decodeWhere(encodeWhere(where))).toEqual(where);
  });

  it('drops broken, empty and repeated conditions', () => {
    expect(decodeWhere('x;=a;bad field=1;school=;school=A;school=B;age=r:..')).toEqual([
      { field: 'school', values: ['A'] },
    ]);
    expect(encodeWhere([])).toBeNull();
  });

  it('reads and writes Explore’s own keys', () => {
    const f = filterFromParams({ range: '30d', wf: 'a, b,a', t: 'ATM1', where: 'school=A' });
    expect(f).toEqual({
      range: '30d',
      from: undefined,
      to: undefined,
      workflows: ['a', 'b'],
      terminal: 'ATM1',
      where: [{ field: 'school', values: ['A'] }],
    });
    expect(filterToParams(f)).toEqual({
      range: '30d',
      from: null,
      to: null,
      wf: 'a,b',
      t: 'ATM1',
      where: 'school=A',
    });
  });

  it('custom days win over a preset, and nothing is empty', () => {
    const f = filterFromParams({ range: '7d', from: '2026-01-01', to: '2026-02-01' });
    expect(filterToParams(f).range).toBeNull();
    expect(filterToParams(f).from).toBe('2026-01-01');
    expect(isEmptyFilter(filterFromParams({}))).toBe(true);
    expect(carriedParams(filterFromParams({ wf: 'a' }))).toEqual({ wf: 'a' });
  });
});

describe('applicability', () => {
  const all = [students, grades, incidents];

  it('lists dimensions and measures once, never personal fields', () => {
    const fields = fieldsOf(all);
    expect(fields.map((f) => f.field).sort()).toEqual(['age', 'grade', 'kind', 'school', 'subject']);
    expect(fields.find((f) => f.field === 'school')?.workflows).toEqual(['school-grades', 'school-students']);
  });

  it('says which workflows in view have the field', () => {
    expect(reach({ field: 'school', values: ['A'] }, all)).toEqual({
      has: ['school-students', 'school-grades'],
      of: 3,
    });
    expect(reach({ field: 'school', values: ['A'] }, [incidents]).has).toEqual([]);
  });

  it('matches values and ranges, never a missing value', () => {
    expect(matches({ field: 's', values: ['a'] }, 'A')).toBe(true);
    expect(matches({ field: 'a', min: 10, max: 12 }, '11')).toBe(true);
    expect(matches({ field: 'a', min: 10 }, 9)).toBe(false);
    expect(matches({ field: 'a', min: 10 }, null)).toBe(false);
    expect(matches({ field: 'a', min: 10 }, 'x')).toBe(false);
  });

  it('sends one exact value as Attrs and leaves the rest to the join', () => {
    const where = [
      { field: 'school', values: ['A'] },
      { field: 'grade', values: ['A', 'B'] },
      { field: 'age', min: 10, max: 12 },
    ];
    expect(exactAttrs(where)).toEqual({ school: 'A' });
    expect(exactAttrs(where, incidents)).toEqual({});
    expect(cohortOnly(where).map((c) => c.field)).toEqual(['grade', 'age']);
  });
});

describe('cohortQuery', () => {
  it('reads each field from the first linked workflow that has it', () => {
    const q = cohortQuery(
      [
        { field: 'school', values: ['A'] },
        { field: 'age', min: 10, max: 12 },
        { field: 'nope', values: ['x'] },
      ],
      [grades, students, incidents],
    );
    expect(q.used).toEqual([
      { field: 'school', workflow: 'school-grades' },
      { field: 'age', workflow: 'school-students' },
    ]);
    expect(q.skipped).toEqual(['nope']);
    expect(q.columns.map((c) => c.kind)).toEqual(['dimension', 'mean']);
    expect(q.where[1]).toEqual({ column: 'where_1', values: undefined, min: 10, max: 12 });
  });

  it('writes conditions in words', () => {
    expect(conditionText({ field: 'school', values: ['A', 'B'] })).toBe('school is A or B');
    expect(conditionText({ field: 'age', min: 10, max: 12 }, 'Age')).toBe('Age 10 to 12');
    expect(conditionText({ field: 'g', max: 5 })).toBe('g 5 or less');
  });
});

describe('saved filters', () => {
  it('round-trips through the stored form', () => {
    const f = filterFromParams({ range: '90d', wf: 'a', t: 'x', where: 'school=A;age=r:10..12' });
    expect(fromSaved(toSaved('Term', f))).toEqual(f);
  });

  it('knows the filter on screen whatever the order', () => {
    const a = filterFromParams({ wf: 'a,b', where: 'x=1;y=2' });
    const b = filterFromParams({ wf: 'b,a', where: 'y=2;x=1' });
    expect(sameFilter(a, b)).toBe(true);
    expect(sameFilter(a, filterFromParams({ wf: 'a' }))).toBe(false);
  });
});
