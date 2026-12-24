// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import type { TileView } from '../dashboards/tile-loader';
import type { ReportDocument } from '../data/models/reports';
import { compact, niceTicks } from './chart-image';
import { exportDoc, fileName, kpiRows, periodWords, runsOf, textItems } from './export-model';
import { pdfContent, pdfDefinition } from './export-pdf';
import { pngBytes } from './export-docx';
import { blocksFromAnswer, fromTemplate, heading, paragraph, TEMPLATES } from './report-blocks';
import {
  fillSection,
  inPool,
  onPeriod,
  customPeriod,
  periodDates,
  periodDays,
  reportScope,
  rewriteAsk,
  sectionBlocks,
  sectionsOf,
} from './report-draft';
import { compareWords, snapshotOf, snapshotTable, MAX_POINTS } from './report-snapshot';

const spec = (title = 'Errors') =>
  ({ kind: 'total', title, workflow: 'atm', range: 'last_7d' }) as never;
const range = { from: 0, to: 86_400, days: 1, label: 'Today' };
/** 5 Dec 2025 14:00 UTC: where the newest ingested data ends in these tests. */
const DEC5_2025 = Date.parse('2025-12-05T14:00:00Z') / 1000;

const report = (over: Partial<ReportDocument> = {}): ReportDocument => ({
  id: 'r1',
  title: 'Weekly',
  preset: 'monitoring',
  range: 'last_7d',
  from: null,
  to: null,
  blocks: [],
  status: 'draft',
  finalizedAt: null,
  visibility: 'private',
  mine: true,
  ownerName: 'Ann',
  eTag: '"r1"',
  createdAt: '2026-12-01T00:00:00Z',
  updatedAt: '2026-12-01T00:00:00Z',
  ...over,
});

describe('kpiRows', () => {
  it('keeps up to four figures in a row and lines up the rows', () => {
    const rows = (n: number) =>
      kpiRows(Array.from({ length: n }, (_, i) => ({ label: `L${i}`, value: '1' }))).map((r) =>
        r.map((k) => k.label),
      );
    expect(rows(0)).toEqual([]);
    expect(rows(4)).toEqual([['L0', 'L1', 'L2', 'L3']]);
    expect(rows(6)).toEqual([
      ['L0', 'L1', 'L2'],
      ['L3', 'L4', 'L5'],
    ]);
    expect(rows(5)[1]).toEqual(['L3', 'L4', '']);
  });
});

describe('snapshotOf', () => {
  it('keeps a total, its trend and how it compares', () => {
    const view: TileView = {
      kind: 'total',
      range,
      total: {
        total: 120,
        previous: 100,
        days: [
          { x: 0, value: 50 },
          { x: 86_400, value: 70 },
        ],
      },
    };
    const s = snapshotOf(view, new Date('2026-12-12T00:00:00Z'));
    expect(s).toMatchObject({
      shape: 'number',
      value: 120,
      compare: '+20% on the period before',
      labels: ['1970-01-01', '1970-01-02'],
    });
    expect(s.series[0].values).toEqual([50, 70]);
    expect(s.at).toBe('2026-12-12T00:00:00.000Z');
  });

  it('keeps a ranking as bars and thins long series', () => {
    const rank: TileView = {
      kind: 'rank',
      range,
      rows: [{ name: 'A', value: 3, delta: null }],
      compared: false,
      what: 'Average grade',
    };
    expect(snapshotOf(rank)).toMatchObject({
      shape: 'bars',
      labels: ['A'],
      series: [{ name: 'Average grade', values: [3] }],
    });
    const n = 1000;
    const chart: TileView = {
      kind: 'chart',
      range,
      chart: {
        x: Float64Array.from({ length: n }, (_, i) => i * 3600),
        bucketSeconds: 3600,
        series: [{ label: 'x', counts: new Float64Array(n).fill(1) }],
      },
    };
    const s = snapshotOf(chart);
    expect(s.labels).toHaveLength(MAX_POINTS);
    expect(s.labels[0]).toBe('1970-01-01 00:00');
    expect(s.series[0].values).toHaveLength(MAX_POINTS);
  });

  it('says changes in words', () => {
    expect(compareWords(5, null)).toBeNull();
    expect(compareWords(0, 0)).toBe('same as the period before');
    expect(compareWords(3, 0)).toBe('none in the period before');
    expect(compareWords(50, 100)).toBe('-50% on the period before');
  });

  it('turns a snapshot into a table', () => {
    const t = snapshotTable(
      { shape: 'bars', labels: ['A', 'B'], series: [{ name: 'n', values: [1, null] }], at: '' },
      (v) => String(v ?? '-'),
    );
    expect(t).toEqual({
      columns: ['', 'n'],
      rows: [
        ['A', '1'],
        ['B', '-'],
      ],
    });
  });
});

