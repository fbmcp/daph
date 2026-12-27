// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { QueryFilter } from '../data/query';
import type { DashboardFilters } from '../dashboards/spec';
import { iso, resolveRange } from '../dashboards/tile-data';
import type { ScopeContext } from './assist';

/** What the chat needs to know of a workspace. */
export interface ScopeWorkspace {
  title: string;
  preset: string;
  workflowIds: string[];
}

/** What the chat needs to know of a page's URL scope. */
export interface ScopePage {
  range?: string;
  from?: string;
  to?: string;
  workflows: string[];
  entity?: string;
  incidentId?: string;
  filters: QueryFilter[];
}

/** The page ranges as the assistant's range words. "all" has none: every row. */
const RANGES: Record<string, string | undefined> = {
  '24h': 'last_24h',
  '7d': 'last_7d',
  '30d': 'last_30d',
  '90d': 'last_90d',
  '12m': 'last_365d',
  all: undefined,
};

/** The page's filters in words, for example "school = A; price 100–200". */
export function filtersInWords(filters: readonly QueryFilter[]): string {
  return filters
    .map((f) => {
      if (f.op === 'range') {
        const lo = f.min ?? '…';
        const hi = f.max ?? '…';
        return `${f.field} ${lo}–${hi}`;
      }
      const values = f.values?.length ? f.values : f.value !== undefined ? [f.value] : [];
      return `${f.field} = ${values.join(' or ')}`;
    })
    .join('; ')
    .slice(0, 400);
}

/**
 * Where the user is, for the assistant: the workspace's vertical, its workflows and what the page shows.
 * When `at` (epoch seconds, DataClock) is given, a relative page range is resolved into exact `from`/`to` timestamps
 * anchored to the data clock so the assistant does not count back from the wall clock.
 */
export function scopeOf(ws: ScopeWorkspace, page: ScopePage, at?: number): ScopeContext {
  const workflows = page.workflows.length ? page.workflows : ws.workflowIds;
  const scope: ScopeContext = {
    preset: ws.preset,
    ...(ws.preset === 'real-estate' ? { domain: 'market' as const } : {}),
    workspace: ws.title,
    workflows: workflows.slice(0, 20),
  };
  if (page.from && page.to) {
    scope.from = page.from;
    scope.to = page.to;
  } else if (page.range && RANGES[page.range]) {
    if (at !== undefined) {
      const days = resolveRange({ range: RANGES[page.range], from: null, to: null }, at);
      scope.from = iso(days.from);
      scope.to = iso(days.to);
    } else {
      scope.range = RANGES[page.range];
    }
  }
  if (page.entity) scope.entity = page.entity;
  if (page.incidentId) scope.incidentId = page.incidentId;
  const filters = filtersInWords(page.filters);
  if (filters) scope.filters = filters;
  return scope;
}

/**
 * The custom dashboard filter bar as a chat scope, with relative ranges resolved against `at` (epoch seconds,
 * DataClock). Returns null when no filters are active.
 */
export function dashboardScope(filters: DashboardFilters, at: number): ScopeContext | null {
  const scope: ScopeContext = {};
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
