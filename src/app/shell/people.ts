// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The search over the user's own houses, guests and tenants. Names are matched here, so none is sent anywhere.

import type { House, Person } from '../data/models/houses';

const DAY = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
const dayText = (iso: string): string => DAY.format(new Date(iso + 'T00:00:00Z'));

/** Small letters without accents, so "jose" finds José. */
export const folded = (s: string): string =>
  s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

/** Whether every word of the query is in the text, in any order. */
export function matches(text: string, query: string): boolean {
  const hay = folded(text);
  return folded(query)
    .split(/\s+/)
    .filter(Boolean)
    .every((w) => hay.includes(w));
}

/** Where a house is, in one short note. */
export const houseHint = (h: House): string => h.city || 'House';

/** What the house is found by: its name, its address and its city. */
export const houseText = (h: House): string => [h.name, h.address, h.city].join(' ');

/** Who it is, where and when: "Guest · Loft · 3 May 2026". */
export function personHint(p: Person, house: string): string {
  const who = p.kind === 'tenancy' ? 'Tenant' : p.cancelled ? 'Cancelled' : 'Guest';
  return [who, house, dayText(p.from)].filter(Boolean).join(' · ');
}