describe('chart helpers', () => {
  it('writes numbers short and picks round ticks', () => {
    expect(compact(1234)).toBe('1,234');
    expect(compact(12_500)).toBe('12.5k');
    expect(compact(3_000_000)).toBe('3M');
    expect(compact(2.5)).toBe('2.5');
    expect(niceTicks(0, 97)).toEqual([0, 25, 50, 75, 100]);
  });
});

describe('export model', () => {
  it('reads bold, lists and headings from text', () => {
    expect(runsOf('a **b** c')).toEqual([
      { text: 'a ' },
      { text: 'b', bold: true },
      { text: ' c' },
    ]);
    expect(textItems('One\ntwo\n\n- x\n- **y**\n## Small\nEnd')).toEqual([
      { kind: 'paragraph', runs: [{ text: 'One two' }] },
      { kind: 'bullets', items: [[{ text: 'x' }], [{ text: 'y', bold: true }]] },
      { kind: 'heading', level: 3, text: 'Small' },
      { kind: 'paragraph', runs: [{ text: 'End' }] },
    ]);
  });

  it('builds the document: charts as pictures, table shapes as tables, assistant sources as notes', () => {
    const r = report({
      status: 'final',
      finalizedAt: '2026-12-10T10:00:00Z',
      blocks: [
        heading('Summary'),
        paragraph('It went **up**.', true, ['count_matches atm']),
        {
          id: 'c1',
          type: 'chart',
          title: 'Errors',
          spec: spec(),
          snapshot: { shape: 'bars', labels: ['A'], series: [{ name: 'n', values: [1] }], at: '' },
        },
        {
          id: 'c2',
          type: 'chart',
          title: 'Grid',
          spec: spec(),
          snapshot: {
            shape: 'table',
            labels: ['School', 'Maths'],
            series: [{ name: 'A', values: [7.25] }],
            at: '',
          },
        },
        { id: 'c3', type: 'chart', title: 'Missing', spec: spec() },
        { id: 'k', type: 'kpis', kpis: [{ label: 'Rooms', value: '82%' }] },
        { id: 'p', type: 'pageBreak' },
      ],
    });
    const doc = exportDoc(
      r,
      () => ({ dataUrl: 'data:image/png;base64,AA==', height: 100 }),
      DEC5_2025,
    );
    expect(doc.status).toBe('Final, 10 December 2026');
    expect(doc.period).toBe('29 Nov 2025 – 5 Dec 2025');
    expect(doc.items.map((i) => i.kind)).toEqual([
      'heading',
      'paragraph',
      'note',
      'image',
      'image',
      'note',
      'kpis',
      'pageBreak',
    ]);
    const tableDoc = exportDoc(r, (s) =>
      s.shape === 'table' ? null : { dataUrl: 'x', height: 1 },
    );
    expect(tableDoc.items[4]).toMatchObject({
      kind: 'table',
      title: 'Grid',
      columns: ['School', 'Maths'],
      rows: [['A', '7.25']],
    });
  });

  it('names periods and files', () => {
    // The end is the start of the day after: the last day shown is the one before it.
    expect(
      periodWords(
        { range: null, from: '2026-01-01T00:00:00Z', to: '2026-02-01T00:00:00Z' },
        DEC5_2025,
      ),
    ).toBe('1 Jan 2026 – 31 Jan 2026');
    expect(periodWords({ range: null, from: null, to: null }, DEC5_2025)).toBe('All data');
    expect(fileName('Αναφορά: Q4 / 2026', 'pdf')).toBe('Αναφορα-Q4-2026.pdf');
    expect(fileName('???', 'docx')).toBe('report.docx');
  });

  it('writes a PDF definition with a title page and running header', () => {
    const def = pdfDefinition({
      title: 'T',
      period: 'P',
      status: 'Draft',
      author: 'A',
      brand: 'daph',
      items: [],
    });
    expect((def.content as unknown[]).length).toBe(3);
    expect(pdfContent({ kind: 'heading', level: 2, text: 'H' })).toMatchObject({
      style: 'h2',
      headlineLevel: 2,
    });
    expect(pdfContent({ kind: 'pageBreak' })).toMatchObject({ pageBreak: 'after' });
  });

  it('reads PNG bytes from a data URL', () => {
    expect(Array.from(pngBytes('data:image/png;base64,AAEC'))).toEqual([0, 1, 2]);
  });
});

