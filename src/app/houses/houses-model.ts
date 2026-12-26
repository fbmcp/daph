// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The pure side of My houses: labels, money and dates as text, the forms' fields, and the figures for the strips.

import type {
  Booking,
  BookingContact,
  BookingInput,
  House,
  HouseFigures,
  HouseInput,
  LedgerEntry,
  LedgerInput,
  MaintenanceInput,
  MaintenanceTask,
  Night,
  PortfolioSummary,
  PricesInput,
  Rent,
  RoiFigures,
  Tenancy,
  TenancyInput,
  UpcomingItem,
} from '../data/models/houses';
import type { HomeCity } from '../data/models/homes';
import { formatPropertyMoney } from '../workspaces/real-estate/real-estate-model';
import type { KpiCardItem } from '../ui/widgets/kpi-ribbon';

export const LABELS: Record<string, string> = {
  detached: 'Detached',
  'semi-detached': 'Semi-detached',
  terraced: 'Terraced',
  townhouse: 'Townhouse',
  villa: 'Villa',
  flat: 'Flat',
  other: 'Other',
  'square-feet': 'Square feet',
  'square-metres': 'Square metres',
  freehold: 'Freehold',
  leasehold: 'Leasehold',
  'short-let': 'Short let',
  'long-let': 'Long let',
  'own-use': 'Own use',
  direct: 'Direct',
  airbnb: 'Airbnb',
  booking: 'Booking.com',
  vrbo: 'Vrbo',
  tentative: 'Tentative',
  confirmed: 'Confirmed',
  cancelled: 'Cancelled',
  repair: 'Repair',
  inspection: 'Inspection',
  cleaning: 'Cleaning',
  garden: 'Garden',
  safety: 'Safety',
  renovation: 'Renovation',
  low: 'Low',
  normal: 'Normal',
  high: 'High',
  urgent: 'Urgent',
  planned: 'Planned',
  'in-progress': 'In progress',
  done: 'Done',
  none: 'Once',
  monthly: 'Monthly',
  quarterly: 'Quarterly',
  yearly: 'Yearly',
  income: 'Income',
  expense: 'Expense',
  rent: 'Rent',
  mortgage: 'Mortgage',
  tax: 'Tax',
  insurance: 'Insurance',
  utilities: 'Utilities',
  maintenance: 'Maintenance',
  management: 'Management',
  furnishing: 'Furnishing',
  'check-in': 'Check-in',
  'check-out': 'Check-out',
  all: 'Every night',
  weekend: 'Friday and Saturday nights',
  weekdays: 'Sunday to Thursday nights',
};

export const label = (v: string | null | undefined): string => (v ? (LABELS[v] ?? v) : '');

export const money = (v: number | null | undefined, currency: string): string =>
  v === null || v === undefined ? '—' : formatPropertyMoney(v, currency);

/** Money in whole units, such as "€1,050": what an owner compares with a bank statement. */
export function wholeMoney(v: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(v);
  } catch {
    return v.toFixed(0);
  }
}

/** Money to the penny, for tables. */
export function exactMoney(v: number | null | undefined, currency: string): string {
  if (v === null || v === undefined) return '—';
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(v);
  } catch {
    return v.toFixed(2);
  }
}

export const percent = (v: number | null | undefined, digits = 0): string =>
  v === null || v === undefined ? '—' : `${(v * 100).toFixed(digits)}%`;

const DAY = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' });
const DAY_YEAR = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
const MONTH = new Intl.DateTimeFormat(undefined, { month: 'short', timeZone: 'UTC' });

/** "4 Mar", or "4 Mar 2025" outside the year of `today`. */
export function day(iso: string | null | undefined, today?: string): string {
  if (!iso) return '—';
  const d = new Date(iso + 'T00:00:00Z');
  return today && iso.slice(0, 4) === today.slice(0, 4) ? DAY.format(d) : DAY_YEAR.format(d);
}

export const monthLabel = (yyyyMm: string): string =>
  MONTH.format(new Date(yyyyMm + '-01T00:00:00Z'));

/** Days from `from` to `to` (ISO dates); negative when `to` is earlier. */
export const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(to + 'T00:00:00Z') - Date.parse(from + 'T00:00:00Z')) / 86_400_000);

