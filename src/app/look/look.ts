// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { Params } from '@angular/router';
import type { Dataset } from '../core/dataset';
import { datasetOf, isDated, personalFields } from '../core/dataset';
import type { QueryFilter } from '../data/models/analytics';
import type { Workflow } from '../data/models/workflows';
import type { AnalyticsQuery } from '../data/query';
import { decodeQueryFilters, dimKeyOf, encodeQueryFilters } from '../graphs/query-model';
import { fieldPhrase, NONE, words } from './words';

/*
 * "Look closer": one question on the data, opened over the dashboard from the chart that raised it. It is kept in the
 * URL, so Back closes it and a link opens it. The period is the dashboard's own.
 */

export interface Look {
  /** The workflows asked, the first one names the fields. */
  workflows: string[];
  /** The number shown; '' counts the records. Absent: the first sensible one. */
  metric?: string;
  agg?: string;
  /** What it is grouped by; '' for one figure over everything. */
  dim?: string;
  dim2?: string;
  filters: QueryFilter[];
}

const PARAMS = ['look', 'm', 'agg', 'dim', 'dim2', 'flt', 'lrow', 'lq'] as const;

export function lookParams(look: Look): Params {
  return {
    look: look.workflows.join(','),
    m: look.metric === undefined ? null : look.metric || NONE,
    agg: look.agg ?? null,
    dim: look.dim === undefined ? null : look.dim || NONE,
    dim2: look.dim2 || null,
    flt: encodeQueryFilters(look.filters) ?? null,
    lrow: null,
    lq: null,
  };
}

/** What closes the panel: every parameter of it goes. */
export function noLook(): Params {
  return Object.fromEntries(PARAMS.map((p) => [p, null]));
}

const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const choice = (v: unknown) => {
  const t = text(v);
  return t === NONE ? '' : t;
};

/** The look a URL holds; null when none is open. */
export function readLook(params: Params): Look | null {
  const workflows = (text(params['look']) ?? '')
    .split(',')
    .map((w) => w.trim())
    .filter(Boolean);
  if (!workflows.length) return null;
  return {
    workflows,
    metric: choice(params['m']),
    agg: text(params['agg']),
    dim: choice(params['dim']),
    dim2: choice(params['dim2']),
    filters: decodeQueryFilters(text(params['flt'])),
  };
}

/** The look behind a chart, from the query it was drawn with. `alias` picks one of the query's numbers. */
export function lookOf(q: AnalyticsQuery | null | undefined, alias?: string): Look | null {
  if (!q) return null;
  const m =
    q.metrics.find((x) => x.alias === (alias ?? q.sortBy)) ?? (alias ? undefined : q.metrics[0]);
  if (!m) return null;
  const by = (q.groupBy ?? []).map((g) =>
    dimKeyOf(g.field, g.workflow && g.workflow !== q.workflow ? g.workflow : undefined),
  );
  return {
    workflows: q.workflows?.length ? [...q.workflows] : [q.workflow],
    metric: m.field ?? '',
    ...(m.field ? { agg: m.agg } : {}),
    dim: by[0] ?? '',
    dim2: by[1] ?? '',
    filters: (q.filters ?? []).map((f) => ({ ...f })),
  };
}

/** The look behind one figure: the same number, split by the first sensible thing (time, when the data has one). */
export function figureLook(q: AnalyticsQuery | null | undefined, alias?: string): Look | null {
  const look = lookOf(q, alias);
  return look && { ...look, dim: undefined, dim2: undefined };
}

/** What a workflow's data is called: its rows' name when no other one shares it, else its id in words. */
export function dataName(w: Workflow, all: readonly Workflow[]): string {
  const many = datasetOf(w).labels?.many?.trim();
  if (many && all.filter((x) => datasetOf(x).labels?.many?.trim() === many).length === 1) {
    return words(many);
  }
  return words(w.id);
}

export interface Starter {
  text: string;
  look: Look;
}

/** Questions to begin with, made from what the workspace's data has. */
export function starters(all: readonly Workflow[], max = 6): Starter[] {
  // Two exports often share a figure: each asks about one the others have not asked about.
  const asked = new Set<string>();
  const per = all.map((w) => questionsOf(w, all, asked));
  const out: Starter[] = [];
  // One of each kind of data in turn, so none is left out.
  for (let i = 0; out.length < max && per.some((q) => q.length > i); i++) {
    for (const q of per) if (q[i] && out.length < max) out.push(q[i]!);
  }
  return out;
}

function questionsOf(w: Workflow, all: readonly Workflow[], asked: Set<string>): Starter[] {
  const ds: Dataset = datasetOf(w);
  const personal = personalFields([ds]);
  const of = (role: string) =>
    Object.keys(ds.fields).filter((f) => ds.fields[f] === role && !personal.has(f));
  const name = dataName(w, all).toLowerCase();
  const measures = of('measure');
  const measure = measures.find((m) => !asked.has(m)) ?? measures[0];
  if (measure) asked.add(measure);
  const [first, second] = of('dimension');
  const label = (f: string) => fieldPhrase(f, ds.fieldMeta);
  const base = { workflows: [w.id], filters: [] };
  const agg = measure ? (ds.fieldMeta[measure]?.defaultAgg ?? 'avg') : 'avg';
  const out: Starter[] = [];
  if (measure && isDated(ds)) {
    out.push({
      text: `How does ${label(measure)} change over time?`,
      look: { ...base, metric: measure, agg, dim: '@time' },
    });
  } else if (isDated(ds)) {
    out.push({
      text: `How many ${name} are there over time?`,
      look: { ...base, metric: '', dim: '@time' },
    });
  }
  if (first) {
    out.push(
      measure
        ? {
            text: `Which ${label(first)} has the highest ${label(measure)}?`,
            look: { ...base, metric: measure, agg, dim: first },
          }
        : {
            text: `Which ${label(first)} has the most ${name}?`,
            look: { ...base, metric: '', dim: first },
          },
    );
  }
  if (first && second) {
    out.push({
      text: `How do ${label(first)} and ${label(second)} combine?`,
      look: {
        ...base,
        metric: measure ?? '',
        ...(measure ? { agg } : {}),
        dim: first,
        dim2: second,
      },
    });
  }
  return out;
}
