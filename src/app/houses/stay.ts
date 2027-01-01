// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// One booking or tenancy as its popup shows it, and how the calendar of all houses places it.

import type { Booking, CalendarStay, StayContact } from '../data/models/houses';
import { FIELDS } from './fields';
import { barsBetween, Stay } from './month-grid';
import {
  contactFacts,
  Fact,
  moneyFacts,
  platformFacts,
  platformLink,
  rentText,
} from './record-facts';
import { addDays, daysBetween, exactMoney, label } from './words';

export type StayRecord = Stay['record'];

/** What a calendar already knows of a stay, so its popup says it before the rest is read. */
export interface StayHead {
  kind: 'booking' | 'tenancy';
  name: string;
  from: string;
  /** The day it ends; null: no end. */
  to: string | null;
  /** "Airbnb", "Direct"; empty for a tenant. */
  via: string;
  /** "Confirmed", "Tentative", "Cancelled" or "Tenant". */
  state: string;
  doubled: boolean;
}

/** The platform's own name, or how the booking was made. Empty for a tenant. */
export const stayVia = (s: CalendarStay): string =>
  s.kind === 'tenancy' ? '' : (s.source ?? (s.channel ? label(s.channel) : ''));

export const calendarHead = (s: CalendarStay): StayHead => ({
  kind: s.kind,
  name: s.name,
  from: s.from,
  to: s.to,
  via: stayVia(s),
  state: s.kind === 'tenancy' ? 'Tenant' : s.tentative ? 'Tentative' : 'Confirmed',
  doubled: s.doubleBooked,
});

export const stayHead = (s: Stay): StayHead => ({
  kind: s.record.kind,
  name: s.name,
  from: s.from,
  to: s.to,
  via:
    s.record.kind === 'booking' ? (s.record.booking.source ?? label(s.record.booking.channel)) : '',
  state: s.look === 'tenancy' ? 'Tenant' : label(s.look),
  doubled: s.doubled,
});

/** What the popup lists under the name and the dates. */
export function stayFacts(
  record: StayRecord,
  contact: StayContact | null,
  currency: string,
  today: string,
): Fact[] {
  if (record.kind === 'booking') {
    const b = record.booking;
    const facts = moneyFacts(b, contact, currency);
    return b.notes ? [...facts, { label: 'Notes', value: b.notes }] : facts;
  }
  const t = record.tenancy;
  const facts: Fact[] = [{ label: 'Monthly rent', value: exactMoney(t.monthlyRent, currency) }];
  if (t.deposit !== null) facts.push({ label: 'Deposit', value: exactMoney(t.deposit, currency) });
  facts.push({ label: 'Next rent', value: rentText(t, today) || 'Nothing to pay' });
  facts.push(...contactFacts(contact));
  if (t.notes) facts.push({ label: 'Notes', value: t.notes });
  return facts;
}

/** The form of a platform's booking: all of it is shown, and only the notes change. */
export const platformForm = (
  b: Booking,
  contact: StayContact | null,
  currency: string,
  today: string,
) => ({
  title: `Booking from ${b.source}`,
  facts: platformFacts(b, contact, currency, today),
  fields: PLATFORM_FIELDS,
  elsewhere: {
    text: `Change or cancel it on ${b.source}. The change then shows here.`,
    link: `Open ${b.source}`,
    href: platformLink(b),
  },
});
const PLATFORM_FIELDS = FIELDS.booking.filter((f) => f.key === 'notes');

interface Held {
  id: string;
  name: string;
  from: string;
  to: string | null;
}

/** The others that hold a night of this stay. The day one ends is free for the next. */
export const clashesWith = <T extends Held>(stay: Held, others: readonly T[]): T[] =>
  others.filter(
    (o) => o.id !== stay.id && (!o.to || o.to > stay.from) && (!stay.to || stay.to > o.from),
  );

/** A stay in a row of days. It starts and ends in the middle of a day, so a departure and an arrival both show. */
export interface DayBar<T> {
  stay: T;
  /** In days from the start of the row: 1.5 is the middle of the second day. */
  left: number;
  width: number;
  lane: number;
  /** It began before the row, or goes on after it. */
  before: boolean;
  after: boolean;
}

/** The stays over `days` days from `start`, and the nights nobody holds. */
export function dayRow<T extends Held>(
  stays: readonly T[],
  start: string,
  days: number,
): { bars: DayBar<T>[]; lanes: number; taken: boolean[] } {
  // From the night before: who leaves on the first day still holds its morning.
  const { bars, lanes } = barsBetween(stays, addDays(start, -1), addDays(start, days));
  const taken = Array<boolean>(days).fill(false);
  return {
    lanes: Math.max(lanes, 1),
    taken: bars.reduce((all, b) => {
      for (let i = b.col - 1; i < b.col - 1 + b.span; i++) if (i >= 0) all[i] = true;
      return all;
    }, taken),
    bars: bars.map(({ stay, lane }) => {
      const from = daysBetween(start, stay.from) + 0.5;
      const to = stay.to ? daysBetween(start, stay.to) + 0.5 : Infinity;
      const left = Math.max(0, from);
      return {
        stay,
        lane,
        left,
        width: Math.min(days, to) - left,
        before: from < 0,
        after: to > days,
      };
    }),
  };
}