/** "today", "tomorrow", "in 5 days", "3 days ago". */
export function when(iso: string, today: string): string {
  const n = daysBetween(today, iso);
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}

const WEEKDAY = new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' });
/** "Sat". */
export const weekday = (iso: string): string => WEEKDAY.format(new Date(iso + 'T00:00:00Z'));

/** One line of the timeline, as a sentence. */
export function upcomingText(u: UpcomingItem): string {
  switch (u.kind) {
    case 'check-in':
      return `${u.title} checks in`;
    case 'check-out':
      return `${u.title} checks out`;
    case 'move-in':
      return `${u.title} moves in`;
    case 'move-out':
      return `${u.title} moves out`;
    case 'rent':
      return `Rent from ${u.title} is ${u.overdue ? 'overdue' : 'due'}`;
    default:
      return u.overdue ? `${u.title} is overdue` : `${u.title} is due`;
  }
}

/** The change of this month's income against last month's, as "+12%"; null without last month. */
export function change(
  now: number,
  before: number,
): { text: string; tone: 'ok' | 'danger' | 'neutral' } | null {
  if (!before) return null;
  const d = (now - before) / Math.abs(before);
  const text = `${d >= 0 ? '+' : '−'}${Math.abs(d * 100).toFixed(0)}%`;
  return { text, tone: Math.abs(d) < 0.005 ? 'neutral' : d > 0 ? 'ok' : 'danger' };
}

/** Without costs it is another figure, so it has another name. */
export const roiLabel = (r: RoiFigures): string => (r.costs ? 'ROI' : 'ROI before costs');

/** The headline figures of a summary (all houses, or one). */
export function summaryKpis(
  s: PortfolioSummary,
  currency: string,
  oneHouse = false,
): KpiCardItem[] {
  const vs = change(s.incomeMonth, s.incomeLastMonth);
  const items: KpiCardItem[] = [];
  if (!oneHouse) {
    items.push({
      id: 'houses',
      label: 'Houses',
      value: String(s.houseCount),
      sub: s.checkInsWeek ? `${s.checkInsWeek} check-ins this week` : 'No check-ins this week',
      clickable: false,
    });
  }
  items.push(
    {
      id: 'occupancy',
      label: 'Occupancy this month',
      value: percent(s.occupancyMonth),
      sub: s.occupancy12m === null ? 'No short lets' : `${percent(s.occupancy12m)} over 12 months`,
      clickable: false,
    },
    {
      id: 'income',
      label: 'Income this month',
      value: money(s.incomeMonth, currency),
      delta: vs?.text,
      tone: vs?.tone ?? 'neutral',
      sub: `${money(s.incomeLastMonth, currency)} last month`,
      clickable: false,
    },
    {
      id: 'net',
      label: 'Net this year',
      value: money(s.netYtd, currency),
      tone: s.netYtd < 0 ? 'danger' : 'neutral',
      sub: `${money(s.incomeYtd, currency)} in, ${money(s.costsYtd, currency)} out`,
      clickable: false,
    },
  );
  // One house shows its return with the amounts behind it, on its page.
  if (!oneHouse && s.roi) {
    items.push({
      id: 'roi',
      label: roiLabel(s.roi),
      value: percent(s.roi.rate, 1),
      tone: s.roi.rate < 0 ? 'danger' : 'neutral',
      sub: `${s.roi.houses} ${s.roi.houses === 1 ? 'house' : 'houses'}, last 12 full months`,
      clickable: false,
    });
  }
  items.push({
    id: 'maintenance',
    label: 'Maintenance',
    value: s.overdueTasks ? `${s.overdueTasks} overdue` : 'On track',
    tone: s.overdueTasks ? 'danger' : s.dueSoonTasks ? 'warn' : 'ok',
    sub: s.dueSoonTasks ? `${s.dueSoonTasks} due in the next 2 weeks` : 'Nothing due in 2 weeks',
    clickable: false,
  });
  return items;
}

/** How many rents are overdue, by house. */
export function lateRents(s: PortfolioSummary): Map<string, number> {
  const byHouse = new Map<string, number>();
  for (const u of s.upcoming)
    if (u.kind === 'rent' && u.overdue) byHouse.set(u.houseId, (byHouse.get(u.houseId) ?? 0) + 1);
  return byHouse;
}

