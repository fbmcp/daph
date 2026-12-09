// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { FieldMeta, FieldPolarity } from '../core/dataset';

/** Axis numbers: 950, 1.5k, 1.2M. */
export function compact(v: number): string {
  return Math.abs(v) >= 1e6
    ? +(v / 1e6).toFixed(1) + 'M'
    : Math.abs(v) >= 1e3
      ? +(v / 1e3).toFixed(1) + 'k'
      : String(v);
}

const plainNumFmt = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
const intNumFmt = new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 });

/** Formats a numeric metric using Schema v5 field metadata (`format`, `unit`). */
export function formatFieldValue(value: number | null | undefined, meta?: FieldMeta): string {
  if (value == null || !Number.isFinite(value)) return '—';
  const unit = meta?.unit?.trim();
  switch (meta?.format) {
    case 'currency': {
      const digits = Math.abs(value) >= 1000 && Number.isInteger(value) ? 0 : 2;
      if (unit && /^[A-Z]{3}$/.test(unit)) {
        try {
          return new Intl.NumberFormat(undefined, {
            style: 'currency',
            currency: unit,
            maximumFractionDigits: digits,
          }).format(value);
        } catch {
          // Fall through if runtime rejects an uncommon currency code.
        }
      }
      const num = value.toLocaleString(undefined, {
        minimumFractionDigits: digits,
        maximumFractionDigits: digits,
      });
      if (!unit) return num;
      return unit.length <= 2 ? `${unit}${num}` : `${num} ${unit}`;
    }
    case 'percent': {
      const pct = unit === 'ratio' ? value * 100 : value;
      return `${Number(pct.toFixed(2))}%`;
    }
    case 'integer': {
      const formatted = intNumFmt.format(Math.round(value));
      return unit ? `${formatted} ${unit}` : formatted;
    }
    case 'compact': {
      const formatted = compact(value);
      return unit ? `${formatted} ${unit}` : formatted;
    }
    case 'durationMs': {
      const abs = Math.abs(value);
      if (abs < 1000) return `${Math.round(value)} ms`;
      if (abs < 60_000) return `${(value / 1000).toFixed(2)} s`;
      const mins = Math.floor(value / 60_000);
      const secs = Math.round((Math.abs(value) % 60_000) / 1000);
      return `${mins}m ${secs}s`;
    }
    default: {
      const formatted = plainNumFmt.format(value);
      return unit ? `${formatted} ${unit}` : formatted;
    }
  }
}

/** Human-readable field label from `FieldMeta.label` or normalized special names. */
export function fieldLabel(name: string, fieldMeta?: Record<string, FieldMeta>): string {
  const custom = fieldMeta?.[name]?.label?.trim();
  if (custom) return custom;
  if (name === '@source') return 'Source';
  if (name === '@time') return 'Time';
  return name;
}

/** Interprets whether a delta is favorable (`ok`), unfavorable (`bad`), or `neutral` given `FieldPolarity`. */
export function polarityTone(delta: number, polarity?: FieldPolarity): 'ok' | 'bad' | 'neutral' {
  if (!Number.isFinite(delta) || delta === 0 || !polarity || polarity === 'neutral') {
    return 'neutral';
  }
  if (polarity === 'higherBetter') return delta > 0 ? 'ok' : 'bad';
  return delta < 0 ? 'ok' : 'bad';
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

/** Share (0–1) as a percentage string: never shows "100%" unless the value is 100%, matching bar fills. */
export function formatShare(share: number): string {
  if (!Number.isFinite(share) || share <= 0) return '0%';
  const s = Math.min(1, share);
  if (s >= 1 - 1e-9) return '100%';
  if (s >= 0.995) return '99.9%';
  if (s < 0.001) return '<0.1%';
  if (s < 0.1) return `${(s * 100).toFixed(1)}%`;
  return `${Math.round(s * 100)}%`;
}
