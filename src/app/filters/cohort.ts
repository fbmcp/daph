// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import type { JoinRequest, WorkflowDto } from '../api/generated/models';
import { DataService } from '../core/data';
import { DataClock } from '../core/data-clock';
import { datasetOf } from '../core/dataset';
import { resolveRange } from '../graphs/view';
import { FilterState } from './filter-state';
import { CohortQuery, cohortQuery, GlobalFilter } from './global-filter';

/** The join narrowed by the top bar's filter, and what it did. */
export interface Narrowed {
  request: JoinRequest;
  /** Where each condition read its field, and the conditions no linked workflow has. */
  query: CohortQuery;
}

/** The UTC days of the filter's time: custom days, or a preset counted back from the newest data. Null without one. */
export function filterDays(f: GlobalFilter, at: number): { from: string; to: string } | null {
  if (!f.range && !(f.from && f.to)) return null;
  const r = resolveRange(f.from, f.to, f.range, at);
  const day = (s: number) => new Date(s * 1000).toISOString().slice(0, 10);
  // `to` is the day after the last; a range ending mid-day includes that day.
  const to = Math.ceil(r.to / 86_400) * 86_400;
  return { from: day(r.from), to: day(to) };
}

/**
 * Applies the top bar's filter to a subject join (docs/features/filters.md): the time as `from`/`to`, and every
 * condition as a `where` on the workflow that has the field, found among the workflows that share the subject field
 * of the request's columns. Conditions no linked workflow has are skipped, and the answer says which.
 */
@Injectable({ providedIn: 'root' })
export class Cohort {
  private readonly data = inject(DataService);
  private readonly state = inject(FilterState);
  private readonly clock = inject(DataClock);

  async narrow(body: JoinRequest): Promise<Narrowed> {
    const f = this.state.filter();
    const days = filterDays(f, this.clock.at());
    const base: JoinRequest = days ? { ...body, from: days.from, to: days.to } : body;
    if (!f.where.length) return { request: base, query: { columns: [], where: [], used: [], skipped: [] } };

    const all = await this.data.workflows();
    const used = new Set((body.columns ?? []).map((c) => c.workflow));
    const subject = all
      .filter((w) => used.has(w.id))
      .map((w) => datasetOf(w).subject?.field)
      .find(Boolean);
    const linked: WorkflowDto[] = all.filter((w) => !subject || datasetOf(w).subject?.field === subject);
    const query = cohortQuery(f.where, linked);
    // The columns of a condition are named where_i, so they never meet a column of the caller.
    const request: JoinRequest = {
      ...base,
      columns: [...(body.columns ?? []), ...query.columns],
      where: query.where,
    };
    return { request, query };
  }
}
