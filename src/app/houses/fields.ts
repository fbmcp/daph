// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The fields of every form in My houses, and the areas a house can be in.

import type { HomeCity } from '../data/models/homes';
import type { FactAudience } from '../data/models/houses';
import { label } from './words';

/** `place`: an area picked from the list of places, typed by its name. */
export type FieldType = 'place' | 'text' | 'textarea' | 'number' | 'date' | 'select' | 'checkbox';

export interface FieldSpec {
  key: string;
  label: string;
  type: FieldType;
  options?: readonly string[];
  /** What an option is called, when it is no word of `LABELS`. */
  names?: Readonly<Record<string, string>>;
  required?: boolean;
  /** A number that may be below zero. */
  signed?: boolean;
  /** A heading above the field: it starts a group. */
  section?: string;
  /** Shown under the field. */
  hint?: string;
  /** Spans the form's full width. */
  wide?: boolean;
}

/** What a form holds while it is edited: every value as the input shows it. */
export type Draft = Record<string, string | boolean>;

export type EditorKind = 'house' | 'booking' | 'tenancy' | 'prices' | 'task' | 'entry' | 'fact';

/** Who may be told what the owner wrote about a house. */
export const FACT_AUDIENCE: Readonly<Record<FactAudience, string>> = {
  booked: 'Only confirmed guests and tenants',
  anyone: 'Anyone who asks',
};

const PROPERTY_TYPES = [
  'flat',
  'villa',
  'townhouse',
  'detached',
  'semi-detached',
  'terraced',
  'other',
] as const;

const CURRENCIES = ['AED', 'EUR', 'GBP', 'USD'] as const;

const CHANNELS = ['direct', 'airbnb', 'booking', 'vrbo', 'other'] as const;

const CATEGORIES = [
  'repair',
  'inspection',
  'cleaning',
  'garden',
  'safety',
  'renovation',
  'other',
] as const;

const LEDGER_CATEGORIES = [
  'rent',
  'mortgage',
  'tax',
  'insurance',
  'utilities',
  'maintenance',
  'management',
  'furnishing',
  'other',
] as const;

/** Empty first: a house need not say its time zone. */
const TIME_ZONES: readonly string[] = ['', ...Intl.supportedValuesOf('timeZone')];

