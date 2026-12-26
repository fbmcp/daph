// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The pure side of the Market homes page: figures and labels.

import type { HomeGrouping, HomePurpose } from '../data/models/homes';
import { formatPropertyMoney } from '../workspaces/real-estate/real-estate-model';

export const PURPOSES: { id: HomePurpose; label: string }[] = [
  { id: 'sale', label: 'For sale' },
  { id: 'rent', label: 'For rent' },
];

export const GROUPINGS: { id: HomeGrouping; label: string }[] = [
  { id: 'region', label: 'Region' },
  { id: 'area', label: 'Area' },
  { id: 'property_type', label: 'Type' },
  { id: 'bedrooms', label: 'Bedrooms' },
];

const count = new Intl.NumberFormat('en-GB');
export const whole = (n: number): string => count.format(Math.round(n));

export const price = (v: number | null, currency: string): string =>
  v === null ? '–' : formatPropertyMoney(v, currency);

/** Prices per m² in euro; the Emirates agencies measure in square feet. */
export const areaUnit = (market: string): string => (market === 'AED' ? 'sq ft' : 'm²');

export const rate = (v: number | null, market: string): string =>
  v === null ? '–' : `${market === 'EUR' ? '€' : `${market} `}${v < 100 ? v.toFixed(1) : whole(v)}`;

export function groupLabel(value: string, groupBy: HomeGrouping): string {
  if (!value) return 'Not stated';
  if (groupBy === 'bedrooms') return value === '0' ? 'Studio' : value;
  return value.charAt(0).toUpperCase() + value.slice(1);
}
