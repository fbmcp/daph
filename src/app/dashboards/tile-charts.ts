// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// A tile's data shaped for the chart it draws: pie slices, histogram values and table rows, from series over time
// (ChartData) or from a ranking (RankRow[]).

import { seriesVar } from '../charts/palette';
import { Slice } from '../charts/shape-charts';
import { ChartData } from '../charts/time-chart';
import { RankRow, signed } from './tile-data';

const numbers = new Intl.NumberFormat();

/** Each series' sum over the range, for a pie. Gaps (NaN) count as nothing. */
export function seriesSlices(d: ChartData): Slice[] {
  return d.series.map((s, i) => ({
    label: s.label,
    value: Array.from(s.counts).reduce((a, v) => a + (Number.isFinite(v) ? v : 0), 0),
    color: s.colorToken
      ? `var(${s.colorToken})`
      : s.other
        ? 'var(--s-other)'
        : seriesVar(i, d.series.length),
  }));
}

/** One value per bucket, for a histogram: the sum of the series; NaN where no series has a value. */
export function bucketValues(d: ChartData): number[] {
  return Array.from(d.x, (_, i) => {
    let sum = NaN;
    for (const s of d.series) {
      const v = s.counts[i];
      if (Number.isFinite(v)) sum = (Number.isNaN(sum) ? 0 : sum) + v;
    }
    return sum;
  });
}

/** What a bucket is, in words: "days", "hours". */
export function bucketUnit(d: ChartData): string {
  if (d.bucketSeconds === 86_400) return 'days';
  if (d.bucketSeconds === 3_600) return 'hours';
  return 'time buckets';
}

/** A table of series over time: one row per bucket, one column per series, and a total when there are several. */
export function seriesTable(d: ChartData): { head: string[]; rows: string[][] } {
  const daily = d.bucketSeconds >= 86_400;
  const time = (x: number) =>
    new Date(x * 1000).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      ...(daily ? {} : { hour: '2-digit', minute: '2-digit' }),
      timeZone: 'UTC',
    });
  const many = d.series.length > 1;
  const cell = (v: number) => (Number.isFinite(v) ? numbers.format(v) : '–');
  const totals = bucketValues(d);
  return {
    head: [daily ? 'Day' : 'Time', ...d.series.map((s) => s.label), ...(many ? ['Total'] : [])],
    rows: Array.from(d.x, (x, i) => [
      time(x),
      ...d.series.map((s) => cell(s.counts[i])),
      ...(many ? [cell(totals[i])] : []),
    ]),
  };
}

/** A ranking as pie slices, in the theme's series colors. */
export function rankSlices(rows: RankRow[]): Slice[] {
  return rows.map((r, i) => ({ label: r.name, value: r.value, color: seriesVar(i, rows.length) }));
}

/** A ranking as a table: name, matches and, when compared, the change. */
export function rankTable(
  rows: RankRow[],
  name: string,
  compared: boolean,
  what = 'Matches',
): { head: string[]; rows: string[][] } {
  return {
    head: [name, what, ...(compared ? ['Change'] : [])],
    rows: rows.map((r) => [
      r.name,
      numbers.format(r.value),
      ...(compared ? [r.delta === null ? '–' : signed(r.delta)] : []),
    ]),
  };
}