/** One sentence on what needs the user, before any figure. */
export function verdict(s: PortfolioSummary): string {
  const parts: string[] = [];
  const guests = s.houses.reduce((sum, h) => sum + h.requests, 0);
  if (guests)
    parts.push(`${guests} ${guests === 1 ? 'guest waits' : 'guests wait'} for your answer`);
  const twice = s.houses.filter((h) => h.doubleBookings).map((h) => h.name);
  if (twice.length)
    parts.push(
      twice.length === 1
        ? `${twice[0]} is double booked`
        : `${twice.length} houses are double booked`,
    );
  const stuck = s.houses.filter((h) => h.channelProblem).length;
  if (stuck) parts.push(`the platforms need you for ${stuck} ${stuck === 1 ? 'house' : 'houses'}`);
  if (s.overdueTasks)
    parts.push(`${s.overdueTasks} overdue maintenance ${s.overdueTasks === 1 ? 'task' : 'tasks'}`);
  const rents = [...lateRents(s).values()].reduce((sum, n) => sum + n, 0);
  if (rents) parts.push(`${rents} overdue ${rents === 1 ? 'rent' : 'rents'}`);
  if (s.checkInsWeek)
    parts.push(
      `${s.checkInsWeek} ${s.checkInsWeek === 1 ? 'guest arrives' : 'guests arrive'} this week`,
    );
  if (s.dueSoonTasks)
    parts.push(
      `${s.dueSoonTasks} ${s.dueSoonTasks === 1 ? 'task is' : 'tasks are'} due within 2 weeks`,
    );
  if (!parts.length) return 'Nothing needs you this week.';
  const text = parts.join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1) + '.';
}

/** A house's state on its card, the most pressing thing first. */
export function houseState(
  h: HouseFigures,
  rentsLate: number,
): { text: string; tone: 'bad' | 'warn' | 'ok' } {
  if (h.requests)
    return {
      text: `${h.requests} ${h.requests === 1 ? 'guest waits' : 'guests wait'}`,
      tone: 'bad',
    };
  if (h.doubleBookings) return { text: 'Double booked', tone: 'bad' };
  if (h.channelProblem) return { text: 'Platforms need you', tone: 'bad' };
  const late = h.overdueTasks + rentsLate;
  if (late) return { text: `${late} overdue`, tone: 'bad' };
  if (h.openTasks) return { text: `${h.openTasks} open`, tone: 'warn' };
  return { text: 'On track', tone: 'ok' };
}

/** Where a card opens: the tab that solves what it says; null: the overview. */
export function firstTab(h: HouseFigures): 'platforms' | 'bookings' | null {
  if (h.requests) return 'platforms';
  if (h.doubleBookings) return 'bookings';
  return h.channelProblem ? 'platforms' : null;
}

// ---- forms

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

export type EditorKind = 'house' | 'booking' | 'tenancy' | 'prices' | 'task' | 'entry';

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
};

export const EDITOR_TITLES: Record<EditorKind, [string, string]> = {
  house: ['Add a house', 'Edit the house'],
  booking: ['Add a booking', 'Edit the booking'],
  tenancy: ['Add a tenant', 'Edit the tenancy'],
  prices: ['Set prices', 'Set prices'],
  task: ['Add a maintenance task', 'Edit the task'],
  entry: ['Add income or a cost', 'Edit the entry'],
};

const text = (v: string | number | null | undefined): string =>
  v === null || v === undefined ? '' : String(v);

const SQ_FT_PER_SQ_M = 10.7639;
/** Square feet as m², to one decimal. */
export const squareMetres = (squareFeet: number): number =>
  Math.round((squareFeet / SQ_FT_PER_SQ_M) * 10) / 10;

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