export const FIELDS: Record<EditorKind, readonly FieldSpec[]> = {
  house: [
    { key: 'name', label: 'Name', type: 'text', required: true },
    {
      key: 'place',
      label: 'Market area',
      type: 'place',
      hint: 'Pick it from the list to compare the house with its market.',
    },
    { key: 'address', label: 'Address', type: 'text', wide: true },
    { key: 'neighbourhood', label: 'Neighbourhood', type: 'text', hint: 'The area of the city.' },
    { key: 'city', label: 'City', type: 'text' },
    { key: 'postcode', label: 'Postcode', type: 'text' },
    { key: 'country', label: 'Country', type: 'text' },
    { key: 'type', label: 'Type', type: 'select', options: PROPERTY_TYPES },
    { key: 'tenure', label: 'Tenure', type: 'select', options: ['freehold', 'leasehold'] },
    { key: 'bedrooms', label: 'Bedrooms', type: 'number' },
    { key: 'bathrooms', label: 'Bathrooms', type: 'number' },
    { key: 'size', label: 'Size', type: 'number', hint: 'Internal floor area.' },
    {
      key: 'sizeUnit',
      label: 'Size in',
      type: 'select',
      options: ['square-metres', 'square-feet'],
    },
    { key: 'yearBuilt', label: 'Year built', type: 'number' },
    {
      key: 'rentalMode',
      label: 'Use',
      type: 'select',
      options: ['short-let', 'long-let', 'own-use'],
    },
    { key: 'currency', label: 'Currency', type: 'select', options: CURRENCIES },
    { key: 'nightlyRate', label: 'Nightly rate', type: 'number', hint: 'For short lets.' },
    { key: 'minNights', label: 'Shortest stay', type: 'number', hint: 'Nights, for short lets.' },
    { key: 'monthlyRent', label: 'Monthly rent', type: 'number', hint: 'For long lets.' },
    { key: 'purchasePrice', label: 'Purchase price', type: 'number', hint: 'Gives the ROI.' },
    { key: 'purchaseDate', label: 'Purchase date', type: 'date' },
    {
      key: 'currentValue',
      label: 'Worth now',
      type: 'number',
      hint: 'Your own estimate or asking price.',
    },
    { key: 'maxGuests', label: 'Most guests', type: 'number', section: 'For booking sites' },
    { key: 'timeZone', label: 'Time zone', type: 'select', options: TIME_ZONES },
    { key: 'contactEmail', label: 'Contact email', type: 'text' },
    { key: 'contactPhone', label: 'Contact phone', type: 'text' },
    { key: 'latitude', label: 'Latitude', type: 'number', signed: true },
    { key: 'longitude', label: 'Longitude', type: 'number', signed: true },
    { key: 'notes', label: 'Notes', type: 'textarea', wide: true },
    { key: 'archived', label: 'Archived: left out of the totals', type: 'checkbox', wide: true },
  ],
  booking: [
    { key: 'guestName', label: 'Guest', type: 'text', required: true },
    {
      key: 'status',
      label: 'Status',
      type: 'select',
      options: ['confirmed', 'tentative', 'cancelled'],
    },
    { key: 'phone', label: 'Phone', type: 'text', hint: 'With the country code, such as +44.' },
    { key: 'email', label: 'Email', type: 'text' },
    { key: 'checkIn', label: 'Check-in', type: 'date', required: true },
    { key: 'checkOut', label: 'Check-out', type: 'date', required: true },
    { key: 'guests', label: 'Guests', type: 'number' },
    { key: 'channel', label: 'Channel', type: 'select', options: CHANNELS },
    { key: 'grossAmount', label: 'Paid by the guest', type: 'number', required: true },
    { key: 'fees', label: 'Fees', type: 'number', hint: 'Platform and cleaning fees.' },
    { key: 'notes', label: 'Notes', type: 'textarea', wide: true },
  ],
  tenancy: [
    { key: 'tenantName', label: 'Tenant', type: 'text', required: true, wide: true },
    { key: 'phone', label: 'Phone', type: 'text', hint: 'With the country code, such as +44.' },
    { key: 'email', label: 'Email', type: 'text' },
    { key: 'startsOn', label: 'Moves in', type: 'date', required: true },
    { key: 'endsOn', label: 'Moves out', type: 'date', hint: 'Empty: no end is agreed.' },
    { key: 'monthlyRent', label: 'Monthly rent', type: 'number', required: true },
    {
      key: 'rentDay',
      label: 'Rent is due on day',
      type: 'number',
      required: true,
      hint: 'Of the month, 1 to 31.',
    },
    { key: 'deposit', label: 'Deposit', type: 'number' },
    { key: 'notes', label: 'Notes', type: 'textarea', wide: true },
  ],
  prices: [
    { key: 'from', label: 'First night', type: 'date', required: true },
    { key: 'to', label: 'Last night', type: 'date', required: true },
    {
      key: 'nights',
      label: 'Which nights',
      type: 'select',
      options: ['all', 'weekend', 'weekdays'],
      wide: true,
    },
    { key: 'price', label: 'Price a night', type: 'number', hint: 'Empty: stays as it is.' },
    { key: 'minNights', label: 'Shortest stay', type: 'number', hint: 'Empty: stays as it is.' },
    {
      key: 'reset',
      label: 'Go back to the usual price and shortest stay',
      type: 'checkbox',
      wide: true,
    },
  ],
  task: [
    { key: 'title', label: 'Task', type: 'text', required: true, wide: true },
    { key: 'category', label: 'Category', type: 'select', options: CATEGORIES },
    {
      key: 'priority',
      label: 'Priority',
      type: 'select',
      options: ['low', 'normal', 'high', 'urgent'],
    },
    { key: 'dueDate', label: 'Due', type: 'date', required: true },
    {
      key: 'status',
      label: 'Status',
      type: 'select',
      options: ['planned', 'in-progress', 'done', 'cancelled'],
    },
    {
      key: 'recurrence',
      label: 'Repeats',
      type: 'select',
      options: ['none', 'monthly', 'quarterly', 'yearly'],
      hint: 'Marking it done plans the next one.',
    },
    { key: 'vendor', label: 'Vendor', type: 'text' },
    { key: 'estimatedCost', label: 'Estimated cost', type: 'number' },
    {
      key: 'actualCost',
      label: 'Actual cost',
      type: 'number',
      hint: 'When the task is done, this becomes a cost.',
    },
    { key: 'completedOn', label: 'Done on', type: 'date' },
    { key: 'notes', label: 'Notes', type: 'textarea', wide: true },
  ],
  entry: [
    { key: 'date', label: 'Date', type: 'date', required: true },
    { key: 'kind', label: 'In or out', type: 'select', options: ['expense', 'income'] },
    { key: 'category', label: 'Category', type: 'select', options: LEDGER_CATEGORIES },
    { key: 'amount', label: 'Amount', type: 'number', required: true },
    { key: 'description', label: 'Description', type: 'text', wide: true },
  ],
  fact: [
    {
      key: 'text',
      label: 'What people should know',
      type: 'textarea',
      required: true,
      wide: true,
      hint: 'Such as: One parking space in the garage.',
    },
    {
      key: 'question',
      label: 'Question it answers (optional)',
      type: 'text',
      wide: true,
      hint: 'Such as: Is there parking?',
    },
    {
      key: 'caveat',
      label: 'Caveat (optional)',
      type: 'textarea',
      wide: true,
      hint: 'Such as: Vans higher than 2 m do not fit.',
    },
    { key: 'topic', label: 'Topic (optional)', type: 'text', hint: 'Such as: Parking.' },
    {
      key: 'audience',
      label: 'Who may be told',
      type: 'select',
      options: ['booked', 'anyone'],
      names: FACT_AUDIENCE,
      hint: 'Keep passwords and door codes to confirmed guests and tenants. Give such an entry a question or a topic: the AI sees only that, and suggests your answer word for word.',
    },
  ],
};

