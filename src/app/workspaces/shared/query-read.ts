// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, resource, ResourceRef, Signal } from '@angular/core';
import { asyncOf } from '../../core/bloc/async';
import { AnalyticsRepository } from '../../data/analytics.repository';
import type { AnalyticsQuery } from '../../data/query';
import { RequestCache } from '../../data/request-cache';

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
 * For a BLoC's field: one analytical read that follows `query` and new data. A `null` query reads nothing.
 * It must be called where `inject` works.
 */
export function queryRead(query: () => AnalyticsQuery | null) {
  const analytics = inject(AnalyticsRepository);
  const cache = inject(RequestCache);
  const request: Signal<AnalyticsQuery | null> = computed(query, { equal: sameRequest });
  const answer = loaded(
    resource({
      params: () => {
        const q = request();
        return q ? { v: cache.version(), q } : undefined;
      },
      loader: ({ params }) => analytics.query(params.q),
    }),
  );
  return { ...answer, query: request };
}
