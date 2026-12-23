// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The pure side of My houses: labels, money and dates as text, the forms' fields, and the figures for the strips.

import type {
  Booking,
  BookingInput,
  House,
  HouseInput,
  LedgerEntry,
  LedgerInput,
  MaintenanceInput,
  MaintenanceTask,
  PortfolioSummary,
  UpcomingItem,
} from '../data/models/houses';
import { formatPropertyMoney } from '../workspaces/real-estate/real-estate-model';
import type { KpiCardItem } from '../ui/widgets/kpi-ribbon';

export const LABELS: Record<string, string> = {
  detached: 'Detached',
  'semi-detached': 'Semi-detached',
  terraced: 'Terraced',
  flat: 'Flat',
  other: 'Other',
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
};

export const label = (v: string | null | undefined): string => (v ? (LABELS[v] ?? v) : '');

export const money = (v: number | null | undefined, currency: string): string =>
  v === null || v === undefined ? '—' : formatPropertyMoney(v, currency);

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

/** One line of the timeline, as a sentence. */
export function upcomingText(u: UpcomingItem): string {
  switch (u.kind) {
    case 'check-in':
      return `${u.title} checks in`;
    case 'check-out':
      return `${u.title} checks out`;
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
    {
      id: 'maintenance',
      label: 'Maintenance',
      value: s.overdueTasks ? `${s.overdueTasks} overdue` : 'On track',
      tone: s.overdueTasks ? 'danger' : s.dueSoonTasks ? 'warn' : 'ok',
      sub: s.dueSoonTasks ? `${s.dueSoonTasks} due in the next 2 weeks` : 'Nothing due in 2 weeks',
      clickable: false,
    },
  );
  return items;
}

// ---- forms

export type FieldType = 'text' | 'textarea' | 'number' | 'date' | 'select' | 'checkbox';

export interface FieldSpec {
  key: string;
  label: string;
  type: FieldType;
  options?: readonly string[];
  required?: boolean;
  /** Shown under the field. */
  hint?: string;
  /** Spans the form's full width. */
  wide?: boolean;
}

/** What a form holds while it is edited: every value as the input shows it. */
export type Draft = Record<string, string | boolean>;

export type EditorKind = 'house' | 'booking' | 'task' | 'entry';

const PROPERTY_TYPES = ['detached', 'semi-detached', 'terraced', 'flat', 'other'] as const;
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

