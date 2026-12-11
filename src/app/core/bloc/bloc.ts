// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { Signal, signal, untracked, WritableSignal } from '@angular/core';

/** What a view tells its BLoC. Each BLoC lists its events as a union on `type`. */
export interface BlocEvent {
  readonly type: string;
}

/**
 * A view model: the view reads `state` and sends events to `add`; nothing else changes the state.
 * A component provides its own BLoC (`providers: [SomeBloc]`), so the BLoC lives and dies with it.
 *
 * An event goes to `reduce`, which is pure, and then to `handle`, which may load or navigate. What a load
 * brings back is either a `resource` of the BLoC or another event.
 */
export abstract class Bloc<E extends BlocEvent, S extends object> {
  private readonly store: WritableSignal<Readonly<S>>;
  readonly state: Signal<Readonly<S>>;

  constructor(initial: S) {
    this.store = signal<Readonly<S>>(initial);
    this.state = this.store.asReadonly();
  }

  add(event: E): void {
    // Untracked, so an event sent from an effect does not make that effect depend on the state.
    const before = untracked(this.store);
    const after = this.reduce(before, event);
    if (after !== before) this.store.set(after);
    this.handle(event, after);
  }

  /** The next state. Returns `state` itself when the event changes nothing. */
  protected abstract reduce(state: Readonly<S>, event: E): Readonly<S>;

  /** Side effects of an event, after the state changed. */
  protected handle(_event: E, _state: Readonly<S>): void {}
}
