// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { DashboardFilters } from '../dashboards/spec';
import { iso, resolveRange } from '../dashboards/tile-data';
import type { ScopeContext } from './assist';

/**
 * The custom dashboard filter bar as a chat scope, with relative ranges resolved against `at` (epoch seconds,
 * DataClock). `preset` is the vertical, when all the user's data is of one: it picks the assistant's rules and starter
 * questions. Returns null when there is nothing to say.
 */
export function dashboardScope(
  filters: DashboardFilters,
  at: number,
  preset: string | null = null,
): ScopeContext | null {
  const scope: ScopeContext = {
    ...(preset ? { preset } : {}),
    ...(preset === 'real-estate' ? { domain: 'market' as const } : {}),
  };
  if (filters.from && filters.to) {
    scope.from = filters.from;
    scope.to = filters.to;
  } else if (filters.range && filters.range !== 'every') {
    const days = resolveRange({ range: filters.range, from: null, to: null }, at);
    scope.from = iso(days.from);
    scope.to = iso(days.to);
  }
  if (filters.workflows?.length) scope.workflows = filters.workflows.slice(0, 20);
  if (filters.terminal) scope.entity = filters.terminal;
  return Object.keys(scope).length ? scope : null;
}
