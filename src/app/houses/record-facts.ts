// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// What a record says besides its form: the guest, the money, the rent, and where to change it.

import type { Booking, HouseFact, Night, Rent, StayContact, Tenancy } from '../data/models/houses';
import { day, exactMoney, label, money } from './words';

/** The entries by topic, the topics as they first appear, and before them the entries without one. */
export function byTopic(facts: readonly HouseFact[]): { topic: string; facts: HouseFact[] }[] {
  const groups = new Map<string, { topic: string; facts: HouseFact[] }>([
    ['', { topic: '', facts: [] }],
  ]);
  for (const f of facts) {
    const key = (f.topic ?? '').toLowerCase();
    const group = groups.get(key) ?? { topic: f.topic ?? '', facts: [] };
    group.facts.push(f);
    groups.set(key, group);
  }
  return [...groups.values()].filter((g) => g.facts.length);
}

/** The platform's own name when the booking came from one: Channex passes on more platforms than the form lists. */
export const channelText = (b: Booking): string => b.source ?? label(b.channel);

/** What a form shows above its fields and does not let you change. */
export interface Fact {
  label: string;
  value: string;
  href?: string;
}

/** A platform's booking: all but the owner's notes is changed on the platform. */
export const platformFacts = (
  b: Booking,
  contact: StayContact | null,
  currency: string,
  today: string,
): Fact[] => [
  { label: 'Guest', value: b.guestName },
  { label: 'Status', value: label(b.status) },
  { label: 'Stay', value: `${day(b.checkIn, today)} → ${day(b.checkOut, today)}` },
  ...moneyFacts(b, contact, currency),
];

/** What a booking brings, and how to reach its guest. */
export function moneyFacts(b: Booking, contact: StayContact | null, currency: string): Fact[] {
  const money = b.currency ?? currency;
  const facts: (Fact | null)[] = [
    b.guests === null ? null : { label: 'Guests', value: String(b.guests) },
    { label: 'Paid by the guest', value: exactMoney(b.grossAmount, money) },
    { label: 'Fees', value: exactMoney(b.fees, money) },
    { label: 'You get', value: exactMoney(b.netAmount, money) },
    b.reservationCode ? { label: 'Reservation', value: b.reservationCode } : null,
    ...contactFacts(contact),
    contact?.message ? { label: `From ${b.source}`, value: contact.message } : null,
  ];
  return facts.filter((f) => f !== null);
}

/** How to reach a guest or a tenant, and the code of their stay. */
export function contactFacts(contact: StayContact | null): Fact[] {
  if (!contact) return [];
  const { phone, email, code } = contact;
  const facts: (Fact | null)[] = [
    phone ? { label: 'Phone', value: phone, href: `tel:${phone.replace(/[^+\d]/g, '')}` } : null,
    email ? { label: 'Email', value: email, href: `mailto:${encodeURIComponent(email)}` } : null,
    { label: 'Code', value: code },
  ];
  return facts.filter((f) => f !== null);
}

/** Where the owner changes a platform's booking; null for a platform whose address is not known. */
export function platformLink(b: Booking): string | null {
  switch (b.channel) {
    case 'airbnb':
      return b.reservationCode
        ? `https://www.airbnb.com/hosting/reservations/details/${encodeURIComponent(b.reservationCode)}`
        : 'https://www.airbnb.com/hosting/reservations';
    case 'booking':
      return 'https://admin.booking.com/';
    case 'vrbo':
      return 'https://www.vrbo.com/';
    default:
      return null;
  }
}

/** The rent to collect next: the oldest one not paid. */
export const nextRent = (t: Tenancy): Rent | null => t.rents.find((r) => !r.paidOn) ?? null;

/** "1 Mar · 2 overdue", "1 Apr"; empty when nothing is to be paid. */
export function rentText(t: Tenancy, today: string): string {
  const next = nextRent(t);
  if (!next) return '';
  const late = t.rents.filter((r) => r.overdue).length;
  return `${day(next.dueOn, today)}${late > 1 ? ` · ${late} overdue` : late ? ' · overdue' : ''}`;
}

/** A night's price in full, for its tooltip; empty without a price. */
export function nightText(n: Night | undefined, currency: string): string {
  if (!n || n.price === null) return '';
  const least = n.minNights > 1 ? `, at least ${n.minNights} nights` : '';
  return `${exactMoney(n.price, currency)} a night${least}`;
}
