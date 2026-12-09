// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { MeasureChangesDto, MeasureTotalDto, WorkflowDto } from '../api/generated/models';
import type { AttentionItem } from './attention';
import type { Dataset } from '../core/dataset';
import { measureText } from '../graphs/measures';

/** A workflow read as it is (records, measurements, a snapshot) on the Overview: its headline instead of a usual day. */
export interface DatasetHeadline {
  id: string;
  description: string | null;
  /** "Snapshot", "Records" or "Measurements". */
  badge: string;
  /** Two or three numbers, each with its label. */
  nums: { label: string; value: string }[];
  /** When the data is from: the export of a snapshot, or every row. */
  when: string;
  /** What needs a look: changes since the last export, values far from the others. Worst first. */
  signals: AttentionItem[];
}

/**
 * When a change or a difference is worth a line (docs/features/overview.md). A row count must move by EXPORT_ROWS of
 * itself, an average by EXPORT_MEAN of itself. A value is far from the others when its average is at least PEER_SPREAD
 * of the middle 80% of all values away from the average of all, over at least PEER_MIN rows.
 */
export const EXPORT_ROWS = 0.2;
export const EXPORT_MEAN = 0.1;
export const PEER_SPREAD = 0.5;
export const PEER_MIN = 20;

function num(v: unknown): number | null {
  const n = v === null || v === undefined || v === '' ? NaN : Number(v);
  return Number.isFinite(n) ? n : null;
}

function pct(r: number): string {
  return `${r > 0 ? '+' : '−'}${Math.round(Math.abs(r) * 100)}%`;
}

/** The changes since the last export that are large enough, as lines (fbmcp-c GET /measures/changes). */
export function exportSignals(
  workflow: string,
  d: Dataset,
  c: MeasureChangesDto | null,
): AttentionItem[] {
  if (!c?.previous || !c.current) return [];
  const many = d.labels?.many ?? 'rows';
  const link = { path: ['/explore'], query: { wf: workflow } };
  const out: AttentionItem[] = [];
  const before = Number(c.previous.rows);
  const after = Number(c.current.rows);
  if (before > 0 && Math.abs(after - before) / before >= EXPORT_ROWS) {
    const r = (after - before) / before;
    const short = `${Math.abs(after - before).toLocaleString('en-US')} ${many} ${after > before ? 'more' : 'fewer'} than the last export (${before.toLocaleString('en-US')} → ${after.toLocaleString('en-US')})`;
    out.push({
      kind: 'export',
      short,
      text: `${workflow}: ${short}`,
      why: pct(r),
      score: Math.abs(r),
      link,
    });
  }
  for (const i of c.items) {
    const where = i.dimension ? `${i.value || '(empty)'} (${i.dimension})` : '';
    const bn = num(i.beforeN);
    const an = num(i.afterN);
    let short: string | null = null;
    let score = Number(i.score);
    if (i.measure === '') {
      if (!i.dimension) continue;
      if (bn === null) short = `${where}: new, ${an?.toLocaleString('en-US')} ${many}`;
      else if (an === null)
        short = `${where}: gone, ${bn.toLocaleString('en-US')} ${many} at the last export`;
      else if (score >= EXPORT_ROWS)
        short = `${where}: ${an.toLocaleString('en-US')} ${many}, ${bn.toLocaleString('en-US')} at the last export (${pct((an - bn) / Math.max(bn, 1))})`;
      if (bn === null || an === null) score = Math.max(score, 1);
    } else {
      const bm = num(i.beforeMean);
      const am = num(i.afterMean);
      if (bm === null || am === null || score < EXPORT_MEAN) continue;
      const what = `Average ${i.measure}${where ? ` of ${where}` : ''}`;
      short = `${what} ${am < bm ? 'fell' : 'rose'} from ${measureText(bm)} to ${measureText(am)} (${pct((am - bm) / Math.abs(bm || 1))})`;
    }
    if (short) {
      const q: Record<string, string> = { wf: workflow };
      if (i.dimension) q['dim'] = i.dimension;
      if (i.measure) q['m'] = i.measure;
      out.push({
        kind: 'export',
        short,
        text: `${workflow}: ${short}`,
        why: 'Since the last export',
        score,
        link: { path: ['/explore'], query: q },
      });
    }
  }
  return out.sort((a, b) => b.score - a.score);
}

