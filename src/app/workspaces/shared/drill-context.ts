// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, signal } from '@angular/core';
import { NavigationEnd, Params, Router } from '@angular/router';
import { filter } from 'rxjs';
import type { QueryFilterDto } from '../../api/generated/models';
import { DataClock } from '../../core/data-clock';
import { DAY } from '../../graphs/view';

export type DrillRange = '24h' | '7d' | '30d' | '90d' | '12m' | 'all';

export interface DrillDimFilter {
  field: string;
  op: 'eq' | 'in' | 'range';
  value?: string;
  values?: string[];
  min?: number;
  max?: number;
  workflow?: string;
}

export interface DrillState {
  range?: DrillRange;
  from?: string;
  to?: string;
  workflows: string[];
  entity?: string;
  filters: DrillDimFilter[];
  focus?: string;
  compare: boolean;
  row?: string;
  q?: string;
}

export const INITIAL_DRILL_STATE: DrillState = {
  range: undefined,
  from: undefined,
  to: undefined,
  workflows: [],
  entity: undefined,
  filters: [],
  focus: undefined,
  compare: false,
  row: undefined,
  q: undefined,
};

/** Returns a deep-cloned copy of a `DrillState`. */
export function cloneDrillState(s: DrillState): DrillState {
  return {
    range: s.range,
    from: s.from,
    to: s.to,
    workflows: [...s.workflows],
    entity: s.entity,
    filters: s.filters.map((f) => ({
      ...f,
      ...(f.values ? { values: [...f.values] } : {}),
    })),
    focus: s.focus,
    compare: s.compare,
    row: s.row,
    q: s.q,
  };
}

/** Structural equality check between two `DrillState` values. */
export function drillStateEquals(a: DrillState, b: DrillState): boolean {
  if (
    a.range !== b.range ||
    a.from !== b.from ||
    a.to !== b.to ||
    a.entity !== b.entity ||
    a.focus !== b.focus ||
    a.compare !== b.compare ||
    a.row !== b.row ||
    a.q !== b.q
  ) {
    return false;
  }
  if (a.workflows.length !== b.workflows.length) return false;
  for (let i = 0; i < a.workflows.length; i++) {
    if (a.workflows[i] !== b.workflows[i]) return false;
  }
  if (a.filters.length !== b.filters.length) return false;
  for (let i = 0; i < a.filters.length; i++) {
    const fa = a.filters[i]!;
    const fb = b.filters[i]!;
    if (
      fa.field !== fb.field ||
      fa.op !== fb.op ||
      fa.value !== fb.value ||
      fa.min !== fb.min ||
      fa.max !== fb.max ||
      fa.workflow !== fb.workflow
    ) {
      return false;
    }
    const va = fa.values ?? [];
    const vb = fb.values ?? [];
    if (va.length !== vb.length) return false;
    for (let j = 0; j < va.length; j++) {
      if (va[j] !== vb[j]) return false;
    }
  }
  return true;
}

const VALID_RANGES = new Set<DrillRange>(['24h', '7d', '30d', '90d', '12m', 'all']);

export const RANGE_SECONDS: Record<Exclude<DrillRange, 'all'>, number> = {
  '24h': DAY,
  '7d': 7 * DAY,
  '30d': 30 * DAY,
  '90d': 90 * DAY,
  '12m': 365 * DAY,
};

/** Encodes dimension filters compactly into the `f` URL param. */
export function encodeDrillFilters(filters: readonly DrillDimFilter[]): string | undefined {
  if (!filters.length) return undefined;
  return filters
    .map((f) => {
      const prefix = f.workflow ? `${encodeURIComponent(f.workflow)}:` : '';
      const key = `${prefix}${encodeURIComponent(f.field)}`;
      if (f.op === 'range') {
        const lo = f.min !== undefined && Number.isFinite(f.min) ? String(f.min) : '';
        const hi = f.max !== undefined && Number.isFinite(f.max) ? String(f.max) : '';
        return `${key}=r:${lo}..${hi}`;
      }
      if (f.op === 'in' && f.values?.length) {
        return `${key}=${f.values.map((v) => encodeURIComponent(v)).join('|')}`;
      }
      return `${key}=${encodeURIComponent(f.value ?? '')}`;
    })
    .join(';');
}

