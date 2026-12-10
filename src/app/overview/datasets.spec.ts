// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { MeasureTotalDto } from '../api/generated/models';
import { datasetOf, isTimed, rowWords } from '../core/dataset';
import { eventSignals } from './attention';
import { datasetHeadline, exportSignals, mainMeasure, peerSignals } from './datasets';

const grades = datasetOf({
  dataset: {
    shape: 'measurements',
    mode: 'snapshot',
    fields: { subject_id: 'id', subject: 'dimension', score: 'measure' },
    labels: { one: 'score', many: 'grades' },
  },
});

const total: MeasureTotalDto = {
  value: '',
  n: 3132,
  invalid: 0,
  sum: 0,
  mean: 11.2,
  min: 0,
  max: 20,
  p10: 8,
  p50: 11,
  p90: 16,
  runs: 1,
};

describe('datasets on the Overview', () => {
  it('compare only appended events with a usual day', () => {
    expect(isTimed(datasetOf({ dataset: null }))).toBe(true);
    expect(isTimed(grades)).toBe(false);
    expect(isTimed(datasetOf({ dataset: { shape: 'events', mode: 'snapshot' } }))).toBe(false);
    const w = {
      id: 'subject-scores',
      days: [1, 1, 1],
      last24h: 3000,
      terminals24h: [{ terminal: 'x', count: 3000 }],
      terminalBaseline: { x: 3 },
    };
    expect(eventSignals(w).length).toBeGreaterThan(0);
    expect(eventSignals({ ...w, timed: false })).toEqual([]);
  });

  it('use the dataset words, else event and events', () => {
    expect(rowWords([grades])).toEqual({ one: 'score', many: 'grades' });
    expect(rowWords([datasetOf({ dataset: null })])).toEqual({ one: 'event', many: 'events' });
    expect(rowWords([grades, datasetOf({ dataset: null })])).toEqual({ one: 'row', many: 'rows' });
  });

  it('show a snapshot of measurements by its rows, average and middle 80%', () => {
    expect(mainMeasure(grades)).toBe('score');
    const h = datasetHeadline(
      {
        id: 'subject-scores',
        description: null,
        dataset: grades,
        snapshot: { runId: 'r', at: '2026-12-09T00:32:03Z', rows: 3132 },
      },
      total,
    );
    expect(h.badge).toBe('Snapshot · Measurements');
    expect(h.nums).toEqual([
      { label: 'Scores', value: '3,132' },
      { label: 'Average score', value: '11.2' },
      { label: 'Middle 80%', value: '8–16' },
    ]);
    expect(h.when).toBe('As of the export of 9 Dec 2026, 00:32 UTC');
  });

  it('say what changed since the last export, when it is large enough', () => {
    const change = (
      dimension: string,
      value: string,
      measure: string,
      beforeN: number | null,
      afterN: number | null,
      beforeMean: number | null,
      afterMean: number | null,
      score: number,
    ) => ({ dimension, value, measure, beforeN, afterN, beforeMean, afterMean, score });
    const signals = exportSignals('subject-scores', grades, {
      previous: { runId: 'a', at: '2026-12-01T00:00:00Z', rows: 3132 },
      current: { runId: 'b', at: '2026-12-09T00:00:00Z', rows: 3140 },
      items: [
        change('subject', 'Art', '', null, 30, null, null, 30),
        change('', '', 'score', 3132, 3140, 10.4, 9.1, 0.125),
        change('subject', 'Math', 'score', 395, 400, 10.4, 10.0, 0.04),
      ],
    });
    expect(signals.map((s) => s.short)).toEqual([
      'Art (subject): new, 30 grades',
      'Average score fell from 10.4 to 9.1 (−13%)',
    ]);
    expect(signals[0].link).toEqual({
      path: ['/explore'],
      query: { wf: 'subject-scores', dim: 'subject' },
    });
    expect(signals[1].link).toEqual({
      path: ['/explore'],
      query: { wf: 'subject-scores', m: 'score' },
    });
    expect(exportSignals('x', grades, { previous: null, current: null, items: [] })).toEqual([]);
  });

  it('name the values far from the others', () => {
    const v = (value: string, n: number, mean: number) => ({ ...total, value, n, mean });
    const signals = peerSignals('subject-scores', 'score', 'subject', total, [
      v('Math', 395, 6.5),
      v('Portuguese', 649, 11.9),
      v('Art', 5, 2),
    ]);
    expect(signals.map((s) => s.short)).toEqual([
      'Math (subject): average score 6.5, far below the 11.2 of all',
    ]);
    expect(signals[0].link).toEqual({
      path: ['/explore'],
      query: { wf: 'subject-scores', m: 'score', dim: 'subject' },
    });
  });
});
