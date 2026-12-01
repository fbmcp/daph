// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

/** Axis numbers: 950, 1.5k, 1.2M. */
export function compact(v: number): string {
  return Math.abs(v) >= 1e6
    ? +(v / 1e6).toFixed(1) + 'M'
    : Math.abs(v) >= 1e3
      ? +(v / 1e3).toFixed(1) + 'k'
      : String(v);
}

/** A bucket or range in UTC, as short as it can be: a date for whole days, times within one day. */
export function formatRange(from: number, to: number): string {
  const a = new Date(from * 1000);
  const b = new Date(to * 1000);
  const width = to - from;
  const date = (x: Date) =>
    x.toLocaleDateString(undefined, {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      timeZone: 'UTC',
    });
  const time = (x: Date) =>
    x.toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
      second: width < 60 ? '2-digit' : undefined,
      hourCycle: 'h23',
      timeZone: 'UTC',
    });
  if (width >= 86400 && width % 86400 === 0 && from % 86400 === 0) {
    return width === 86400 ? date(a) : `${date(a)} – ${date(new Date((to - 1) * 1000))}`;
  }
  const sameDay =
    a.toISOString().slice(0, 10) === new Date((to - 1) * 1000).toISOString().slice(0, 10);
  return (
    (sameDay
      ? `${date(a)} ${time(a)} – ${time(b)}`
      : `${date(a)} ${time(a)} – ${date(b)} ${time(b)}`) + ' UTC'
  );
}
