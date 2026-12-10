// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { RowDto } from '../api/generated/models';
import { Histogram } from '../core/data';
import {
  crumbs,
  activeTab,
  clampRange,
  splitChart,
  exploreView,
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
  dataSpan,
  listTerminals,
  mergeCategoryTops,
  groupCategories,
  mergeHistograms,
  panRange,
  parseCategory,
  pageBounds,
  parseWorkflows,
  previousPeriodText,
  resolveRange,
  zoomInRange,
  zoomOutRange,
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
    workflow: null,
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

describe('dataSpan', () => {
  const day = (d: string, matched: number) => ({
    day: d,
    workflow: null,
    terminal: null,
    matched,
    runs: 1,
    firstTs: null,
    lastTs: null,
  });
  it('covers the first to the last day with data', () => {
    expect(dataSpan([day('2025-01-10', 3), day('2024-09-15', 2), day('2025-03-01', 0)])).toEqual({
      from: Date.parse('2024-09-15T00:00:00Z') / 1000,
      to: Date.parse('2025-01-11T00:00:00Z') / 1000,
    });
    expect(dataSpan([])).toBeNull();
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
          workflow: null,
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
    masked: [],
    receivedAt: '2025-05-15T23:00:02Z',
    runId: 'run-1',
    instance: 'agent-1',
    cycleId: 'C1',
    backupDir: '/b',
    workflow: 'monitoring-errors',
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
    rule: '',
    ...partial,
  };
}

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

describe('pageBounds', () => {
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

  it('adds up category lists, biggest first, and keeps every value', () => {
    const t = (value: string, matched: number) => ({
      name: 'exception',
      value,
      matched,
      runs: 1,
      firstTs: null,
      lastTs: null,
    });
    expect(
      mergeCategoryTops([
        [t('A', 5), t('B', 3)],
        [t('B', 4), t('C', 0)],
      ]).map((c) => [c.value, c.matched]),
    ).toEqual([
      ['B', 7],
      ['A', 5],
    ]);
    const many = Array.from({ length: 300 }, (_, i) => t(`V${i}`, i + 1));
    expect(mergeCategoryTops([many])).toHaveLength(300);
  });

  it('adds up runs and keeps the widest first and last times across workflows', () => {
    const [c] = mergeCategoryTops([
      [
        {
          name: 'n',
          value: 'A',
          matched: 2,
          runs: 1,
          firstTs: '2026-12-02T00:00:00Z',
          lastTs: '2026-12-03T00:00:00Z',
        },
      ],
      [
        {
          name: 'n',
          value: 'A',
          matched: 3,
          runs: 2,
          firstTs: '2026-12-01T00:00:00Z',
          lastTs: null,
        },
      ],
    ]);
    expect(c).toMatchObject({
      matched: 5,
      runs: 3,
      firstTs: '2026-12-01T00:00:00Z',
      lastTs: '2026-12-03T00:00:00Z',
    });
  });

  it('groups the ranking by name, busiest name first, with shares within the name', () => {
    const r = (name: string, value: string, matched: number) => ({
      name,
      value,
      matched,
      runs: 1,
      firstTs: null,
      lastTs: null,
    });
    const groups = groupCategories([
      r('device', 'CDM', 6),
      r('action', '32', 3),
      r('action', '8', 1),
      r('device', 'PIN', 2),
    ]);
    expect(groups.map((g) => [g.name, g.matched])).toEqual([
      ['device', 8],
      ['action', 4],
    ]);
    expect(groups[1].values.map((v) => [v.value, v.share])).toEqual([
      ['32', 0.75],
      ['8', 0.25],
    ]);
  });

  it('charts the top values per day and leaves the rest out, with no Other', () => {
    const range = {
      from: Date.parse('2026-11-29T00:00:00Z') / 1000,
      to: Date.parse('2026-12-01T00:00:00Z') / 1000,
    };
    const r = (day: string, value: string, matched: number) => ({
      day,
      name: 'exception',
      value,
      matched,
      runs: 1,
    });
    const c = categoryChart(
      [
        [r('2026-11-29', 'A', 5), r('2026-11-30', 'B', 2)],
        [r('2026-11-30', 'A', 1), r('2026-11-30', 'C', 1), r('2026-12-05', 'A', 9)],
      ],
      range,
      2,
    );
    expect(c.bucketSeconds).toBe(DAY);
    expect(c.series.map((s) => s.label)).toEqual(['A', 'B']);
    expect(Array.from(c.series[0].counts)).toEqual([5, 1]);
    expect(c.series.some((s) => s.other)).toBe(false);
    expect(c.keys).toEqual([
      { name: 'exception', value: 'A' },
      { name: 'exception', value: 'B' },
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

describe('activeTab', () => {
  it('opens the tab in the URL, Terminals otherwise', () => {
    expect(activeTab('rows')).toBe('rows');
    expect(activeTab('categories')).toBe('categories');
    expect(activeTab('dimension')).toBe('dimension');
    expect(activeTab('rule')).toBe('rule');
    expect(activeTab(undefined)).toBe('terminals');
    expect(activeTab('nope')).toBe('terminals');
  });

  it('has no Rules tab: rules are the Flows view', () => {
    expect(activeTab('rules')).toBe('terminals');
  });
});

describe('exploreView', () => {
  it('opens the view in the URL, Events otherwise', () => {
    expect(exploreView('flows', undefined, undefined)).toBe('flows');
    expect(exploreView('analyze', undefined, undefined)).toBe('analyze');
    expect(exploreView('events', 'rule', undefined)).toBe('events');
    expect(exploreView(undefined, undefined, undefined)).toBe('events');
    expect(exploreView('nope', undefined, undefined)).toBe('events');
  });

  it('opens Flows when rows are requested for a specific rule', () => {
    expect(exploreView(undefined, 'rows', 'monitoring-errors:payment')).toBe('flows');
    expect(exploreView(undefined, 'rows', undefined)).toBe('events');
  });
});

describe('listTerminals', () => {
  const ranked = Array.from({ length: 12 }, (_, i) => ({ label: `T-${i + 1}` }));

  it('shows the top ten until all are asked for', () => {
    expect(listTerminals(ranked, '', false).items.length).toBe(10);
    expect(listTerminals(ranked, '', true).items.length).toBe(12);
    expect(listTerminals(ranked, '', false).expandable).toBe(true);
    expect(listTerminals(ranked.slice(0, 3), '', false).expandable).toBe(false);
  });

  it('searches every ranked terminal, ignoring case', () => {
    const found = listTerminals(ranked, ' t-12 ', false);
    expect(found.items.map((r) => r.label)).toEqual(['T-12']);
    expect(found.expandable).toBe(false);
  });
});

describe('splitChart', () => {
  const series = (label: string, counts: number[], other = false) => ({
    label,
    counts: Float64Array.from(counts),
    other,
  });
  const x = Float64Array.from([0, 60, 120]);

  it('gives each workflow its own chart and total, Other last', () => {
    const m = splitChart({
      x,
      bucketSeconds: 60,
      series: [series('Other', [1, 1, 1], true), series('a', [1, 2, 3]), series('b', [0, 0, 9])],
    });
    expect(m.map((x) => [x.label, x.total, x.other])).toEqual([
      ['a', 6, false],
      ['b', 9, false],
      ['Other', 3, true],
    ]);
    expect(m[0].data.series).toHaveLength(1);
    expect(m[0].data.x).toBe(x);
  });

  it('does not split one workflow', () => {
    expect(splitChart({ x, bucketSeconds: 60, series: [series('a', [1, 2, 3])] })).toEqual([]);
  });
});

describe('crumbs', () => {
  const base = { workflows: [], flows: false, rows: false };

  it('starts at the Overview and all workflows, the last crumb being where the user is', () => {
    const c = crumbs(base);
    expect(c.map((x) => x.label)).toEqual(['Overview', 'All workflows']);
    expect(c[0]).toMatchObject({ path: ['/overview'] });
    expect(c[1].params).toBeNull();
  });

  it('goes workflow › source › category › records › search, each crumb dropping what is below it', () => {
    const c = crumbs({
      ...base,
      workflows: ['monitoring-errors'],
      terminal: 'T-013',
      category: { name: 'fault', value: 'Paper jam' },
      rows: true,
      search: 'jam',
    });
    expect(c.map((x) => x.label)).toEqual([
      'Overview',
      'All workflows',
      'monitoring-errors',
      'T-013',
      'fault: Paper jam',
      'Records',
      '“jam”',
    ]);
    expect(c[2].params).toEqual({
      rule: null,
      outcome: null,
      t: null,
      cat: null,
      tab: null,
      q: null,
      row: null,
    });
    expect(c[3].params).toEqual({ cat: null, tab: null, q: null, row: null });
    expect(c[5].params).toEqual({ q: null, row: null });
    expect(c[6].params).toBeNull();
    expect(c[1].params?.['wf']).toBeNull();
  });

  it('in Flows, names the rule and the outcome, not the category, and ends with the flows', () => {
    const c = crumbs({
      ...base,
      workflows: ['monitoring-errors'],
      flows: true,
      rule: { workflow: 'monitoring-errors', name: 'payment' },
      outcome: 'failed',
      terminal: 'T-022',
      category: { name: 'fault' },
      rows: true,
    });
    expect(c.map((x) => x.label)).toEqual([
      'Overview',
      'All workflows',
      'monitoring-errors',
      'payment',
      'Failed',
      'T-022',
      'Flows',
    ]);
  });

  it('counts several workflows', () => {
    expect(crumbs({ ...base, workflows: ['a', 'b'] }).at(-1)?.label).toBe('2 workflows');
  });
});

describe('range navigation', () => {
  const now = 1_700_000_000;

  it('clamps brushed sub-ranges and rejects empty ones', () => {
    expect(clampRange({ from: 50, to: 150 }, { from: 100, to: 200 })).toEqual({
      from: 100,
      to: 150,
    });
    expect(clampRange({ from: 100, to: 100 }, { from: 0, to: 200 })).toBeNull();
  });

  it('zooms in to the middle third', () => {
    expect(zoomInRange({ from: 0, to: 300 })).toEqual({ from: 100, to: 200 });
  });

  it('zooms out 3x, caps at now, and snaps to 90d when wide enough', () => {
    expect(zoomOutRange({ from: now - 10 * DAY, to: now }, now)).toEqual({
      from: now - 30 * DAY,
      to: now,
    });
    expect(zoomOutRange({ from: now - 40 * DAY, to: now }, now)).toBe('90d');
  });

  it('pans earlier and later without crossing now', () => {
    expect(panRange({ from: now - 10 * DAY, to: now }, -1, now)).toEqual({
      from: now - 15 * DAY,
      to: now - 5 * DAY,
    });
    expect(panRange({ from: now - 10 * DAY, to: now - 2 * DAY }, 1, now)).toEqual({
      from: now - 8 * DAY,
      to: now,
    });
  });

  it('describes the previous comparison period', () => {
    expect(previousPeriodText({ from: 0, to: DAY })).toBe('the day before');
    expect(previousPeriodText({ from: 0, to: 7 * DAY })).toBe('the 7 days before');
    expect(previousPeriodText({ from: 0, to: 6 * 3600 })).toBe('the 6 h before');
  });
});
