// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { JoinColumnRequest, JoinWhereRequest, WorkflowDto } from '../api/generated/models';
import { datasetOf } from '../core/dataset';

// The filters of the top bar (docs/features/filters.md): one time, workflows, source and conditions for Overview,
// Explore, the fleet and subjects. They live in the URL, with the keys Explore already reads, so a link keeps them.

/** One condition on a field of the datasets that have it: one of `values`, and/or a number from `min` to `max`. */
export interface Condition {
  field: string;
  values?: string[];
  min?: number;
  max?: number;
}

export interface GlobalFilter {
  /** A preset id (`7d`), or empty with `from` and `to` (UTC days or ISO times). */
  range?: string;
  from?: string;
  to?: string;
  workflows: string[];
  terminal?: string;
  where: Condition[];
}

/** The query parameters the bar owns. `range`, `from`, `to`, `wf` and `t` are Explore's own. */
export const FILTER_KEYS = ['range', 'from', 'to', 'wf', 't', 'where'] as const;

const FIELD = /^[A-Za-z0-9_.-]{1,128}$/;
const RANGE = 'r:';

/** `site=A|B;age=r:10..12`: conditions split by `;`, a condition by its first `=`, values by `|`, each percent-encoded. */
export function encodeWhere(where: readonly Condition[]): string | null {
  const parts = where
    .filter((c) => FIELD.test(c.field))
    .map((c) => {
      const tokens = (c.values ?? []).map((v) => encodeURIComponent(v));
      if (c.min !== undefined || c.max !== undefined) {
        tokens.push(`${RANGE}${c.min ?? ''}..${c.max ?? ''}`);
      }
      return tokens.length ? `${c.field}=${tokens.join('|')}` : '';
    })
    .filter(Boolean);
  return parts.length ? parts.join(';') : null;
}

export function decodeWhere(raw: string | undefined | null): Condition[] {
  const out: Condition[] = [];
  for (const part of (raw ?? '').split(';')) {
    const i = part.indexOf('=');
    if (i < 1) continue;
    const field = part.slice(0, i);
    if (!FIELD.test(field) || out.some((c) => c.field === field)) continue;
    const c: Condition = { field };
    const values: string[] = [];
    for (const token of part.slice(i + 1).split('|')) {
      if (token.startsWith(RANGE)) {
        const [lo, hi] = token.slice(RANGE.length).split('..');
        const min = lo === '' || lo === undefined ? NaN : Number(lo);
        const max = hi === '' || hi === undefined ? NaN : Number(hi);
        if (Number.isFinite(min)) c.min = min;
        if (Number.isFinite(max)) c.max = max;
      } else if (token) {
        try {
          values.push(decodeURIComponent(token));
        } catch {
          // A broken escape is left out.
        }
      }
    }
    if (values.length) c.values = values;
    if (c.values || c.min !== undefined || c.max !== undefined) out.push(c);
  }
  return out;
}

type Params = Record<string, string | string[] | null | undefined>;

function one(v: string | string[] | null | undefined): string | undefined {
  const s = Array.isArray(v) ? v[0] : v;
  return s ? s : undefined;
}

export function filterFromParams(p: Params): GlobalFilter {
  const wf = one(p['wf']);
  return {
    range: one(p['range']),
    from: one(p['from']),
    to: one(p['to']),
    workflows: wf
      ? [
          ...new Set(
            wf
              .split(',')
              .map((x) => x.trim())
              .filter(Boolean),
          ),
        ]
      : [],
    terminal: one(p['t']),
    where: decodeWhere(one(p['where'])),
  };
}

/** Every key the bar owns, null where the filter has none: for a `merge` navigation that sets or clears them all. */
export function filterToParams(
  f: GlobalFilter,
): Record<(typeof FILTER_KEYS)[number], string | null> {
  const custom = !!f.from && !!f.to;
  return {
    range: custom ? null : (f.range ?? null),
    from: custom ? f.from! : null,
    to: custom ? f.to! : null,
    wf: f.workflows.length ? f.workflows.join(',') : null,
    t: f.terminal || null,
    where: encodeWhere(f.where),
  };
}

