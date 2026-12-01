// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { Histogram } from '../core/data';
import {
  collectWorkflowIds,
  DAY,
  dailyChart,
  dateParam,
  histogramChart,
  isoParam,
  latestWindow,
  mergeHistograms,
  parseWorkflows,
  resolveRange,
  toggleWorkflow,
  widthLabel,
} from './view';

const NOW = Date.parse('2026-12-01T10:07:00Z') / 1000;

describe('resolveRange', () => {
  it('uses the range in the URL', () => {
    expect(resolveRange('2026-11-11T00:00:00Z', '2026-11-12T00:00:00Z', '30d', NOW)).toEqual({
      from: Date.parse('2026-11-11T00:00:00Z') / 1000,
      to: Date.parse('2026-11-12T00:00:00Z') / 1000,
    });
  });

  it('snaps daily presets to whole UTC days, ending with today', () => {
    const r = resolveRange(undefined, undefined, '7d', NOW);
    expect(isoParam(r.from)).toBe('2026-11-25T00:00:00Z');
    expect(isoParam(r.to)).toBe('2026-12-02T00:00:00Z');
  });

  it('ends short presets now', () => {
    expect(resolveRange(undefined, undefined, '24h', NOW)).toEqual({ from: NOW - DAY, to: NOW });
  });

  it('falls back to 30 days for an unknown preset or a backwards range', () => {
    expect(
      resolveRange('2026-11-12T00:00:00Z', '2026-11-11T00:00:00Z', 'nope', NOW).to -
        resolveRange(undefined, undefined, 'nope', NOW).from,
    ).toBe(30 * DAY);
  });
});

describe('dailyChart', () => {
  const range = {
    from: Date.parse('2026-11-28T00:00:00Z') / 1000,
    to: Date.parse('2026-12-01T00:00:00Z') / 1000,
  };
  const total = (day: string | null, matched: number, terminal: string | null = null) => ({
    day,
    matched,
    terminal,
    runs: 1,
    firstTs: null,
    lastTs: null,
  });

  it('puts each day in its bucket, one series per workflow, biggest first', () => {
    const c = dailyChart(
      [
        { label: 'small', totals: [total('2026-11-29', 2)] },
        {
          label: 'big',
          totals: [total('2026-11-28', 5), total('2026-11-30', 7), total('2026-11-30', 1)],
        },
      ],
      range,
    );
    expect(c.bucketSeconds).toBe(DAY);
    expect(Array.from(c.x)).toEqual([range.from, range.from + DAY, range.from + 2 * DAY]);
    expect(c.series.map((s) => s.label)).toEqual(['big', 'small']);
    expect(Array.from(c.series[0].counts)).toEqual([5, 0, 8]);
    expect(Array.from(c.series[1].counts)).toEqual([0, 2, 0]);
  });

  it('leaves out "nothing found" rows (no day) and days outside the range', () => {
    const c = dailyChart(
      [{ label: 'wf', totals: [total(null, 0, 'T-1'), total('2026-12-05', 9)] }],
      range,
    );
    expect(Array.from(c.series[0].counts)).toEqual([0, 0, 0]);
  });
});

describe('histogramChart', () => {
  const h = (keys: (string | null)[]): Histogram => ({
    x: new Float64Array([0, 60]),
    bucketSeconds: 60,
    total: 0,
    series: keys.map((key) => ({ key, total: 1, counts: new Float64Array([1, 0]) })),
  });

  it('calls the keyless series "Other" when there are others, and "Matches" when it is the only one', () => {
    expect(histogramChart(h(['a', null])).series.map((s) => [s.label, !!s.other])).toEqual([
      ['a', false],
      ['Other', true],
    ]);
    expect(histogramChart(h([null])).series.map((s) => [s.label, !!s.other])).toEqual([
      ['Matches', false],
    ]);
  });
});

describe('widthLabel', () => {
  it('reads like a person would say it', () => {
    expect(widthLabel(30)).toBe('30 s');
    expect(widthLabel(300)).toBe('5 min');
    expect(widthLabel(7200)).toBe('2 h');
    expect(widthLabel(DAY)).toBe('1 day');
    expect(widthLabel(7 * DAY)).toBe('7 days');
  });
});

describe('multi-workflow helpers', () => {
  const all = ['errors', 'exceptions', 'warnings'];

  it('parses and deduplicates comma-separated workflows', () => {
    expect(parseWorkflows(undefined)).toEqual([]);
    expect(parseWorkflows('errors, warnings , errors')).toEqual(['errors', 'warnings']);
  });

  it('toggles workflows on and off, collapsing to null when all are active', () => {
    expect(toggleWorkflow([], all, 'warnings')).toEqual(['errors', 'exceptions']);
    expect(toggleWorkflow(['errors', 'exceptions'], all, 'warnings')).toBeNull();
    expect(toggleWorkflow(['errors', 'exceptions'], all, 'errors')).toEqual(['exceptions']);
    expect(toggleWorkflow(['exceptions'], all, 'exceptions')).toBeNull();
  });

  it('merges per-workflow histograms into one multi-series histogram sorted by total', () => {
    const mk = (counts: number[]): Histogram => ({
      x: new Float64Array([0, 60]),
      bucketSeconds: 60,
      total: counts.reduce((a, b) => a + b, 0),
      series: [{ key: null, total: counts.reduce((a, b) => a + b, 0), counts: new Float64Array(counts) }],
    });
    const merged = mergeHistograms([
      { label: 'warnings', histogram: mk([1, 2]) },
      { label: 'errors', histogram: mk([5, 5]) },
    ]);
    expect(merged.total).toBe(13);
    expect(merged.series.map((s) => s.key)).toEqual(['errors', 'warnings']);
    expect(Array.from(merged.series[0].counts)).toEqual([5, 5]);
  });

  it('collects deduplicated sorted workflow IDs across configured and observed lists', () => {
    expect(collectWorkflowIds(['b', 'a'], ['c', 'a'], ['d', ''])).toEqual(['a', 'b', 'c', 'd']);
    expect(collectWorkflowIds([], ['wf-2', 'wf-1'])).toEqual(['wf-1', 'wf-2']);
  });
});

describe('latestWindow & dateParam', () => {
  it('formats UTC dates for date inputs', () => {
    expect(dateParam(Date.parse('2025-05-15T23:00:06Z') / 1000)).toBe('2025-05-15');
  });

  it('picks latest 24h ending at lastTs when summaries have no day', () => {
    const win = latestWindow(
      [{ day: null, terminal: null, matched: 100, runs: 1, firstTs: '2025-04-29T23:00:01Z', lastTs: '2025-05-15T23:00:06Z' }],
      30 * DAY,
    );
    expect(win).not.toBeNull();
    expect(isoParam(win!.to)).toBe('2025-05-15T23:01:00Z');
    expect(win!.to - win!.from).toBe(DAY);
  });
});
