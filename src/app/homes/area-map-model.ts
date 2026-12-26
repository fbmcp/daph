// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The pure side of the area map: what the URL says, the rows, their colours, and the one sentence on top.

import { edges, GeoPin, GeoPoint, stepOf } from '../charts/geo';
import type { HomeAreas, HomeCity, HomeKind, HomeState } from '../data/models/homes';
import type { House } from '../data/models/houses';
import { moveText, shortMoney, signedPercent, STEADY } from '../houses/house-market';
import { whole } from './homes-model';

export type MapShow = 'price' | 'change' | 'rent' | 'yield';

export const SHOWS: { id: MapShow; label: string; says: string }[] = [
  { id: 'price', label: 'Prices', says: 'What homes sold for, per m²' },
  { id: 'change', label: 'Price change', says: 'Price per m² against a year earlier' },
  { id: 'rent', label: 'Rents', says: 'What homes rented for, a year' },
  { id: 'yield', label: 'Rent yield', says: 'A year of rent as a share of the price' },
];
export const TYPES: { id: HomeKind; label: string }[] = [
  { id: 'apartment', label: 'Apartments' },
  { id: 'house', label: 'Villas & townhouses' },
];
/** Where homes are only offered, many adverts do not say the type: they show under all homes. */
export const ASKED_TYPES: { id: HomeKind | null; label: string }[] = [
  { id: null, label: 'All homes' },
  { id: 'apartment', label: 'Apartments' },
  { id: 'house', label: 'Houses' },
];
export const STATES: { id: HomeState; label: string }[] = [
  { id: 'ready', label: 'Ready' },
  { id: 'offplan', label: 'Off-plan' },
];
export const BEDROOMS: { id: number | null; label: string }[] = [
  { id: null, label: 'Any size' },
  { id: 0, label: 'Studio' },
  ...[1, 2, 3, 4, 5].map((n) => ({ id: n, label: `${n} bed` })),
];

/** What the map shows. It lives in the URL, so a link opens the same map. */
export interface MapScope {
  city: string | null;
  show: MapShow;
  /** Null: all homes. */
  type: HomeKind | null;
  state: HomeState;
  bedrooms: number | null;
  /** The area picked. */
  area: string | null;
}

/** Reads the URL; an unknown value counts as absent. */
export function scopeOf(get: (key: string) => string | null): MapScope {
  const one = <T extends string>(key: string, from: { id: T }[]): T =>
    from.find((x) => x.id === get(key))?.id ?? from[0]!.id;
  const show = one('show', SHOWS);
  const beds = get('beds');
  return {
    city: get('city'),
    show,
    // The registers measure a villa differently for a rent and a sale, so only apartments have a yield.
    type: show === 'yield' ? 'apartment' : (TYPES.find((t) => t.id === get('type'))?.id ?? null),
    // A home that is not built yet is not let, so beside rents the prices are of ready homes too.
    state: show === 'yield' || show === 'rent' ? 'ready' : one('state', STATES),
    bedrooms: BEDROOMS.some((b) => b.id !== null && String(b.id) === beds) ? Number(beds) : null,
    area: get('area'),
  };
}

/** What a city can show of it: asking prices have no history and too few rents, and a register is read by type. */
export const scopeIn = (s: MapScope, city: HomeCity | null): MapScope =>
  city?.asking ? { ...s, show: 'price', state: 'ready' } : { ...s, type: s.type ?? 'apartment' };

export interface MapRow {
  /** The place's id, or the register's name for an area without one. */
  id: string;
  name: string;
  /** Homes behind the figure: sales, or rents. */
  homes: number;
  sales: number;
  rents: number;
  value: number | null;
  price: number | null;
  rate: number | null;
  change: number | null;
  rent: number | null;
  yield: number | null;
}

/** One row per area, the highest figure first; the areas with too few homes for one come last. */
export function mapRows(show: MapShow, sale: HomeAreas, rent: HomeAreas | null): MapRow[] {
  const rows = new Map<string, MapRow>();
  const at = (a: HomeAreas['areas'][number]): MapRow => {
    const id = a.placeId ?? a.name;
    let row = rows.get(id);
    if (!row) {
      row = {
        id,
        name: a.name,
        homes: 0,
        sales: 0,
        rents: 0,
        value: null,
        price: null,
        rate: null,
        change: null,
        rent: null,
        yield: null,
      };
      rows.set(id, row);
    }
    return row;
  };
  for (const a of sale.areas)
    Object.assign(at(a), { sales: a.homes, price: a.median, rate: a.rate, change: a.change });
  for (const a of rent?.areas ?? []) {
    const row = at(a);
    Object.assign(row, { rents: a.homes, rent: a.median });
    // Both sides need enough homes, or one odd sale makes a yield.
    if (row.rate && a.rate && row.sales >= FEWEST && a.homes >= FEWEST)
      row.yield = a.rate / row.rate;
  }
  for (const r of rows.values()) {
    r.value = { price: r.rate, change: r.change, rent: r.rent, yield: r.yield }[show];
    r.homes = show === 'rent' ? r.rents : show === 'yield' ? Math.min(r.sales, r.rents) : r.sales;
  }
  return [...rows.values()]
    .filter((r) => r.homes > 0)
    .sort(
      (a, b) =>
        Number(a.value === null) - Number(b.value === null) ||
        (b.value ?? 0) - (a.value ?? 0) ||
        b.homes - a.homes,
    );
}

/** The homes a side needs for a yield. */
const FEWEST = 10;
/**
 * The homes an area needs to be named in the sentence, as a share of all: in a small area one new luxury tower makes a
 * record that says nothing about prices.
 */
const MANY = 0.005;

