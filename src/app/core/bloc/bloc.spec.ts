// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, signal } from '@angular/core';
import { describe, expect, it } from 'vitest';
import { asyncOf } from './async';
import { Bloc } from './bloc';

type Event = { type: 'added'; by: number } | { type: 'announced' };

class Counter extends Bloc<Event, { count: number }> {
  readonly announced: number[] = [];

  constructor() {
    super({ count: 0 });
  }

  protected reduce(state: { count: number }, event: Event): { count: number } {
    return event.type === 'added' && event.by !== 0 ? { count: state.count + event.by } : state;
  }

  protected override handle(event: Event, state: { count: number }): void {
    if (event.type === 'announced') this.announced.push(state.count);
  }
}

describe('Bloc', () => {
  it('changes its state only through events', () => {
    const bloc = new Counter();
    const doubled = computed(() => bloc.state().count * 2);
    bloc.add({ type: 'added', by: 2 });
    expect(bloc.state()).toEqual({ count: 2 });
    expect(doubled()).toBe(4);
  });

  it('keeps the same state object when an event changes nothing', () => {
    const bloc = new Counter();
    const before = bloc.state();
    bloc.add({ type: 'added', by: 0 });
    expect(bloc.state()).toBe(before);
  });

  it('handles an event with the state it led to', () => {
    const bloc = new Counter();
    bloc.add({ type: 'added', by: 3 });
    bloc.add({ type: 'announced' });
    expect(bloc.announced).toEqual([3]);
  });
});

describe('asyncOf', () => {
  it('maps each resource status', () => {
    const status = signal<'idle' | 'loading' | 'resolved' | 'error'>('idle');
    const value = signal<number | undefined>(undefined);
    const error = signal<Error | undefined>(undefined);
    const state = asyncOf<number>({
      status,
      value,
      error,
      hasValue: (() => value() !== undefined) as never,
    });
    expect(state()).toEqual({ status: 'initial' });
    status.set('loading');
    expect(state()).toEqual({ status: 'loading', value: undefined });
    value.set(5);
    status.set('resolved');
    expect(state()).toEqual({ status: 'success', value: 5 });
    status.set('loading');
    expect(state()).toEqual({ status: 'loading', value: 5 });
    const failure = new Error('nope');
    error.set(failure);
    status.set('error');
    expect(state()).toEqual({ status: 'failure', error: failure });
  });
});