export const EDITOR_TITLES: Record<EditorKind, [string, string]> = {
  house: ['Add a house', 'Edit the house'],
  booking: ['Add a booking', 'Edit the booking'],
  tenancy: ['Add a tenant', 'Edit the tenancy'],
  prices: ['Set prices', 'Set prices'],
  task: ['Add a maintenance task', 'Edit the task'],
  entry: ['Add income or a cost', 'Edit the entry'],
  fact: ['Add something good to know', 'Edit the entry'],
};

/** The areas a house can be in, as the form offers them. */
export interface PlaceOption {
  id: string;
  /** "Dubai Marina, Dubai". */
  label: string;
  also: string[];
  city: string;
  currency: string;
}

export const placeOptions = (cities: readonly HomeCity[]): PlaceOption[] =>
  cities.flatMap((c) =>
    c.places.map((p) => ({
      id: p.id,
      label: `${p.name}, ${c.name}`,
      also: p.also,
      city: c.name,
      currency: c.currency,
    })),
  );

/** The place a typed text means: its label, one of its names, or its id. */
export function findPlace(typed: string, places: readonly PlaceOption[]): PlaceOption | null {
  const t = typed.trim().toLowerCase();
  if (!t) return null;
  const is = (n: string) => n.toLowerCase() === t;
  const exact = places.find((p) => is(p.id) || is(p.label));
  if (exact) return exact;
  // A name that two cities have says too little.
  const named = places.filter((p) => [p.label.slice(0, -p.city.length - 2), ...p.also].some(is));
  return named.length === 1 ? named[0]! : null;
}

/** A new house's draft after its area is picked: the area says the city and the currency. */
export function placePicked(d: Draft, places: readonly PlaceOption[]): Draft {
  const p = findPlace(String(d['place'] ?? ''), places);
  return p ? { ...d, city: d['city'] || p.city, currency: p.currency } : d;
}
