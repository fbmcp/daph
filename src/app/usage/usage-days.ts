// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { UsageDayStat } from '../data/models/fleet';

const DAY_MS = 86_400_000;

/** One UTC day of the "Active time per day" chart. */
export interface UsageDay {
  day: string;
  seconds: number;
  users: number;
}

/**
 * Every UTC day of the range, oldest first, ending with the day of `toMs`. fbmcp-c lists only the days with activity,
 * so the days it leaves out get 0: one active day is then one bar among many, not one bar across the whole chart.
 */
export function fillDays(stats: readonly UsageDayStat[], days: number, toMs: number): UsageDay[] {
  const byDay = new Map(stats.map((s) => [s.day.slice(0, 10), s]));
  const last = Math.floor(toMs / DAY_MS) * DAY_MS;
  const out: UsageDay[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const day = new Date(last - i * DAY_MS).toISOString().slice(0, 10);
    const s = byDay.get(day);
    out.push({ day, seconds: s ? Number(s.seconds) : 0, users: s ? Number(s.users) : 0 });
  }
  return out;
}