export function valueText(show: MapShow, v: number | null, currency: string): string {
  if (v === null) return '–';
  if (show === 'change') return moveText(v);
  if (show === 'yield') return `${(v * 100).toFixed(1)}%`;
  return shortMoney(v, currency);
}

export function mapVerdict(show: MapShow, rows: readonly MapRow[], asking = false): string {
  // An asking price has enough homes behind it whenever it has a figure.
  const enough = asking ? 0 : Math.max(20, MANY * rows.reduce((n, r) => n + r.homes, 0));
  const known = rows.filter((r) => r.value !== null && r.homes >= enough);
  const top = known[0];
  const last = known[known.length - 1];
  if (!top || !last || top === last) return 'Too few homes to compare the areas.';
  switch (show) {
    case 'price':
      if (asking) return `Asking prices per m² are highest in ${top.name}, lowest in ${last.name}.`;
      return `Homes cost the most per m² in ${top.name}, the least in ${last.name}.`;
    case 'rent':
      return `Rents are highest in ${top.name}, lowest in ${last.name}.`;
    case 'yield':
      return `Rent pays back the most in ${top.name}: ${valueText('yield', top.value, '')} of the price a year.`;
    case 'change':
      if (last.value! >= STEADY)
        return `Prices rose everywhere, the most in ${top.name} (${signedPercent(top.value!)}).`;
      if (top.value! <= -STEADY)
        return `Prices fell everywhere, the most in ${last.name} (${signedPercent(last.value!)}).`;
      if (top.value! < STEADY && last.value! > -STEADY) return 'Prices are steady everywhere.';
      if (top.value! < STEADY)
        return `Prices fell the most in ${last.name} (${signedPercent(last.value!)}) and rose nowhere.`;
      if (last.value! > -STEADY)
        return `Prices rose the most in ${top.name} (${signedPercent(top.value!)}) and fell nowhere.`;
      return `Prices rose the most in ${top.name} (${signedPercent(top.value!)}) and fell the most in ${last.name} (${signedPercent(last.value!)}).`;
  }
}

// Lightness steps of one hue for "how much"; two hues around grey for "down or up". Each mode has its own steps.
const HOW_MUCH = [
  'light-dark(#84b9f3, #1757ac)',
  'light-dark(#519ced, #2370cd)',
  'light-dark(#257de0, #338ced)',
  'light-dark(#1b64be, #6aabf1)',
  'light-dark(#0e3d7e, #b6d5f8)',
];
const DOWN_UP = [
  'light-dark(#c23233, #eb6263)',
  'light-dark(#eda3a3, #8f3f40)',
  'light-dark(#c9c9c6, #555555)',
  'light-dark(#84b9f3, #1f62b3)',
  'light-dark(#1b64be, #6aabf1)',
];
const CHANGE_EDGES = [-0.1, -STEADY, STEADY, 0.1];

export interface MapScale {
  at: number[];
  colors: string[];
  /** What each colour stands for. */
  legend: { color: string; label: string }[];
}

export function mapScale(show: MapShow, rows: readonly MapRow[], currency: string): MapScale {
  const values = rows.flatMap((r) => (r.value === null ? [] : [r.value]));
  const at = show === 'change' ? CHANGE_EDGES : edges(values, HOW_MUCH.length);
  const colors = show === 'change' ? DOWN_UP : HOW_MUCH;
  const t = (v: number) => (show === 'change' ? signedPercent(v) : valueText(show, v, currency));
  const steps = values.length ? at.length + 1 : 0;
  return {
    at,
    colors,
    legend: Array.from({ length: steps }, (_, i) => ({
      color: colors[i]!,
      label:
        steps === 1
          ? t(values[0]!)
          : i === 0
            ? `under ${t(at[0]!)}`
            : i === at.length
              ? `${t(at[i - 1]!)} and over`
              : `${t(at[i - 1]!)} to ${t(at[i]!)}`,
    })),
  };
}

const unitOf = (show: MapShow): string =>
  show === 'price' ? ' per m²' : show === 'rent' ? ' a year' : '';
const homesText = (r: MapRow, show: MapShow, asking: boolean): string =>
  asking
    ? `${whole(r.sales)} homes for sale`
    : show === 'rent'
      ? `${whole(r.rents)} rents`
      : show === 'yield'
        ? `${whole(r.sales)} sales, ${whole(r.rents)} rents`
        : `${whole(r.sales)} sales`;

export function mapPoints(
  show: MapShow,
  rows: readonly MapRow[],
  city: HomeCity,
  scale: MapScale,
): GeoPoint[] {
  const places = new Map(city.places.map((p) => [p.id, p]));
  return rows.flatMap((r) => {
    const p = places.get(r.id);
    if (!p || p.lat === null || p.lon === null) return [];
    const says =
      r.value === null
        ? 'Too few homes for a figure'
        : valueText(show, r.value, city.currency) + unitOf(show);
    return [
      {
        id: r.id,
        label: r.name,
        lon: p.lon,
        lat: p.lat,
        size: r.homes,
        step: r.value === null ? null : stepOf(r.value, scale.at),
        tip: `${r.name}\n${says}\n${homesText(r, show, city.asking)}`,
      },
    ];
  });
}

/** One pin per area that holds houses of the user's. */
export function mapPins(houses: readonly House[], city: HomeCity): GeoPin[] {
  return city.places.flatMap((p) => {
    const mine = houses.filter((h) => h.placeId === p.id);
    return mine.length && p.lat !== null && p.lon !== null
      ? [{ id: p.id, lon: p.lon, lat: p.lat, label: mine.map((h) => h.name).join('\n') }]
      : [];
  });
}
