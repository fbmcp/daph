// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, linkedSignal, resource, ResourceRef, Signal } from '@angular/core';
import { asyncOf } from '../../core/bloc/async';
import { AnalyticsRepository } from '../../data/analytics.repository';
import { ALL_ROWS } from '../../data/pages';
import type { AnalyticsQuery, AnalyticsResult } from '../../data/query';
import { RequestCache } from '../../data/request-cache';
import type { More } from '../../ui/more-rows';

/** Two requests that read the same, so an unrelated change of state reloads nothing. */
export const sameRequest = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** A resource's value and flags, read without throwing when it failed. */
export function loaded<T>(ref: ResourceRef<T | undefined>) {
  const state = asyncOf(ref);
  return {
    value: computed(() => {
      const s = state();
      return s.status === 'success' || s.status === 'loading' ? s.value : undefined;
    }),
    loading: computed(() => state().status === 'loading'),
    failed: computed(() => state().status === 'failure'),
  };
}

/**
 * For a BLoC's field: one analytical read that follows `query` and new data. A `null` query reads nothing. `total` is
 * how many groups there are; `more` reads more of them, until the question changes.
 * It must be called where `inject` works.
 */
export function queryRead(query: () => AnalyticsQuery | null) {
  const analytics = inject(AnalyticsRepository);
  const cache = inject(RequestCache);
  const request: Signal<AnalyticsQuery | null> = computed(query, { equal: sameRequest });
  const size = linkedSignal(() => request()?.pageSize);
  const answer = loaded(
    resource({
      params: () => {
        const q = request();
        const pageSize = size();
        return q ? { v: cache.version(), q: pageSize ? { ...q, pageSize } : q } : undefined;
      },
      loader: ({ params }) => analytics.query(params.q),
    }),
  );
  // The answer stays while more of it, or newer data, is read; another question starts empty.
  const value = linkedSignal<
    { q: AnalyticsQuery | null; now?: AnalyticsResult; failed: boolean },
    AnalyticsResult | undefined
  >({
    source: () => ({ q: request(), now: answer.value(), failed: answer.failed() }),
    computation: (s, before) =>
      s.now ?? (!s.failed && before?.source.q === s.q ? before?.value : undefined),
  });
  return {
    value: value.asReadonly(),
    loading: computed(() => answer.loading() && !value()),
    loadingMore: computed(() => answer.loading() && !!value()),
    failed: answer.failed,
    query: request,
    total: computed(() => value()?.totalGroups ?? 0),
    /** How many groups are read, and how many are not. A page can show fewer: some have no name. */
    read: computed(() => value()?.rows.length ?? 0),
    left: computed(() => Math.max(0, (value()?.totalGroups ?? 0) - (value()?.rows.length ?? 0))),
    more: (how: More = 'some') =>
      size.update((n) => (how === 'all' ? ALL_ROWS : n && Math.min(ALL_ROWS, n * 2))),
  };
}
