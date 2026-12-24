// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { ChartSnapshot, ReportDocument, ReportKpi } from '../data/models/reports';
import { compact } from './chart-image';
import { periodDates } from './report-draft';
import { snapshotTable } from './report-snapshot';

// One document model for both exports: the PDF and the DOCX writer each turn it into their own format, so the two
// files have the same content in the same order.

/** A piece of text with its emphasis. */
export interface Run {
  text: string;
  bold?: boolean;
}

export type ExportItem =
  | { kind: 'heading'; level: 1 | 2 | 3; text: string }
  | { kind: 'paragraph'; runs: Run[] }
  | { kind: 'bullets'; items: Run[][] }
  /** A small grey line under assistant text: what it read. */
  | { kind: 'note'; text: string }
  | {
      kind: 'image';
      title: string;
      dataUrl: string;
      width: number;
      height: number;
      caption?: string;
    }
  | { kind: 'table'; title?: string; columns: string[]; rows: string[][]; caption?: string }
  | { kind: 'kpis'; items: ReportKpi[] }
  | { kind: 'pageBreak' };

export interface ExportDoc {
  title: string;
  /** The period the report covers, in words. */
  period: string;
  /** "Draft" or "Final, 12 December 2026". */
  status: string;
  author: string;
  /** What the footer names: the product. */
  brand: string;
  items: ExportItem[];
}

/** The width charts are drawn at, in points: an A4 page less its margins. */
export const CONTENT_WIDTH = 500;

/** `**bold**` spans as runs; anything else is plain. */
export function runsOf(text: string): Run[] {
  const runs: Run[] = [];
  const re = /\*\*(.+?)\*\*/g;
  let at = 0;
  for (const m of text.matchAll(re)) {
    if (m.index! > at) runs.push({ text: text.slice(at, m.index) });
    runs.push({ text: m[1], bold: true });
    at = m.index! + m[0].length;
  }
  if (at < text.length) runs.push({ text: text.slice(at) });
  return runs.filter((r) => r.text.length);
}

/**
 * A text block as paragraphs and lists: a blank line starts a new paragraph, lines starting "- " or "* " are list
 * items, and a line starting "#" becomes a small heading (the assistant writes those now and then).
 */
export function textItems(text: string): ExportItem[] {
  const out: ExportItem[] = [];
  let para: string[] = [];
  let list: string[] = [];
  const flush = () => {
    if (para.length) out.push({ kind: 'paragraph', runs: runsOf(para.join(' ')) });
    if (list.length) out.push({ kind: 'bullets', items: list.map(runsOf) });
    para = [];
    list = [];
  };
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    const bullet = /^[-*•]\s+(.*)$/.exec(line);
    const heading = /^#{1,6}\s+(.*)$/.exec(line);
    if (!line) {
      flush();
    } else if (heading) {
      flush();
      out.push({ kind: 'heading', level: 3, text: heading[1].replace(/\*\*/g, '') });
    } else if (bullet) {
      if (para.length) {
        out.push({ kind: 'paragraph', runs: runsOf(para.join(' ')) });
        para = [];
      }
      list.push(bullet[1]);
    } else {
      if (list.length) {
        out.push({ kind: 'bullets', items: list.map(runsOf) });
        list = [];
      }
      para.push(line);
    }
  }
  flush();
  return out;
}

/** A value for a table cell. */
export const cell = (v: number | null): string => (v === null ? '–' : compact(v));

/**
 * The words for a report's period: the days it covers, both ends included ("29 Nov 2025 – 5 Dec 2025"). A relative
 * period ("7 days") is counted back from `at`, the end of the newest ingested data when the file is made.
 */
export function periodWords(r: Pick<ReportDocument, 'range' | 'from' | 'to'>, at: number): string {
  if (!(r.from && r.to) && !r.range) return 'All data';
  return periodDates(r, at, at, true);
}

/** Figures in rows of at most four, so a large number fits its column. A short last row is filled up to line up. */
export function kpiRows(kpis: readonly ReportKpi[]): ReportKpi[][] {
  if (!kpis.length) return [];
  const per = kpis.length <= 4 ? kpis.length : Math.min(4, Math.ceil(kpis.length / 2));
  const rows: ReportKpi[][] = [];
  for (let i = 0; i < kpis.length; i += per) rows.push(kpis.slice(i, i + per));
  const last = rows[rows.length - 1];
  while (last.length < per) last.push({ label: '', value: '' });
  return rows;
}

const longDate = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

/** Draws a chart's picture; injected so tests need no canvas. */
export type DrawChart = (
  s: ChartSnapshot,
  width: number,
) => { dataUrl: string; height: number } | null;

/**
 * The report as an export document. Charts need a snapshot (the editor reads one for every chart before
 * exporting): a picture when the shape has one, plus nothing else; a 'table' shape becomes a table.
 */
export function exportDoc(
  r: ReportDocument,
  draw: DrawChart,
  at = Math.floor(Date.now() / 1000),
  brand = 'daph',
): ExportDoc {
  const items: ExportItem[] = [];
  for (const b of r.blocks) {
    switch (b.type) {
      case 'heading':
        items.push({ kind: 'heading', level: (b.level ?? 1) as 1 | 2 | 3, text: b.text ?? '' });
        break;
      case 'text': {
        if (!b.text?.trim()) break;
        items.push(...textItems(b.text));
        if (b.ai && b.sources?.length)
          items.push({ kind: 'note', text: `Data read: ${b.sources.join('; ')}` });
        break;
      }
      case 'chart': {
        const title = b.title ?? b.spec?.title ?? 'Chart';
        const s = b.snapshot;
        if (!s) {
          items.push({ kind: 'note', text: `${title}: no data was read for this chart.` });
          break;
        }
        const picture = draw(s, CONTENT_WIDTH);
        if (picture) {
          items.push({
            kind: 'image',
            title,
            dataUrl: picture.dataUrl,
            width: CONTENT_WIDTH,
            height: picture.height,
            caption: b.text ?? undefined,
          });
        } else {
          const t = snapshotTable(s, cell);
          items.push({
            kind: 'table',
            title,
            columns: t.columns,
            rows: t.rows,
            caption: b.text ?? undefined,
          });
        }
        break;
      }
      case 'table':
        items.push({
          kind: 'table',
          title: b.title ?? undefined,
          columns: b.columns ?? [],
          rows: b.rows ?? [],
          caption: b.text ?? undefined,
        });
        break;
      case 'kpis':
        items.push(...kpiRows(b.kpis ?? []).map((row) => ({ kind: 'kpis' as const, items: row })));
        break;
      case 'pageBreak':
        items.push({ kind: 'pageBreak' });
        break;
    }
  }
  return {
    title: r.title,
    period: periodWords(r, at),
    status: r.status === 'final' && r.finalizedAt ? `Final, ${longDate(r.finalizedAt)}` : 'Draft',
    author: r.ownerName,
    brand,
    items,
  };
}

/** A file name from the title: letters, digits and dashes. */
export function fileName(title: string, ext: 'pdf' | 'docx'): string {
  const base = title
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return `${base || 'report'}.${ext}`;
}