/** Only the keys the filter has, to carry along on a link to another page. */
export function carriedParams(f: GlobalFilter): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(filterToParams(f))) if (v) out[k] = v;
  return out;
}

export function isEmptyFilter(f: GlobalFilter): boolean {
  return Object.values(filterToParams(f)).every((v) => !v);
}

/** A field a condition can name, and the workflows that have it. */
export interface FieldInfo {
  field: string;
  label: string;
  role: 'dimension' | 'measure';
  workflows: string[];
}

/**
 * The dimensions and measures of the workflows (personal, id, time and text fields are never offered), each with the
 * workflows that have it. A name used with two roles keeps the first.
 */
export function fieldsOf(workflows: readonly WorkflowDto[]): FieldInfo[] {
  const byField = new Map<string, FieldInfo>();
  for (const w of [...workflows].sort((a, b) => a.id.localeCompare(b.id))) {
    const d = datasetOf(w);
    for (const [field, role] of Object.entries(d.fields)) {
      if (role !== 'dimension' && role !== 'measure') continue;
      const known = byField.get(field);
      if (known) {
        if (known.role === role) known.workflows.push(w.id);
      } else {
        byField.set(field, {
          field,
          label: d.fieldMeta[field]?.label ?? field,
          role,
          workflows: [w.id],
        });
      }
    }
  }
  return [...byField.values()].sort((a, b) => a.label.localeCompare(b.label));
}

/** Whether a number or text matches a condition (a missing value never does). */
export function matches(c: Condition, value: string | number | null | undefined): boolean {
  if (value === null || value === undefined || value === '') return false;
  const text = String(value);
  if (c.values?.length && !c.values.some((v) => v.toLowerCase() === text.toLowerCase()))
    return false;
  if (c.min !== undefined || c.max !== undefined) {
    const n = Number(value);
    if (!Number.isFinite(n)) return false;
    if (c.min !== undefined && n < c.min) return false;
    if (c.max !== undefined && n > c.max) return false;
  }
  return true;
}

/** What the join needs to narrow subjects by the conditions. */
export interface CohortQuery {
  columns: JoinColumnRequest[];
  where: JoinWhereRequest[];
  /** Which workflow each condition read its field from. */
  used: { field: string; workflow: string }[];
  /** Conditions no linked workflow has. */
  skipped: string[];
}

/**
 * Columns and `where` for the join. Each condition reads its field from the first linked workflow (by id) that has it:
 * a dimension as is, a measure as each subject's mean. Conditions no linked workflow has are skipped and named.
 */
export function cohortQuery(
  where: readonly Condition[],
  linked: readonly WorkflowDto[],
): CohortQuery {
  const sorted = [...linked].sort((a, b) => a.id.localeCompare(b.id));
  const q: CohortQuery = { columns: [], where: [], used: [], skipped: [] };
  where.forEach((c, i) => {
    const w = sorted.find((x) => {
      const role = datasetOf(x).fields[c.field];
      return role === 'dimension' || role === 'measure';
    });
    if (!w) {
      q.skipped.push(c.field);
      return;
    }
    const kind = datasetOf(w).fields[c.field] === 'measure' ? 'mean' : 'dimension';
    const name = `where_${i}`;
    q.columns.push({ name, workflow: w.id, kind, field: c.field });
    q.where.push({ column: name, values: c.values, min: c.min, max: c.max });
    q.used.push({ field: c.field, workflow: w.id });
  });
  return q;
}

/** What conditions did to a join, in a sentence: "Narrowed by site (subject-scores). Not in these datasets: age." */
export function cohortSentence(q: CohortQuery | undefined): string {
  if (!q || (!q.used.length && !q.skipped.length)) return '';
  const parts: string[] = [];
  if (q.used.length)
    parts.push(`Narrowed by ${q.used.map((u) => `${u.field} (from ${u.workflow})`).join(', ')}.`);
  if (q.skipped.length)
    parts.push(
      `No linked dataset has ${q.skipped.join(', ')}, so ${q.skipped.length === 1 ? 'it is' : 'they are'} not applied here.`,
    );
  return parts.join(' ');
}
