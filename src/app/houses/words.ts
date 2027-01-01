// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// How My houses writes labels, money, dates, and places.

import type { House } from '../data/models/houses';
import { formatPropertyMoney } from '../workspaces/real-estate/real-estate-model';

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

export const SQ_FT_PER_SQ_M = 10.7639;

/** Square feet as m², to one decimal. */
export const squareMetres = (squareFeet: number): number =>
  Math.round((squareFeet / SQ_FT_PER_SQ_M) * 10) / 10;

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

/** How a price compares with a median: "12% above", "3% below", "in line with". */
export function versus(price: number, median: number): string {
  const d = (price - median) / median;
  if (Math.abs(d) < 0.02) return 'in line with';
  return `${Math.abs(d * 100).toFixed(0)}% ${d > 0 ? 'above' : 'below'}`;
}