/** Decodes the `f` URL param back into typed dimension filters. */
export function decodeDrillFilters(raw: string | undefined): DrillDimFilter[] {
  if (!raw?.trim()) return [];
  const out: DrillDimFilter[] = [];
  for (const part of raw.split(';')) {
    const eq = part.indexOf('=');
    if (eq <= 0) continue;
    const rawKey = part.slice(0, eq);
    const rawVal = part.slice(eq + 1);
    const colon = rawKey.indexOf(':');
    let workflow: string | undefined;
    let field: string;
    try {
      if (colon > 0) {
        workflow = decodeURIComponent(rawKey.slice(0, colon));
        field = decodeURIComponent(rawKey.slice(colon + 1));
      } else {
        field = decodeURIComponent(rawKey);
      }
      if (!field) continue;
      if (rawVal.startsWith('r:')) {
        const [loStr, hiStr] = rawVal.slice(2).split('..');
        const min = loStr ? Number(loStr) : undefined;
        const max = hiStr ? Number(hiStr) : undefined;
        if (
          (min !== undefined && Number.isFinite(min)) ||
          (max !== undefined && Number.isFinite(max))
        ) {
          out.push({ field, op: 'range', min, max, workflow });
        }
      } else if (rawVal.includes('|')) {
        const values = rawVal
          .split('|')
          .map((v) => decodeURIComponent(v))
          .filter(Boolean);
        if (values.length) out.push({ field, op: 'in', values, workflow });
      } else {
        const value = decodeURIComponent(rawVal);
        if (value) out.push({ field, op: 'eq', value, workflow });
      }
    } catch {
      // Ignore malformed percent-encoding.
    }
  }
  return out;
}

/** Parses URL query params into a clean `DrillState`. */
export function decodeDrillState(params: Params): DrillState {
  const rawRange = typeof params['range'] === 'string' ? params['range'] : undefined;
  const range =
    rawRange && VALID_RANGES.has(rawRange as DrillRange) ? (rawRange as DrillRange) : undefined;
  const from = typeof params['from'] === 'string' && params['from'] ? params['from'] : undefined;
  const to = typeof params['to'] === 'string' && params['to'] ? params['to'] : undefined;
  const wfRaw = typeof params['wf'] === 'string' ? params['wf'] : '';
  const workflows = wfRaw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const entity =
    typeof params['entity'] === 'string' && params['entity'].trim()
      ? params['entity'].trim()
      : typeof params['t'] === 'string' && params['t'].trim()
        ? params['t'].trim()
        : undefined;
  const filters = decodeDrillFilters(typeof params['f'] === 'string' ? params['f'] : undefined);
  const focus =
    typeof params['focus'] === 'string' && params['focus'].trim()
      ? params['focus'].trim()
      : undefined;
  const compare = params['cmp'] === '1';
  const row =
    typeof params['row'] === 'string' && params['row'].trim() ? params['row'].trim() : undefined;
  const q = typeof params['q'] === 'string' && params['q'].trim() ? params['q'].trim() : undefined;

  return { range, from, to, workflows, entity, filters, focus, compare, row, q };
}

/** Encodes a `DrillState` back to URL query params (nulls remove params). */
export function encodeDrillState(state: DrillState): Params {
  return {
    range: state.from && state.to ? null : (state.range ?? null),
    from: state.from ?? null,
    to: state.to ?? null,
    wf: state.workflows.length ? state.workflows.join(',') : null,
    entity: state.entity ?? null,
    t: null,
    f: encodeDrillFilters(state.filters) ?? null,
    focus: state.focus ?? null,
    cmp: state.compare ? '1' : null,
    row: state.row ?? null,
    q: state.q ?? null,
  };
}

/** Converts active `DrillDimFilter` items into `POST /api/v1/query` `QueryFilterDto[]`. */
export function toQueryFilters(
  filters: readonly DrillDimFilter[],
  entity?: string,
  entityField = '@source',
): QueryFilterDto[] {
  const out: QueryFilterDto[] = [];
  if (entity) {
    out.push({ field: entityField, op: 'eq', value: entity });
  }
  for (const f of filters) {
    if (f.op === 'range') {
      out.push({
        field: f.field,
        op: 'range',
        min: f.min ?? null,
        max: f.max ?? null,
        ...(f.workflow ? { workflow: f.workflow } : {}),
      });
    } else if (f.op === 'in' && f.values?.length) {
      out.push({
        field: f.field,
        op: 'in',
        values: [...f.values],
        ...(f.workflow ? { workflow: f.workflow } : {}),
      });
    } else if (f.value !== undefined) {
      out.push({
        field: f.field,
        op: 'eq',
        value: f.value,
        ...(f.workflow ? { workflow: f.workflow } : {}),
      });
    }
  }
  return out;
}

/** Converts exact-equality `DrillDimFilter` items to a `GET /api/v1/rows` `Attrs` JSON string. */
export function toRowAttrsJson(
  filters: readonly DrillDimFilter[],
  extra?: Record<string, string>,
): string | undefined {
  const map: Record<string, string> = { ...(extra ?? {}) };
  for (const f of filters) {
    if (f.op === 'eq' && f.value !== undefined && !f.field.startsWith('@')) {
      map[f.field] = f.value;
    } else if (f.op === 'in' && f.values?.length === 1 && !f.field.startsWith('@')) {
      map[f.field] = f.values[0]!;
    }
  }
  return Object.keys(map).length ? JSON.stringify(map) : undefined;
}

