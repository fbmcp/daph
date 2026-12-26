// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// What a real-estate workspace can show of its city: what homes are offered for, what they sold for, and a map.

import type { WorkspaceDef } from './workspace-resolver';

export type MarketTab = 'homes' | 'dashboard' | 'map';

const MARKET_KEY = 'daph.market';

const slot = (ws: WorkspaceDef, name: string): string | null => {
  for (const w of ws.workflows) {
    const v = w.dataset.dashboard?.slots?.[name];
    if (typeof v === 'string' && v.trim()) return v.trim();
  }
  return null;
};

const hasListings = (ws: WorkspaceDef): boolean => ws.workflows.some((w) => w.role === 'listings');

/** The region of the asking prices this city is in (`dashboard.slots.region`); null: all of them. */
export const homesRegion = (ws: WorkspaceDef): string | null => slot(ws, 'region');

/** The city the map opens on (`dashboard.slots.city`, or the one its sales are of); null: the map lets one pick. */
export function mapCity(ws: WorkspaceDef): string | null {
  const named = slot(ws, 'city');
  if (named) return named;
  for (const w of ws.workflows) {
    const homes = w.dataset.dashboard?.slots?.['homes'] as { city?: unknown } | undefined;
    if (typeof homes?.city === 'string') return homes.city;
  }
  return null;
}

/** Its tabs, in order. Adverts are never shown as sales, so a city with adverts alone has no page of sold homes. */
export function marketTabs(ws: WorkspaceDef): MarketTab[] {
  if (ws.preset !== 'real-estate') return ['dashboard'];
  const listings = hasListings(ws);
  const tabs: MarketTab[] = [];
  if (listings) tabs.push('homes');
  if (ws.workflows.some((w) => w.role !== 'listings')) tabs.push('dashboard');
  // A city that says its region but no city of the map has no map.
  if (mapCity(ws) || (listings && !homesRegion(ws))) tabs.push('map');
  return tabs;
}

/** Where a city opens: on the given tab when it has it, else on its first. */
export function marketLink(ws: WorkspaceDef, tab: MarketTab = 'homes'): string[] {
  const tabs = marketTabs(ws);
  const t = tabs.includes(tab) ? tab : tabs[0]!;
  return t === 'dashboard' ? ['/w', ws.slug] : ['/w', ws.slug, t];
}

/** The city looked at last, kept in the browser. */
export function lastMarket(): string | null {
  try {
    return localStorage.getItem(MARKET_KEY);
  } catch {
    return null;
  }
}

export function keepMarket(slug: string): void {
  try {
    localStorage.setItem(MARKET_KEY, slug);
  } catch {
    // Not remembered: fine.
  }
}

/** Where Market opens: the last city, else the first one with a map. */
export function firstMarket(
  all: readonly WorkspaceDef[],
  last: string | null,
): WorkspaceDef | null {
  return (
    all.find((w) => w.slug === last) ??
    all.find((w) => marketTabs(w).includes('map')) ??
    all[0] ??
    null
  );
}
