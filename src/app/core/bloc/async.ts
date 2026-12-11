// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, ResourceRef, Signal } from '@angular/core';

/** A part of a view's state that is loaded. `loading` keeps the last value, so a view need not blank on reload. */
export type Async<T> =
  | { readonly status: 'initial' }
  | { readonly status: 'loading'; readonly value?: T }
  | { readonly status: 'success'; readonly value: T }
  | { readonly status: 'failure'; readonly error: unknown };

/** A `resource` as one `Async` signal, for a BLoC to expose. */
export function asyncOf<T>(
  ref: Pick<ResourceRef<T | undefined>, 'status' | 'value' | 'error' | 'hasValue'>,
): Signal<Async<T>> {
  return computed<Async<T>>(() => {
    const status = ref.status();
    if (status === 'idle') return { status: 'initial' };
    if (status === 'error') return { status: 'failure', error: ref.error() };
    const value = ref.hasValue() ? (ref.value() as T) : undefined;
    if (status === 'loading' || status === 'reloading') return { status: 'loading', value };
    return { status: 'success', value: value as T };
  });
}