/**
 * The values of a dimension whose average is far from the average of all rows: "Math: average grade 7.1, far below
 * the 11.2 of all". `all` is the measure over every row, `values` the same per value of `dimension`.
 */
export function peerSignals(
  workflow: string,
  measure: string,
  dimension: string,
  all: MeasureTotalDto | null,
  values: readonly MeasureTotalDto[],
): AttentionItem[] {
  const mean = num(all?.mean);
  const p10 = num(all?.p10);
  const p90 = num(all?.p90);
  if (mean === null || p10 === null || p90 === null || p90 <= p10) return [];
  const band = p90 - p10;
  const out: AttentionItem[] = [];
  for (const v of values) {
    const m = num(v.mean);
    if (m === null || Number(v.n) < PEER_MIN) continue;
    const off = Math.abs(m - mean) / band;
    if (off < PEER_SPREAD) continue;
    const short = `${v.value || '(empty)'} (${dimension}): average ${measure} ${measureText(m)}, far ${m < mean ? 'below' : 'above'} the ${measureText(mean)} of all`;
    out.push({
      kind: 'peer',
      short,
      text: `${workflow}: ${short}`,
      why: `The middle 80% of all values is ${measureText(p10)}–${measureText(p90)}`,
      score: off,
      link: { path: ['/explore'], query: { wf: workflow, m: measure, dim: dimension } },
    });
  }
  return out;
}

/** The measure a dataset is about: its first field with role measure. */
export function mainMeasure(d: Dataset): string | undefined {
  return Object.entries(d.fields).find(([, role]) => role === 'measure')?.[0];
}

const SHAPE_NAMES: Record<Dataset['shape'], string> = {
  events: 'Events',
  records: 'Records',
  measurements: 'Measurements',
};

function capital(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

/**
 * The headline of a workflow read as it is (docs/features/overview.md): how many rows, and for measurements the main
 * measure's average with the middle 80% of its values. `total` is the measures answer for every row (no dimension).
 */
export function datasetHeadline(
  w: {
    id: string;
    description: string | null;
    dataset: Dataset;
    snapshot: WorkflowDto['snapshot'];
  },
  total: MeasureTotalDto | null,
  signals: AttentionItem[] = [],
): DatasetHeadline {
  const d = w.dataset;
  const many = d.labels?.many ?? (d.shape === 'events' ? 'events' : 'rows');
  const measure = mainMeasure(d);
  const rows = w.snapshot ? Number(w.snapshot.rows) : !measure && total ? Number(total.n) : null;
  const nums: { label: string; value: string }[] = [
    { label: capital(many), value: rows === null ? '—' : rows.toLocaleString('en-US') },
  ];
  if (d.shape === 'measurements' && measure && total) {
    nums.push({ label: `Average ${measure}`, value: measureText(total.mean) });
    if (
      total.p10 !== null &&
      total.p10 !== undefined &&
      total.p90 !== null &&
      total.p90 !== undefined
    )
      nums.push({
        label: 'Middle 80%',
        value: `${measureText(total.p10)}–${measureText(total.p90)}`,
      });
  }
  let when = 'Every row';
  if (d.mode === 'snapshot') {
    if (!w.snapshot) when = 'No export committed yet';
    else {
      const at = new Date(w.snapshot.at);
      const day = at.toLocaleDateString('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        timeZone: 'UTC',
      });
      when = `As of the export of ${day}, ${at.toISOString().slice(11, 16)} UTC`;
    }
  }
  return {
    id: w.id,
    description: w.description,
    badge: d.mode === 'snapshot' ? `Snapshot · ${SHAPE_NAMES[d.shape]}` : SHAPE_NAMES[d.shape],
    nums,
    when,
    signals: [...signals].sort((a, b) => b.score - a.score),
  };
}
