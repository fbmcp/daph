// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// What the pages about privacy say.

import type { Kept, KeepingPeriod } from '../data/models/keeping';

const KEPT: Record<Kept, string> = {
  guests: "Guests' names, contact details and notes, after they have left",
  tenants: "Tenants' names, contact details and notes, after they have left",
  messages: 'Messages with guests, each after it was written',
  codeViews: 'Who looked at the code of a door, and when',
  supportVisits: 'When support could look at a house, and when it did',
  visits: 'Which pages you open here, and when',
  actions: 'What you changed in the settings here, and when',
  assistant: 'How much you use the assistant, and what you thought of its answers',
};

/** "3 years", "90 days"; years only where they are exact. */
export function keptFor(days: number): string {
  if (days === 0) return 'As long as your account exists';
  if (days % 365 === 0) return days === 365 ? '1 year' : `${days / 365} years`;
  return days === 1 ? '1 day' : `${days} days`;
}

/** Each kind of data with its time. One without words of its own is shown by its name, never left out. */
export const keptRows = (periods: readonly KeepingPeriod[]): { what: string; time: string }[] =>
  periods.map((p) => ({ what: KEPT[p.what as Kept] ?? p.what, time: keptFor(p.days) }));

export const moment = (iso: string): string =>
  new Date(iso).toLocaleString(undefined, { dateStyle: 'full', timeStyle: 'short' });