/** Resolves effective UTC `[fromIso, toIso]` for a drill state anchored to `nowMs`. */
export function resolveTimeBounds(
  state: DrillState,
  defaultRange: DrillRange,
  nowMs: number,
): { fromIso?: string; toIso?: string; range: DrillRange; seconds: number; custom: boolean } {
  if (state.from && state.to) {
    const a = Date.parse(state.from);
    const b = Date.parse(state.to);
    if (Number.isFinite(a) && Number.isFinite(b) && b > a) {
      return {
        fromIso: new Date(a).toISOString(),
        toIso: new Date(b).toISOString(),
        range: state.range ?? defaultRange,
        seconds: Math.round((b - a) / 1000),
        custom: true,
      };
    }
  }
  const range = state.range ?? defaultRange;
  if (range === 'all') {
    return { range: 'all', seconds: 365 * DAY, custom: false };
  }
  const secs = RANGE_SECONDS[range];
  const to = new Date(nowMs);
  const from = new Date(nowMs - secs * 1000);
  return {
    fromIso: from.toISOString(),
    toIso: to.toISOString(),
    range,
    seconds: secs,
    custom: false,
  };
}

/**
 * Shared URL-driven cross-filtering and 4-tier drill-down service for all dedicated dashboards.
 * Every click updates query parameters so Back steps up one level and links are shareable.
 */
@Injectable({ providedIn: 'root' })
export class DrillContext {
  private readonly router = inject(Router);
  private readonly clock = inject(DataClock);
  private readonly params = signal<Params>({});

  readonly state = computed(() => decodeDrillState(this.params()));

  readonly hasActiveDrill = computed(() => !drillStateEquals(this.state(), INITIAL_DRILL_STATE));

  constructor() {
    this.syncFromRouter();
    this.router.events
      .pipe(filter((e): e is NavigationEnd => e instanceof NavigationEnd))
      .subscribe(() => this.syncFromRouter());
  }

  private syncFromRouter(): void {
    const qp = this.router.routerState.snapshot.root.queryParams;
    this.params.set({ ...qp });
  }

  /** Resolves time bounds anchored to `DataClock`. */
  bounds(defaultRange: DrillRange) {
    return resolveTimeBounds(this.state(), defaultRange, this.clock.at() * 1000);
  }

  /** Replaces the full URL drill state in one navigation. */
  setState(state: DrillState, options?: { replaceUrl?: boolean }): void {
    void this.router.navigate([], {
      queryParams: encodeDrillState(state),
      queryParamsHandling: 'merge',
      replaceUrl: options?.replaceUrl ?? false,
    });
  }

  /** Updates one or more fields of the URL drill state. */
  patch(partial: Partial<DrillState>): void {
    const next: DrillState = { ...this.state(), ...partial };
    this.setState(next);
  }

  setRange(range: DrillRange): void {
    this.patch({ range, from: undefined, to: undefined });
  }

  zoom(fromIso: string, toIso: string): void {
    this.patch({ from: fromIso, to: toIso });
  }

  clearZoom(): void {
    this.patch({ from: undefined, to: undefined });
  }

  setEntity(entity: string | undefined): void {
    this.patch({ entity: entity || undefined, row: undefined });
  }

  setWorkflows(workflows: string[]): void {
    this.patch({ workflows, row: undefined });
  }

  toggleWorkflow(workflowId: string): void {
    const cur = this.state().workflows;
    const next = cur.includes(workflowId)
      ? cur.filter((id) => id !== workflowId)
      : [...cur, workflowId];
    this.patch({ workflows: next, row: undefined });
  }

  /** Toggles an exact-match dimension cross-filter (clicking an active bar clears it). */
  toggleDim(field: string, value: string, workflow?: string): void {
    const cur = this.state().filters;
    const exists = cur.findIndex(
      (f) => f.field === field && f.op === 'eq' && f.value === value && f.workflow === workflow,
    );
    const next =
      exists >= 0
        ? cur.filter((_, i) => i !== exists)
        : [
            ...cur.filter((f) => !(f.field === field && f.workflow === workflow)),
            { field, op: 'eq' as const, value, workflow },
          ];
    this.patch({ filters: next, row: undefined });
  }

  setRangeFilter(field: string, min?: number, max?: number, workflow?: string): void {
    const cur = this.state().filters.filter(
      (f) => !(f.field === field && f.workflow === workflow),
    );
    const next: DrillDimFilter[] =
      min !== undefined || max !== undefined
        ? [...cur, { field, op: 'range', min, max, workflow }]
        : cur;
    this.patch({ filters: next, row: undefined });
  }

  removeFilter(index: number): void {
    const next = this.state().filters.filter((_, i) => i !== index);
    this.patch({ filters: next, row: undefined });
  }

  setFocus(focus: string | undefined): void {
    this.patch({ focus: focus || undefined });
  }

  toggleCompare(): void {
    this.patch({ compare: !this.state().compare });
  }

  openRow(rowId: string): void {
    this.patch({ row: rowId });
  }

  closeRow(): void {
    this.patch({ row: undefined });
  }

  setSearch(q: string): void {
    this.patch({ q: q.trim() || undefined });
  }

  reset(): void {
    this.setState(INITIAL_DRILL_STATE);
  }
}
