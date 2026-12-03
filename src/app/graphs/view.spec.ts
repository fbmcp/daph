// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { RowDto } from '../api/generated/models';
import { Histogram } from '../core/data';
import {
  categoryChart,
  categoryParam,
  collectWorkflowIds,
  DAY,
  dailyChart,
  dateParam,
  formatRowTime,
  histogramChart,
  isoParam,
  latestWindow,
  mergeCategoryTops,
  mergeHistograms,
  mergeSeries,
  parseCategory,
  pageBounds,
  parseWorkflows,
  resolveRange,
  resolveRowDateRange,
  summarizeRow,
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
      series: [
        { key: null, total: counts.reduce((a, b) => a + b, 0), counts: new Float64Array(counts) },
      ],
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
      [
        {
          day: null,
          terminal: null,
          matched: 100,
          runs: 1,
          firstTs: '2025-04-29T23:00:01Z',
          lastTs: '2025-05-15T23:00:06Z',
        },
      ],
      30 * DAY,
    );
    expect(win).not.toBeNull();
    expect(isoParam(win!.to)).toBe('2025-05-15T23:01:00Z');
    expect(win!.to - win!.from).toBe(DAY);
  });
});

function rowFixture(partial: Partial<RowDto>): RowDto {
  return {
    id: 1,
    receivedAt: '2025-05-15T23:00:02Z',
    runId: 'run-1',
    instance: 'agent-1',
    cycleId: 'C1',
    backupDir: '/b',
    workflow: 'always-on-errors',
    workflowRevision: 1,
    configHash: 'sha256:abc',
    terminal: '0891',
    archive: 'a.zip',
    innerArchive: '',
    file: 'a.log',
    line: 1,
    raw: '<Z><Q>2025-05-15T23:00:01.194</Q></Z>',
    ts: '2025-05-15T23:00:01.194Z',
    eventTs: null,
    eventDate: null,
    eventTime: null,
    attrs: {},
    ...partial,
  };
}

describe('mergeSeries', () => {
  const part = (
    counts: number[],
    avg: (number | null)[],
    min: (number | null)[],
    max: (number | null)[],
  ) => ({
    x: Float64Array.from(counts.map((_, i) => i * 60)),
    bucketSeconds: 60,
    total: counts.reduce((a, c) => a + c, 0),
    counts: Float64Array.from(counts),
    min,
    max,
    avg,
  });

  it('sums counts, spans the band and weights the average', () => {
    const merged = mergeSeries([
      part([2, 0], [10, null], [8, null], [12, null]),
      part([1, 3], [20, 30], [20, 25], [20, 35]),
    ]);
    expect(Array.from(merged.counts)).toEqual([3, 3]);
    expect(merged.total).toBe(6);
    expect(merged.avg[0]).toBeCloseTo((2 * 10 + 1 * 20) / 3);
    expect(merged.min).toEqual([8, 25]);
    expect(merged.max).toEqual([20, 35]);
    expect(merged.x.length).toBe(2);
  });

  it('keeps empty buckets null', () => {
    const merged = mergeSeries([
      part([0], [null], [null], [null]),
      part([0], [null], [null], [null]),
    ]);
    expect(merged.total).toBe(0);
    expect(merged.avg).toEqual([null]);
    expect(merged.min).toEqual([null]);
    expect(merged.max).toEqual([null]);
  });
});

describe('formatRowTime', () => {
  it('splits ISO timestamps with variable fractional digits cleanly', () => {
    expect(formatRowTime('2025-05-15T23:00:01.194Z')).toEqual({
      date: '2025-05-15',
      clock: '23:00:01',
      ms: '.194',
      full: '2025-05-15 23:00:01.194 UTC',
    });
    expect(formatRowTime('2025-05-15T23:00:01.194000+00:00')).toEqual({
      date: '2025-05-15',
      clock: '23:00:01',
      ms: '.194',
      full: '2025-05-15 23:00:01.194 UTC',
    });
    expect(formatRowTime('2025-05-15T23:00:01Z')).toEqual({
      date: '2025-05-15',
      clock: '23:00:01',
      ms: '',
      full: '2025-05-15 23:00:01 UTC',
    });
    expect(formatRowTime(null)).toEqual({ date: '—', clock: '', ms: '', full: '—' });
  });
});

describe('summarizeRow', () => {
  it('extracts level, message, and extra key-value pairs without duplicates', () => {
    const s = summarizeRow(
      rowFixture({
        attrs: { level: 'error', msg: 'Card reader jam', component: 'CDM', duration_ms: 210 },
      }),
    );
    expect(s.level).toBe('ERROR');
    expect(s.levelKind).toBe('error');
    expect(s.message).toBe('Card reader jam');
    expect(s.pairs).toEqual([
      { key: 'component', value: 'CDM' },
      { key: 'duration_ms', value: '210' },
    ]);
    expect(s.hasStructured).toBe(true);
  });

  it('handles numeric levels and XML-parsed attributes without a msg field', () => {
    const s = summarizeRow(
      rowFixture({
        attrs: { level: '12', source: 'NCR.APTRA', component: 'ArchiveMan' },
      }),
    );
    expect(s.level).toBe('12');
    expect(s.levelKind).toBe('other');
    expect(s.message).toBe('');
    expect(s.pairs).toEqual([
      { key: 'source', value: 'NCR.APTRA' },
      { key: 'component', value: 'ArchiveMan' },
    ]);
    expect(s.hasStructured).toBe(true);
  });
});

