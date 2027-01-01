// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// What a form shows when it opens, and what is wrong with it before it is sent.

import type {
  Booking,
  House,
  HouseFact,
  LedgerEntry,
  MaintenanceTask,
  StayContactInput,
  Tenancy,
} from '../data/models/houses';
import {
  type Draft,
  type EditorKind,
  type FieldSpec,
  FIELDS,
  findPlace,
  type PlaceOption,
} from './fields';
import { text } from './summary';
import { addDays, label, shiftMonth, squareMetres } from './words';

export function houseDraft(
  h: House | null,
  places: readonly PlaceOption[] = [],
  currency = 'EUR',
): Draft {
  const metres = h?.sizeUnit === 'square-metres';
  return {
    name: text(h?.name),
    // Without the list the id stays, so saving loses nothing.
    place: places.find((p) => p.id === h?.placeId)?.label ?? text(h?.placeId),
    postcode: text(h?.postcode),
    address: text(h?.address),
    neighbourhood: text(h?.neighbourhood),
    city: text(h?.city),
    country: text(h?.country),
    type: h?.type ?? 'flat',
    tenure: h?.tenure ?? 'freehold',
    bedrooms: text(h?.bedrooms),
    bathrooms: text(h?.bathrooms),
    size: text(h?.squareFeet && metres ? squareMetres(h.squareFeet) : h?.squareFeet),
    sizeUnit: h?.sizeUnit ?? 'square-metres',
    currency: h?.currency ?? currency,
    yearBuilt: text(h?.yearBuilt),
    rentalMode: h?.rentalMode ?? 'short-let',
    nightlyRate: text(h?.nightlyRate),
    monthlyRent: text(h?.monthlyRent),
    minNights: text(h?.minNights),
    maxGuests: text(h?.maxGuests),
    timeZone: text(h?.timeZone),
    contactEmail: text(h?.contactEmail),
    contactPhone: text(h?.contactPhone),
    latitude: text(h?.latitude),
    longitude: text(h?.longitude),
    purchasePrice: text(h?.purchasePrice),
    purchaseDate: text(h?.purchaseDate),
    currentValue: text(h?.currentValue),
    notes: text(h?.notes),
    archived: h?.archived ?? false,
  };
}

/** The contact fields of a form. Until a saved stay's contact is read they are left out, and saving changes nothing there. */
export const contactDraft = (c: StayContactInput | null): Draft =>
  c ? { phone: text(c.phone), email: text(c.email) } : {};

const NO_CONTACT: StayContactInput = { phone: null, email: null };

export function bookingDraft(b: Booking | null, today: string): Draft {
  return {
    ...contactDraft(b ? null : NO_CONTACT),
    guestName: text(b?.guestName),
    status: b?.status ?? 'confirmed',
    checkIn: b?.checkIn ?? today,
    checkOut: b?.checkOut ?? addDays(today, 2),
    guests: text(b?.guests),
    channel: b?.channel ?? 'direct',
    grossAmount: text(b?.grossAmount),
    fees: text(b?.fees ?? 0),
    notes: text(b?.notes),
  };
}

/** @param usualRent The house's monthly rent, for a new tenancy. */
export function tenancyDraft(
  t: Tenancy | null,
  today: string,
  usualRent: number | null = null,
): Draft {
  return {
    ...contactDraft(t ? null : NO_CONTACT),
    tenantName: text(t?.tenantName),
    startsOn: t?.startsOn ?? today,
    endsOn: text(t?.endsOn),
    monthlyRent: text(t?.monthlyRent ?? usualRent),
    rentDay: text(t?.rentDay ?? 1),
    deposit: text(t?.deposit),
    notes: text(t?.notes),
  };
}

/** Prices are for a range of nights: a new one runs to the end of its month. */
export function pricesDraft(from: string): Draft {
  return {
    from,
    to: addDays(shiftMonth(from.slice(0, 7), 1) + '-01', -1),
    nights: 'all',
    price: '',
    minNights: '',
    reset: false,
  };
}

export function taskDraft(t: MaintenanceTask | null, today: string): Draft {
  return {
    title: text(t?.title),
    category: t?.category ?? 'repair',
    priority: t?.priority ?? 'normal',
    dueDate: t?.dueDate ?? addDays(today, 7),
    status: t?.status ?? 'planned',
    recurrence: t?.recurrence ?? 'none',
    vendor: text(t?.vendor),
    estimatedCost: text(t?.estimatedCost),
    actualCost: text(t?.actualCost),
    completedOn: text(t?.completedOn),
    notes: text(t?.notes),
  };
}

export function entryDraft(e: LedgerEntry | null, today: string): Draft {
  return {
    date: e?.date ?? today,
    kind: e?.kind ?? 'expense',
    category: e?.category ?? 'utilities',
    amount: text(e?.amount),
    description: text(e?.description),
  };
}

export function factDraft(f: HouseFact | null): Draft {
  return {
    text: text(f?.text),
    question: text(f?.question),
    caveat: text(f?.caveat),
    topic: text(f?.topic),
    audience: f?.audience ?? 'booked',
  };
}

/** What is wrong with a draft before it is sent, or null. The API checks again. */
export function draftProblem(
  kind: EditorKind,
  d: Draft,
  places: readonly PlaceOption[] = [],
): string | null {
  const problem = fieldProblem(FIELDS[kind], d);
  if (problem) return problem;
  if (kind === 'house' && places.length && str(d, 'place') && !findPlace(str(d, 'place'), places))
    return 'Pick the market area from the list, or leave it empty.';
  if ((kind === 'booking' || kind === 'tenancy') && /^(?!\+|00)./.test(str(d, 'phone')))
    return 'Start the phone with its country code, such as +44.';
  if (
    (kind === 'booking' || kind === 'tenancy') &&
    !/^$|^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(str(d, 'email'))
  )
    return 'The email must look like name@example.com.';
  if (kind === 'booking' && String(d['checkOut']) <= String(d['checkIn']))
    return 'Check-out must be after check-in.';
  if (kind === 'tenancy' && d['endsOn'] && String(d['endsOn']) <= String(d['startsOn']))
    return 'The day they move out must be after the day they move in.';
  if (kind === 'prices' && String(d['to']) < String(d['from']))
    return 'The last night must not be before the first.';
  if (kind === 'prices' && !d['reset'] && !str(d, 'price') && !str(d, 'minNights'))
    return 'Give a price, a shortest stay or both.';
  if (kind === 'booking' && Number(d['fees'] || 0) > Number(d['grossAmount'] || 0))
    return 'Fees cannot be more than the amount paid.';
  return null;
}

/** What is wrong with a single field of a form: the first that is missing or no number. */
export function fieldProblem(fields: readonly FieldSpec[], d: Draft): string | null {
  for (const f of fields) {
    const v = d[f.key];
    if (f.required && (typeof v !== 'string' || v.trim() === '')) return `${f.label} is required.`;
    if (
      f.type === 'number' &&
      typeof v === 'string' &&
      v.trim() !== '' &&
      !Number.isFinite(Number(v))
    )
      return `${f.label} must be a number.`;
    if (f.type === 'number' && !f.signed && typeof v === 'string' && Number(v) < 0)
      return `${f.label} cannot be negative.`;
  }
  return null;
}

export const str = (d: Draft, k: string): string => String(d[k] ?? '').trim();