export function bookingDraft(b: Booking | null, today: string): Draft {
  return {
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

export function addDays(iso: string, n: number): string {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** The month `n` months after `yyyyMm` ("2026-12", 1 → "2027-01"). */
export function shiftMonth(yyyyMm: string, n: number): string {
  const d = new Date(yyyyMm + '-01T00:00:00Z');
  d.setUTCMonth(d.getUTCMonth() + n);
  return d.toISOString().slice(0, 7);
}

const MONTH_YEAR = new Intl.DateTimeFormat(undefined, {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

/** "December 2026". */
export const monthTitle = (yyyyMm: string): string =>
  MONTH_YEAR.format(new Date(yyyyMm + '-01T00:00:00Z'));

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
  contact: BookingContact | null,
  currency: string,
  today: string,
): Fact[] => [
  { label: 'Guest', value: b.guestName },
  { label: 'Status', value: label(b.status) },
  { label: 'Stay', value: `${day(b.checkIn, today)} → ${day(b.checkOut, today)}` },
  ...moneyFacts(b, contact, currency),
];

/** What a booking brings, and how to reach its guest. */
export function moneyFacts(b: Booking, contact: BookingContact | null, currency: string): Fact[] {
  const money = b.currency ?? currency;
  const facts: (Fact | null)[] = [
    b.guests === null ? null : { label: 'Guests', value: String(b.guests) },
    { label: 'Paid by the guest', value: exactMoney(b.grossAmount, money) },
    { label: 'Fees', value: exactMoney(b.fees, money) },
    { label: 'You get', value: exactMoney(b.netAmount, money) },
    b.reservationCode ? { label: 'Reservation', value: b.reservationCode } : null,
    contact?.phone
      ? {
          label: 'Phone',
          value: contact.phone,
          href: `tel:${contact.phone.replace(/[^+\d]/g, '')}`,
        }
      : null,
    contact?.email
      ? {
          label: 'Email',
          value: contact.email,
          href: `mailto:${encodeURIComponent(contact.email)}`,
        }
      : null,
    contact?.message ? { label: `From ${b.source}`, value: contact.message } : null,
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

/** What is wrong with a draft before it is sent, or null. The API checks again. */
export function draftProblem(
  kind: EditorKind,
  d: Draft,
  places: readonly PlaceOption[] = [],
): string | null {
  for (const f of FIELDS[kind]) {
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
  if (kind === 'house' && places.length && str(d, 'place') && !findPlace(str(d, 'place'), places))
    return 'Pick the market area from the list, or leave it empty.';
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

const str = (d: Draft, k: string): string => String(d[k] ?? '').trim();
const optStr = (d: Draft, k: string): string | null => str(d, k) || null;
const optNum = (d: Draft, k: string): number | null =>
  str(d, k) === '' ? null : Number(str(d, k));
const num = (d: Draft, k: string): number => Number(str(d, k) || 0);

export function houseInput(d: Draft, places: readonly PlaceOption[] = []): HouseInput {
  const size = optNum(d, 'size');
  const metres = str(d, 'sizeUnit') === 'square-metres';
  return {
    name: str(d, 'name'),
    placeId: findPlace(str(d, 'place'), places)?.id ?? optStr(d, 'place'),
    currency: str(d, 'currency'),
    postcode: optStr(d, 'postcode'),
    address: optStr(d, 'address'),
    neighbourhood: optStr(d, 'neighbourhood'),
    city: optStr(d, 'city'),
    country: optStr(d, 'country'),
    type: str(d, 'type') as HouseInput['type'],
    tenure: str(d, 'tenure') as HouseInput['tenure'],
    bedrooms: optNum(d, 'bedrooms'),
    bathrooms: optNum(d, 'bathrooms'),
    squareFeet: size === null ? null : Math.round(metres ? size * SQ_FT_PER_SQ_M : size),
    sizeUnit: str(d, 'sizeUnit') as HouseInput['sizeUnit'],
    yearBuilt: optNum(d, 'yearBuilt'),
    rentalMode: str(d, 'rentalMode') as HouseInput['rentalMode'],
    nightlyRate: optNum(d, 'nightlyRate'),
    monthlyRent: optNum(d, 'monthlyRent'),
    minNights: optNum(d, 'minNights'),
    maxGuests: optNum(d, 'maxGuests'),
    timeZone: optStr(d, 'timeZone'),
    contactEmail: optStr(d, 'contactEmail'),
    contactPhone: optStr(d, 'contactPhone'),
    latitude: optNum(d, 'latitude'),
    longitude: optNum(d, 'longitude'),
    purchasePrice: optNum(d, 'purchasePrice'),
    purchaseDate: optStr(d, 'purchaseDate'),
    currentValue: optNum(d, 'currentValue'),
    notes: optStr(d, 'notes'),
    archived: d['archived'] === true,
  };
}

export function bookingInput(d: Draft): BookingInput {
  return {
    guestName: str(d, 'guestName'),
    status: str(d, 'status') as BookingInput['status'],
    checkIn: str(d, 'checkIn'),
    checkOut: str(d, 'checkOut'),
    guests: optNum(d, 'guests'),
    channel: str(d, 'channel') as BookingInput['channel'],
    grossAmount: num(d, 'grossAmount'),
    fees: num(d, 'fees'),
    notes: optStr(d, 'notes'),
  };
}

export function tenancyInput(d: Draft): TenancyInput {
  return {
    tenantName: str(d, 'tenantName'),
    startsOn: str(d, 'startsOn'),
    endsOn: optStr(d, 'endsOn'),
    monthlyRent: num(d, 'monthlyRent'),
    deposit: optNum(d, 'deposit'),
    rentDay: num(d, 'rentDay'),
    notes: optStr(d, 'notes'),
  };
}

export function pricesInput(d: Draft): PricesInput {
  return {
    from: str(d, 'from'),
    to: str(d, 'to'),
    nights: str(d, 'nights') as PricesInput['nights'],
    price: optNum(d, 'price'),
    minNights: optNum(d, 'minNights'),
    reset: d['reset'] === true,
  };
}

export function taskInput(d: Draft): MaintenanceInput {
  return {
    title: str(d, 'title'),
    category: str(d, 'category') as MaintenanceInput['category'],
    priority: str(d, 'priority') as MaintenanceInput['priority'],
    dueDate: str(d, 'dueDate'),
    status: str(d, 'status') as MaintenanceInput['status'],
    recurrence: str(d, 'recurrence') as MaintenanceInput['recurrence'],
    vendor: optStr(d, 'vendor'),
    estimatedCost: optNum(d, 'estimatedCost'),
    actualCost: optNum(d, 'actualCost'),
    completedOn: optStr(d, 'completedOn'),
    notes: optStr(d, 'notes'),
  };
}

export function entryInput(d: Draft): LedgerInput {
  return {
    date: str(d, 'date'),
    kind: str(d, 'kind') as LedgerInput['kind'],
    category: str(d, 'category') as LedgerInput['category'],
    amount: num(d, 'amount'),
    description: optStr(d, 'description'),
  };
}

/** A task as "done today", keeping everything else: the one-click "Mark done". */
export function doneInput(t: MaintenanceTask, today: string): MaintenanceInput {
  return { ...taskInput(taskDraft(t, today)), status: 'done', completedOn: today };
}

/** Where a house is, on one line: street, neighbourhood, city, postcode, country. */
export function houseLocation(h: House): string {
  return [h.address, h.neighbourhood, h.city, h.postcode, h.country].filter((p) => p).join(', ');
}

/**
 * A house's size in short: "2 bed · 1 bath · 650 sq ft · built 1890"; empty when nothing is known.
 * A field the API did not send (an older fbmcp-crud) counts as unknown, like null.
 */
export function houseSize(h: House): string {
  const known = (v: number | null | undefined): v is number => typeof v === 'number';
  return [
    known(h.bedrooms) ? `${h.bedrooms} bed` : '',
    known(h.bathrooms) ? `${h.bathrooms} bath` : '',
    !known(h.squareFeet)
      ? ''
      : h.sizeUnit === 'square-metres'
        ? `${Math.round(squareMetres(h.squareFeet)).toLocaleString('en-GB')} m²`
        : `${h.squareFeet.toLocaleString('en-GB')} sq ft`,
    known(h.yearBuilt) ? `built ${h.yearBuilt}` : '',
  ]
    .filter((p) => p)
    .join(' · ');
}

/** The tallest bar of the monthly chart, so each month's bars share one scale. */
export function monthScale(s: PortfolioSummary): number {
  return Math.max(1, ...s.months.flatMap((m) => [m.income, m.costs]));
}

/** How a price compares with a median: "12% above", "3% below", "in line with". */
export function versus(price: number, median: number): string {
  const d = (price - median) / median;
  if (Math.abs(d) < 0.02) return 'in line with';
  return `${Math.abs(d * 100).toFixed(0)}% ${d > 0 ? 'above' : 'below'}`;
}
