// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// What the page of someone who helps says, as pure functions over fbmcp-crud's answers.

import type { AssignedHouse, Notice } from '../data/models/assigned';
import type { CleaningState } from '../data/models/team';
import { addDays, day, weekday } from '../houses/words';

/** How far back the page lists what was done, and what should have been. */
export const BACK_DAYS = 30;
export const AHEAD_DAYS = 60;
/** How far ahead the stays go. */
export const STAY_DAYS = 90;

/** Today where the user is: at two in the night it is not yesterday. */
export function localToday(now = new Date()): string {
  const two = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

/** What owner and helper see of a cleaning alike. */
export interface CleaningLike {
  id: string;
  houseId: string;
  leavesOn: string;
  nextArrival: string | null;
  state: CleaningState;
  urgent: boolean;
  late: boolean;
}

export interface CleaningGroup<T> {
  id: 'late' | 'today' | 'week' | 'later' | 'done';
  title: string;
  cleanings: T[];
}

/** The cleanings by when they are due, without the empty groups. Cancelled ones are only told about, not listed. */
export function cleaningGroups<T extends CleaningLike>(
  cleanings: readonly T[],
  today: string,
): CleaningGroup<T>[] {
  const open = cleanings
    .filter((c) => c.state === 'planned')
    // Those before the next guest of the same day come first.
    .sort((a, b) => a.leavesOn.localeCompare(b.leavesOn) || Number(b.urgent) - Number(a.urgent));
  const week = addDays(today, 7);
  const ahead = open.filter((c) => !c.late);
  const groups: CleaningGroup<T>[] = [
    { id: 'late', title: 'Late', cleanings: open.filter((c) => c.late) },
    { id: 'today', title: 'Today', cleanings: ahead.filter((c) => c.leavesOn <= today) },
    {
      id: 'week',
      title: 'Next 7 days',
      cleanings: ahead.filter((c) => c.leavesOn > today && c.leavesOn < week),
    },
    { id: 'later', title: 'Later', cleanings: ahead.filter((c) => c.leavesOn >= week) },
    {
      id: 'done',
      title: 'Done',
      cleanings: cleanings
        .filter((c) => c.state === 'done')
        .sort((a, b) => b.leavesOn.localeCompare(a.leavesOn)),
    },
  ];
  return groups.filter((g) => g.cleanings.length);
}

/** When the next guest comes, as far as it matters for the cleaning. */
export function nextGuestText(c: CleaningLike, today: string): string {
  if (c.urgent) return 'The next guest arrives the same day';
  return c.nextArrival ? `The next guest arrives ${dayText(c.nextArrival, today)}` : '';
}

/** "Sat 4 Mar". */
export const dayText = (iso: string, today: string): string => `${weekday(iso)} ${day(iso, today)}`;

export function noticeText(n: Notice, today: string): string {
  const on = dayText(n.leavesOn, today);
  switch (n.kind) {
    case 'new':
      return `New cleaning on ${on}`;
    case 'moved':
      return n.before
        ? `The cleaning of ${dayText(n.before, today)} is now on ${on}`
        : `The cleaning is now on ${on}`;
    case 'cancelled':
      return `The cleaning on ${on} is cancelled`;
    case 'urgent':
      return `The next guest arrives on the day of the cleaning, ${on}`;
    case 'tomorrow':
      return `Reminder: cleaning on ${on}`;
  }
}

/** Where the house is, on one line. */
export const addressText = (h: AssignedHouse): string =>
  [h.address, h.neighbourhood, [h.postcode, h.city].filter(Boolean).join(' '), h.country]
    .filter(Boolean)
    .join(', ');
