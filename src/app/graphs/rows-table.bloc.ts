// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { DestroyRef, inject, Injectable } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import type { QueryFilter } from '../data/models/analytics';
import { RecordsRepository } from '../data/records.repository';
import { isoParam, pageBounds } from './view';

type Row = Awaited<ReturnType<RecordsRepository['rows']>>['items'][number];

const NO_ROWS: readonly Row[] = [];

/** What the table lists. `source` is rows given to it, shown instead of loading any. */
export interface RowsQuery {
  workflow?: string;
  rule?: string;
  terminal?: string;
  from?: number;
  to?: number;
  text: string;
  attrs?: Record<string, string>;
  filters?: readonly QueryFilter[];
  source?: readonly Row[];
}

export interface RowsState {
  query: RowsQuery | null;
  page: number;
  pageSize: number;
  mode: 'parsed' | 'raw';
  items: readonly Row[];
  total: number | null;
  loading: boolean;
  error: string | null;
  /** The row whose line was just copied. */
  copiedId: string | null;
  /** Counts the reads, so a slow answer to an earlier one is dropped. */
  read: number;
}

export type RowsEvent =
  | { type: 'queried'; query: RowsQuery }
  | { type: 'pageSet'; page: number }
  | { type: 'pageSizeSet'; size: number }
  | { type: 'modeSet'; mode: RowsState['mode'] }
  | { type: 'loaded'; read: number; items: readonly Row[]; total: number }
  | { type: 'failed'; read: number; message: string }
  | { type: 'rawCopied'; id: string; raw: string }
  | { type: 'copyFaded'; id: string };

const sameQuery = (a: RowsQuery | null, b: RowsQuery) =>
  !!a &&
  a.source === b.source &&
  JSON.stringify({ ...a, source: 0 }) === JSON.stringify({ ...b, source: 0 });

/** The state with one page to be shown: taken from the given rows at once, or marked as loading. */
function paged(state: RowsState, change: Partial<RowsState>): RowsState {
  const next = { ...state, ...change, read: state.read + 1, error: null };
  const source = next.query?.source;
  if (!source) return { ...next, loading: true };
  const start = (next.page - 1) * next.pageSize;
  const items = source.slice(start, start + next.pageSize);
  return { ...next, items, total: source.length, loading: false };
}

@Injectable()
export class RowsTableBloc extends Bloc<RowsEvent, RowsState> {
  private readonly records = inject(RecordsRepository);
  private copyTimer?: ReturnType<typeof setTimeout>;
  private requested = 0;

  constructor() {
    super({
      query: null,
      page: 1,
      pageSize: 50,
      mode: 'parsed',
      items: NO_ROWS,
      total: null,
      loading: false,
      error: null,
      copiedId: null,
      read: 0,
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.copyTimer));
  }

  protected reduce(state: RowsState, event: RowsEvent): RowsState {
    switch (event.type) {
      case 'queried':
        return sameQuery(state.query, event.query)
          ? state
          : paged(state, { query: event.query, page: 1 });
      case 'pageSet': {
        if (!Number.isFinite(event.page)) return state;
        const { pages } = pageBounds(state.page, state.pageSize, state.total ?? 0);
        const page = Math.min(pages, Math.max(1, Math.floor(event.page)));
        return page === state.page ? state : paged(state, { page });
      }
      case 'pageSizeSet':
        return Number.isFinite(event.size) && event.size >= 1
          ? paged(state, { pageSize: event.size, page: 1 })
          : state;
      case 'modeSet':
        return { ...state, mode: event.mode };
      case 'loaded':
        return event.read === state.read
          ? { ...state, items: event.items, total: event.total, loading: false }
          : state;
      case 'failed':
        return event.read === state.read
          ? { ...state, error: event.message, loading: false }
          : state;
      case 'rawCopied':
        return { ...state, copiedId: event.id };
      case 'copyFaded':
        return state.copiedId === event.id ? { ...state, copiedId: null } : state;
    }
  }

  protected override handle(event: RowsEvent, state: RowsState): void {
    if (event.type === 'rawCopied') {
      void navigator.clipboard?.writeText(event.raw);
      clearTimeout(this.copyTimer);
      this.copyTimer = setTimeout(() => this.add({ type: 'copyFaded', id: event.id }), 1500);
      return;
    }
    if (state.read === this.requested || !state.query) return;
    this.requested = state.read;
    if (!state.query.source) void this.load(state.query, state);
  }

  private async load(q: RowsQuery, { page, pageSize, read }: RowsState): Promise<void> {
    try {
      const res = await this.records.rows({
        Workflow: q.workflow,
        Rule: q.rule,
        Terminal: q.terminal,
        From: q.from === undefined ? undefined : isoParam(q.from),
        To: q.to === undefined ? undefined : isoParam(q.to),
        Text: q.text || undefined,
        Attrs: q.attrs ? JSON.stringify(q.attrs) : undefined,
        Filters: q.filters ? JSON.stringify(q.filters) : undefined,
        Page: page,
        PageSize: pageSize,
      });
      this.add({ type: 'loaded', read, items: res.items, total: Number(res.total) });
    } catch (e) {
      const message = 'The rows could not be loaded. ' + ((e as Error).message ?? '');
      this.add({ type: 'failed', read, message });
    }
  }
}