describe('report drafting', () => {
  it('tells the assistant the vertical and the exact days, up to the newest data', () => {
    expect(reportScope(report(), DEC5_2025)).toEqual({
      preset: 'monitoring',
      from: '2025-11-29T00:00:00.000Z',
      to: '2025-12-05T14:00:00.000Z',
    });
    const fixed = { preset: null, from: '2026-01-01T00:00:00Z', to: '2026-02-01T00:00:00Z' };
    expect(reportScope(report(fixed), DEC5_2025)).toEqual({
      from: '2026-01-01T00:00:00.000Z',
      to: '2026-02-01T00:00:00.000Z',
    });
  });

  it('shows the days a period covers and takes custom dates', () => {
    const now = Date.parse('2026-12-12T00:00:00Z') / 1000;
    expect(periodDates(report({ range: 'last_30d' }), DEC5_2025, now)).toBe(
      '6 Nov 2025 – 5 Dec 2025',
    );
    expect(periodDays(report(), DEC5_2025)).toEqual({ from: '2025-11-29', to: '2025-12-05' });
    expect(customPeriod('2026-03-01', '2026-03-31')).toEqual({
      range: null,
      from: '2026-03-01T00:00:00.000Z',
      to: '2026-04-01T00:00:00.000Z',
    });
    expect(periodDates(customPeriod('2026-03-01', '2026-03-31')!, DEC5_2025, now)).toBe(
      '1 Mar – 31 Mar',
    );
    expect(customPeriod('2026-03-31', '2026-03-01')).toBeNull();
  });

  it('puts a chart on the report period', () => {
    expect(onPeriod({ ...(spec() as object), range: 'last_30d' } as never, report())).toMatchObject(
      { range: 'last_7d', from: null, to: null },
    );
    expect(onPeriod(spec(), report({ from: 'a', to: 'b' }))).toMatchObject({
      range: null,
      from: 'a',
      to: 'b',
    });
  });

  it('makes section blocks with only the charts the section kept', () => {
    const tiles = [
      { id: 't1', spec: spec('One'), width: 6 },
      { id: 't2', spec: spec('Two'), width: 6 },
    ];
    const blocks = sectionBlocks('Faults', 'Text', ['read'], tiles as never, ['t2'], report());
    expect(blocks.map((b) => b.type)).toEqual(['heading', 'text', 'chart']);
    expect(blocks[1]).toMatchObject({ ai: true, sources: ['read'] });
    expect(blocks[2].spec?.title).toBe('Two');
  });

  it('places the charts the section showed when it named none, at most two', () => {
    const tiles = ['One', 'Two', 'Three'].map((t, i) => ({ id: `t${i}`, spec: spec(t), width: 6 }));
    const blocks = sectionBlocks('Faults', 'Text', [], tiles as never, [], report());
    expect(blocks.map((b) => b.spec?.title ?? b.type)).toEqual(['heading', 'text', 'One', 'Two']);
  });

  it('finds empty sections and fills them in place', () => {
    const t = fromTemplate(TEMPLATES[0]);
    const s = sectionsOf(t.blocks);
    expect(s).toHaveLength(TEMPLATES[0].sections.length);
    expect(s.every((x) => x.empty)).toBe(true);
    expect(s[0].ask).toBe(TEMPLATES[0].sections[0].ask);
    const filled = fillSection(t.blocks, s[0].id, [heading('Summary'), paragraph('Done')]);
    expect(filled).toHaveLength(t.blocks.length);
    expect(sectionsOf(filled)[0].empty).toBe(false);
  });

  it('asks for rewrites with the text', () => {
    expect(rewriteAsk('translate', 'Hi', 'Greek')).toBe(
      'Translate this paragraph into Greek.\n\n---\nHi',
    );
  });

  it('runs work a few at a time', async () => {
    let running = 0;
    let most = 0;
    const done: number[] = [];
    await inPool([1, 2, 3, 4, 5], 2, async (n) => {
      running++;
      most = Math.max(most, running);
      await new Promise((r) => setTimeout(r, 5));
      done.push(n);
      running--;
    });
    expect(most).toBe(2);
    expect(done.sort()).toEqual([1, 2, 3, 4, 5]);
  });

  it('turns an assistant answer into blocks', () => {
    const b = blocksFromAnswer('Why?', 'Because.\nFollow-up: More?', ['read'], [
      { id: 't', spec: spec(), width: 6 },
    ] as never);
    expect(b.map((x) => x.type)).toEqual(['heading', 'text', 'chart']);
    expect(b[1].text).toBe('Because.');
  });
});
