// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The stays of a house, laid over the days of a calendar.

import type { Booking, Tenancy } from '../data/models/houses';
import { channelText } from './record-facts';
import { addDays, daysBetween, shiftMonth, weekday } from './words';

/** What holds a house's nights: a booking or a tenancy, as the calendar draws it. */
export interface Stay {
  id: string;
  name: string;
  from: string;
  /** The day it ends, which is free again; null: no end. */
  to: string | null;
  look: 'confirmed' | 'tentative' | 'cancelled' | 'tenancy';
  /** What follows the name when there is room. */
  meta: string;
  /** It shares a night with another booking or a tenancy. */
  doubled: boolean;
  record: { kind: 'booking'; booking: Booking } | { kind: 'tenancy'; tenancy: Tenancy };
}

export const staysOf = (bookings: readonly Booking[], tenancies: readonly Tenancy[]): Stay[] => [
  ...bookings.map((b): Stay => ({
    id: b.id,
    name: b.guestName,
    from: b.checkIn,
    to: b.checkOut,
    look: b.status,
    meta: `${b.nights}n · ${channelText(b)}`,
    doubled: b.doubleBooked,
    record: { kind: 'booking', booking: b },
  })),
  ...tenancies.map((t): Stay => ({
    id: t.id,
    name: t.tenantName,
    from: t.startsOn,
    to: t.endsOn,
    look: 'tenancy',
    meta: 'tenant',
    doubled: false,
    record: { kind: 'tenancy', tenancy: t },
  })),
];

/** The first and the last day a month's grid shows. */
export function gridRange(yyyyMm: string): { from: string; to: string } {
  const weeks = monthGrid(yyyyMm, []);
  return { from: weeks[0]!.days[0]!.iso, to: weeks.at(-1)!.days[6]!.iso };
}

/** The piece of a stay inside a row of days: a week of the month, or a month of the calendar of all houses. */
export interface CalendarBar<T = Stay> {
  stay: T;
  /** The day of the row it starts on, from 0. */
  col: number;
  /** Nights it covers in this row. */
  span: number;
  /** Line inside the row, so stays that share a night do not cover each other. */
  lane: number;
  /** The check-in night is in this row (the piece is not carried over from the one before). */
  starts: boolean;
  /** The last night is in this row. */
  ends: boolean;
}

/** Draws the stays over the days from `start` up to `end`, the earlier ones of the list on the upper lines. */
export function barsBetween<T extends { from: string; to: string | null }>(
  stays: readonly T[],
  start: string,
  end: string,
): { bars: CalendarBar<T>[]; lanes: number } {
  const taken: boolean[][] = [];
  const bars: CalendarBar<T>[] = [];
  for (const s of stays) {
    const from = s.from > start ? s.from : start;
    const to = s.to && s.to < end ? s.to : end;
    if (from >= to) continue;
    const col = daysBetween(start, from);
    const span = daysBetween(from, to);
    let lane = 0;
    while (taken[lane]?.slice(col, col + span).some(Boolean)) lane++;
    taken[lane] ??= [];
    for (let i = col; i < col + span; i++) taken[lane]![i] = true;
    bars.push({
      stay: s,
      col,
      span,
      lane,
      starts: s.from >= start,
      ends: s.to !== null && s.to <= end,
    });
  }
  return { bars, lanes: taken.length };
}

export interface CalendarWeek {
  days: { iso: string; inMonth: boolean }[];
  bars: CalendarBar[];
  lanes: number;
}

/**
 * The weeks of a month, Monday first, with the stays drawn over their nights. A stay holds the nights from its first
 * day to the night before its last, so the day it ends is free for the next one.
 */
export function monthGrid(yyyyMm: string, stays: readonly Stay[]): CalendarWeek[] {
  const first = yyyyMm + '-01';
  const last = addDays(shiftMonth(yyyyMm, 1) + '-01', -1);
  const weekday = (new Date(first + 'T00:00:00Z').getUTCDay() + 6) % 7;
  // Not cancelled first, so the bookings that count keep the top rows.
  const order = [...stays].sort(
    (a, b) =>
      Number(a.look === 'cancelled') - Number(b.look === 'cancelled') ||
      a.from.localeCompare(b.from),
  );
  const weeks: CalendarWeek[] = [];
  for (let start = addDays(first, -weekday); start <= last; start = addDays(start, 7)) {
    const end = addDays(start, 7);
    const days = Array.from({ length: 7 }, (_, i) => {
      const iso = addDays(start, i);
      return { iso, inMonth: iso.slice(0, 7) === yyyyMm };
    });
    weeks.push({ days, ...barsBetween(order, start, end) });
  }
  return weeks;
}
