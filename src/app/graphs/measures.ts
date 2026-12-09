// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { MeasurePointDto } from '../api/generated/models';
import type { Dataset, FieldMeta } from '../core/dataset';
import { EXPORT_MEAN } from '../overview/datasets';

/** fbmcp-c's dimension of each row's source (its terminal). */
export const SOURCE_DIMENSION = '@source';

export interface FieldOption {
  /** The value sent to fbmcp-c: a field, "@source", or "" for every row / the row count. */
  value: string;
  label: string;
}

/**
 * What to group by: every row, the subject (fbmcp-w adds it up like a dimension), each dimension field, and the
 * source. Personal fields are never offered.
 */
export function dimensionOptions(d: Dataset, sourceLabel: string): FieldOption[] {
  const s = d.subject && d.fields[d.subject.field] !== 'personal' ? d.subject : undefined;
  return [
    { value: '', label: 'All rows' },
    ...(s ? [{ value: s.field, label: `${s.label} (${s.field})` }] : []),
    ...fieldsOf(d, 'dimension')
      .filter((f) => f !== s?.field)
      .map((f) => ({ value: f, label: f })),
    { value: SOURCE_DIMENSION, label: sourceLabel },
  ];
}

/** The measure fields, sorted. */
export function measureOptions(d: Dataset): FieldOption[] {
  return fieldsOf(d, 'measure').map((f) => ({ value: f, label: f }));
}

function fieldsOf(d: Dataset, role: 'dimension' | 'measure'): string[] {
  return Object.entries(d.fields)
    .filter(([, r]) => r === role)
    .map(([f]) => f)
    .sort((a, b) => a.localeCompare(b));
}

/** True when the dataset has a dimension field: an events workflow shows a Breakdown only then. */
export function hasDimensions(d: Dataset): boolean {
  return Object.values(d.fields).some((r) => r === 'dimension');
}

/** True when the dataset has anything to add up or break down. */
export function hasMeasures(d: Dataset): boolean {
  return Object.values(d.fields).some((r) => r === 'measure' || r === 'dimension');
}

const compact = new Intl.NumberFormat('en-US', { maximumSignificantDigits: 4 });

/** A measure value for a table cell: up to 4 significant digits, "—" when there is none. */
export function measureText(v: number | string | null | undefined): string {
  const n = v === null || v === undefined || v === '' ? NaN : Number(v);
  return Number.isFinite(n) ? compact.format(n) : '—';
}

export interface Bar {
  label: string;
  count: number;
  /** Height as a share of the tallest bar, 0-1. */
  height: number;
}

/**
 * Bars for a distribution: one per exact value while there are at most `maxBars`, else the points
 * folded into `maxBars` equal-width bins between the lowest and highest point.
 */
export function distributionBars(points: readonly MeasurePointDto[], maxBars = 24): Bar[] {
  if (!points.length) return [];
  let bars: { label: string; count: number }[];
  if (points.length <= maxBars) {
    bars = points.map((p) => ({ label: measureText(p.value), count: Number(p.count) }));
  } else {
    const lo = Number(points[0].value);
    const hi = Number(points[points.length - 1].value);
    const width = (hi - lo) / maxBars || 1;
    bars = Array.from({ length: maxBars }, (_, i) => ({
      label: `${measureText(lo + i * width)}–${measureText(lo + (i + 1) * width)}`,
      count: 0,
    }));
    for (const p of points) {
      const i = Math.min(maxBars - 1, Math.floor((Number(p.value) - lo) / width));
      bars[i].count += Number(p.count);
    }
  }
  const top = Math.max(...bars.map((b) => b.count), 1);
  return bars.map((b) => ({ ...b, height: b.count / top }));
}

export interface VsAll {
  label: string;
  tone: 'up' | 'down' | 'flat';
  title: string;
}

/**
 * A value's average against the average of every row: "−12%" when it is 10% or more away (`EXPORT_MEAN`, the same
 * line the Overview draws). Which way is bad comes from the measure's polarity; with none, both ways are plain.
 */
export function vsAllComparison(
  mean: number | string | null | undefined,
  all: number | string | null | undefined,
  polarity: FieldMeta['polarity'] = 'neutral',
): VsAll | null {
  if (mean === null || mean === undefined || all === null || all === undefined) return null;
  const m = Number(mean);
  const a = Number(all);
  if (!Number.isFinite(m) || !Number.isFinite(a) || a === 0) return null;
  const diff = (m - a) / Math.abs(a);
  if (Math.abs(diff) < EXPORT_MEAN) return null;
  const worse =
    polarity === 'higherBetter' ? diff < 0 : polarity === 'lowerBetter' ? diff > 0 : null;
  return {
    label: `${diff > 0 ? '+' : '−'}${Math.round(Math.abs(diff) * 100)}%`,
    tone: worse === null ? 'flat' : worse ? 'up' : 'down',
    title: `Average ${measureText(m)} against ${measureText(a)} over every row`,
  };
}