export const FIELDS: Record<EditorKind, readonly FieldSpec[]> = {
  house: [
    { key: 'name', label: 'Name', type: 'text', required: true },
    {
      key: 'postcode',
      label: 'Postcode',
      type: 'text',
      required: true,
      hint: 'Links the house to the market data.',
    },
    { key: 'address', label: 'Address', type: 'text', wide: true },
    { key: 'neighbourhood', label: 'Neighbourhood', type: 'text', hint: 'The area of the city.' },
    { key: 'city', label: 'City', type: 'text' },
    { key: 'country', label: 'Country', type: 'text' },
    { key: 'type', label: 'Type', type: 'select', options: PROPERTY_TYPES },
    { key: 'tenure', label: 'Tenure', type: 'select', options: ['freehold', 'leasehold'] },
    { key: 'bedrooms', label: 'Bedrooms', type: 'number' },
    { key: 'bathrooms', label: 'Bathrooms', type: 'number' },
    { key: 'squareFeet', label: 'Square feet', type: 'number', hint: 'Internal floor area.' },
    { key: 'yearBuilt', label: 'Year built', type: 'number' },
    {
      key: 'rentalMode',
      label: 'Use',
      type: 'select',
      options: ['short-let', 'long-let', 'own-use'],
    },
    { key: 'nightlyRate', label: 'Nightly rate', type: 'number', hint: 'For short lets.' },
    { key: 'monthlyRent', label: 'Monthly rent', type: 'number', hint: 'For long lets.' },
    { key: 'purchasePrice', label: 'Purchase price', type: 'number', hint: 'Gives the yield.' },
    { key: 'purchaseDate', label: 'Purchase date', type: 'date' },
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
      hint: 'When done, it goes to the money tab.',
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
  task: ['Add a maintenance task', 'Edit the task'],
  entry: ['Add income or a cost', 'Edit the entry'],
};

const text = (v: string | number | null | undefined): string =>
  v === null || v === undefined ? '' : String(v);

export function houseDraft(h: House | null): Draft {
  return {
    name: text(h?.name),
    postcode: text(h?.postcode),
    address: text(h?.address),
    neighbourhood: text(h?.neighbourhood),
    city: text(h?.city),
    country: text(h?.country),
    type: h?.type ?? 'flat',
    tenure: h?.tenure ?? 'freehold',
    bedrooms: text(h?.bedrooms),
    bathrooms: text(h?.bathrooms),
    squareFeet: text(h?.squareFeet),
    yearBuilt: text(h?.yearBuilt),
    rentalMode: h?.rentalMode ?? 'short-let',
    nightlyRate: text(h?.nightlyRate),
    monthlyRent: text(h?.monthlyRent),
    purchasePrice: text(h?.purchasePrice),
    purchaseDate: text(h?.purchaseDate),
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

/** One booking's piece inside one calendar week. */
export interface CalendarBar {
  booking: Booking;
  /** Day of the week the piece starts on: 0 is Monday. */
  col: number;
  /** Nights it covers in this week. */
  span: number;
  /** Row inside the week, so bookings that share a night do not cover each other. */
  lane: number;
  /** The check-in night is in this week (the piece is not carried over from last week). */
  starts: boolean;
  /** The last night is in this week. */
  ends: boolean;
}

export interface CalendarWeek {
  days: { iso: string; inMonth: boolean }[];
  bars: CalendarBar[];
  lanes: number;
}

/**
 * The weeks of a month, Monday first, with the bookings drawn over their nights. A booking holds the nights from its
 * check-in to the night before its check-out, so the check-out day is free for the next guest.
 */
export function monthGrid(yyyyMm: string, bookings: readonly Booking[]): CalendarWeek[] {
  const first = yyyyMm + '-01';
  const last = addDays(shiftMonth(yyyyMm, 1) + '-01', -1);
  const weekday = (new Date(first + 'T00:00:00Z').getUTCDay() + 6) % 7;
  // Not cancelled first, so the bookings that count keep the top rows.
  const order = [...bookings].sort(
    (a, b) =>
      Number(a.status === 'cancelled') - Number(b.status === 'cancelled') ||
      a.checkIn.localeCompare(b.checkIn),
  );
  const weeks: CalendarWeek[] = [];
  for (let start = addDays(first, -weekday); start <= last; start = addDays(start, 7)) {
    const end = addDays(start, 7);
    const days = Array.from({ length: 7 }, (_, i) => {
      const iso = addDays(start, i);
      return { iso, inMonth: iso.slice(0, 7) === yyyyMm };
    });
    const taken: boolean[][] = [];
    const bars: CalendarBar[] = [];
    for (const b of order) {
      const from = b.checkIn > start ? b.checkIn : start;
      const to = b.checkOut < end ? b.checkOut : end;
      if (from >= to) continue;
      const col = daysBetween(start, from);
      const span = daysBetween(from, to);
      let lane = 0;
      while (taken[lane]?.slice(col, col + span).some(Boolean)) lane++;
      taken[lane] ??= [];
      for (let i = col; i < col + span; i++) taken[lane]![i] = true;
      bars.push({
        booking: b,
        col,
        span,
        lane,
        starts: b.checkIn >= start,
        ends: b.checkOut <= end,
      });
    }
    weeks.push({ days, bars, lanes: taken.length });
  }
  return weeks;
}

/** What is wrong with a draft before it is sent, or null. The API checks again. */
export function draftProblem(kind: EditorKind, d: Draft): string | null {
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
    if (f.type === 'number' && typeof v === 'string' && Number(v) < 0)
      return `${f.label} cannot be negative.`;
  }
  if (kind === 'booking' && String(d['checkOut']) <= String(d['checkIn']))
    return 'Check-out must be after check-in.';
  if (kind === 'booking' && Number(d['fees'] || 0) > Number(d['grossAmount'] || 0))
    return 'Fees cannot be more than the amount paid.';
  return null;
}

const str = (d: Draft, k: string): string => String(d[k] ?? '').trim();
const optStr = (d: Draft, k: string): string | null => str(d, k) || null;
const optNum = (d: Draft, k: string): number | null =>
  str(d, k) === '' ? null : Number(str(d, k));
const num = (d: Draft, k: string): number => Number(str(d, k) || 0);

export function houseInput(d: Draft): HouseInput {
  return {
    name: str(d, 'name'),
    postcode: str(d, 'postcode'),
    address: optStr(d, 'address'),
    neighbourhood: optStr(d, 'neighbourhood'),
    city: optStr(d, 'city'),
    country: optStr(d, 'country'),
    type: str(d, 'type') as HouseInput['type'],
    tenure: str(d, 'tenure') as HouseInput['tenure'],
    bedrooms: optNum(d, 'bedrooms'),
    bathrooms: optNum(d, 'bathrooms'),
    squareFeet: optNum(d, 'squareFeet'),
    yearBuilt: optNum(d, 'yearBuilt'),
    rentalMode: str(d, 'rentalMode') as HouseInput['rentalMode'],
    nightlyRate: optNum(d, 'nightlyRate'),
    monthlyRent: optNum(d, 'monthlyRent'),
    purchasePrice: optNum(d, 'purchasePrice'),
    purchaseDate: optStr(d, 'purchaseDate'),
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
    known(h.squareFeet) ? `${h.squareFeet.toLocaleString('en-GB')} sq ft` : '',
    known(h.yearBuilt) ? `built ${h.yearBuilt}` : '',
  ]
    .filter((p) => p)
    .join(' · ');
}

/** The tallest bar of the monthly chart, so each month's bars share one scale. */
export function monthScale(s: PortfolioSummary): number {
  return Math.max(1, ...s.months.flatMap((m) => [m.income, m.costs]));
}

/** Which geography field of the sales workflow is the postcode district, if any. */
export function districtField(geography: readonly string[]): string | null {
  return geography.find((g) => /postcode/i.test(g) && /district|outward|area/i.test(g)) ?? null;
}

/** How a price compares with a median: "12% above", "3% below", "in line with". */
export function versus(price: number, median: number): string {
  const d = (price - median) / median;
  if (Math.abs(d) < 0.02) return 'in line with';
  return `${Math.abs(d * 100).toFixed(0)}% ${d > 0 ? 'above' : 'below'}`;
}