describe('resolveRowDateRange & pageBounds', () => {
  it('resolves a YYYY-MM-DD filter to a full UTC day and falls back otherwise', () => {
    const r = resolveRowDateRange('2025-05-15', 100, 200);
    expect(isoParam(r.from)).toBe('2025-05-15T00:00:00Z');
    expect(isoParam(r.to)).toBe('2025-05-16T00:00:00Z');
    expect(resolveRowDateRange('', 100, 200)).toEqual({ from: 100, to: 200 });
    expect(resolveRowDateRange('bad', 100, 200)).toEqual({ from: 100, to: 200 });
  });

  it('clamps page numbers and computes 1-based item bounds', () => {
    expect(pageBounds(1, 50, 0)).toEqual({ page: 1, pages: 1, start: 0, end: 0 });
    expect(pageBounds(1, 50, 125)).toEqual({ page: 1, pages: 3, start: 1, end: 50 });
    expect(pageBounds(3, 50, 125)).toEqual({ page: 3, pages: 3, start: 101, end: 125 });
    expect(pageBounds(99, 50, 125)).toEqual({ page: 3, pages: 3, start: 101, end: 125 });
    expect(pageBounds(0, 50, 125)).toEqual({ page: 1, pages: 3, start: 1, end: 50 });
  });
});

describe('categories', () => {
  it('parses cat as a name, or a name and a value split at the first colon', () => {
    expect(parseCategory(undefined)).toBeUndefined();
    expect(parseCategory('exception')).toEqual({ name: 'exception' });
    expect(parseCategory('exception:a:b')).toEqual({ name: 'exception', value: 'a:b' });
    expect(parseCategory('exception:')).toEqual({ name: 'exception' });
    expect(parseCategory('bad name:x')).toBeUndefined();
    expect(categoryParam('exception', 'a:b')).toBe('exception:a:b');
    expect(categoryParam('exception')).toBe('exception');
  });

  it('adds up per-workflow top lists, biggest first, and caps them', () => {
    const t = (value: string, matched: number) => ({
      name: 'exception',
      value,
      matched,
      runs: 1,
      firstTs: null,
      lastTs: null,
    });
    expect(
      mergeCategoryTops(
        [
          [t('A', 5), t('B', 3)],
          [t('B', 4), t('C', 0)],
        ],
        5,
      ).map((c) => [c.value, c.matched]),
    ).toEqual([
      ['B', 7],
      ['A', 5],
    ]);
    expect(mergeCategoryTops([[t('A', 5), t('B', 3)]], 1)).toHaveLength(1);
  });

  it('charts the top values per day and folds the rest, server "other" rows included, into Other', () => {
    const range = {
      from: Date.parse('2026-11-29T00:00:00Z') / 1000,
      to: Date.parse('2026-12-01T00:00:00Z') / 1000,
    };
    const r = (day: string, value: string | null, matched: number) => ({
      day,
      name: value === null ? null : 'exception',
      value,
      matched,
      runs: 1,
    });
    const c = categoryChart(
      [
        [r('2026-11-29', 'A', 5), r('2026-11-30', 'B', 2), r('2026-11-30', null, 1)],
        [r('2026-11-30', 'A', 1), r('2026-11-30', 'C', 1), r('2026-12-05', 'A', 9)],
      ],
      range,
      2,
    );
    expect(c.bucketSeconds).toBe(DAY);
    expect(c.series.map((s) => s.label)).toEqual(['A', 'B', 'Other']);
    expect(Array.from(c.series[0].counts)).toEqual([5, 1]);
    expect(Array.from(c.series[2].counts)).toEqual([0, 2]);
    expect(c.series[2].other).toBe(true);
    expect(c.keys).toEqual([
      { name: 'exception', value: 'A' },
      { name: 'exception', value: 'B' },
      null,
    ]);
  });

  it('names the category in labels only when several are on the chart', () => {
    const range = { from: 0, to: DAY };
    const c = categoryChart(
      [
        [
          { day: '1970-01-01', name: 'exception', value: 'A', matched: 2, runs: 1 },
          { day: '1970-01-01', name: 'code', value: 'E1', matched: 1, runs: 1 },
        ],
      ],
      range,
      8,
    );
    expect(c.series.map((s) => s.label)).toEqual(['exception: A', 'code: E1']);
  });
});
