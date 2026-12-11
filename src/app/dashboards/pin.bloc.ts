// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { DashboardStore } from './dashboard-store';
import { PinOption } from './spec';
import { defaultWidth } from './tile-data';

/** The target that means "make a new dashboard". */
export const NEW = '__new__';

export interface PinState {
  options: readonly PinOption[];
  open: boolean;
  pick: number;
  target: string;
  newName: string;
  busy: boolean;
  error: string | null;
  done: { id: string; title: string } | null;
  /** Counts the accepted pins, so one is made once. */
  attempt: number;
}

export type PinEvent =
  | { type: 'inputsChanged'; options: readonly PinOption[] }
  | { type: 'buttonPressed' }
  | { type: 'closed' }
  | { type: 'optionPicked'; index: number }
  | { type: 'targetPicked'; target: string }
  | { type: 'nameTyped'; name: string }
  | { type: 'pinPressed'; tileId: string }
  | { type: 'pinned'; id: string; title: string }
  | { type: 'failed'; message: string };

@Injectable()
export class PinBloc extends Bloc<PinEvent, PinState> {
  private readonly dashboards = inject(DashboardStore);

  /** Only the user's own dashboards take pins; shared ones of others are read-only. */
  readonly ownLists = computed(() => this.dashboards.list().filter((d) => d.mine));
  private sent = 0;

  constructor() {
    super({
      options: [],
      open: false,
      pick: 0,
      target: NEW,
      newName: '',
      busy: false,
      error: null,
      done: null,
      attempt: 0,
    });
  }

  protected reduce(state: PinState, event: PinEvent): PinState {
    switch (event.type) {
      case 'inputsChanged':
        return event.options === state.options
          ? state
          : { ...state, options: event.options, pick: 0 };
      case 'buttonPressed':
        return { ...state, open: !state.open, error: null, done: null };
      case 'closed':
        return state.open ? { ...state, open: false } : state;
      case 'optionPicked':
        return { ...state, pick: event.index };
      case 'targetPicked':
        return { ...state, target: event.target };
      case 'nameTyped':
        return { ...state, newName: event.name };
      case 'pinPressed':
        return state.busy || !state.options.length
          ? state
          : { ...state, busy: true, error: null, done: null, attempt: state.attempt + 1 };
      case 'pinned':
        return {
          ...state,
          busy: false,
          target: event.id,
          done: { id: event.id, title: event.title },
        };
      case 'failed':
        return { ...state, busy: false, error: event.message };
    }
  }

  protected override handle(event: PinEvent, state: PinState): void {
    if (event.type === 'buttonPressed' && state.open) void this.findTarget();
    else if (event.type === 'pinPressed' && state.attempt !== this.sent) {
      void this.pin(state, event.tileId);
    }
  }

  private async findTarget(): Promise<void> {
    // The dashboards list: read once per visit, and again if it failed.
    if (!this.dashboards.list().length) {
      await this.dashboards.load(this.dashboards.current()?.id ?? null);
    }
    const list = this.ownLists();
    const target = this.state().target;
    if (target !== NEW && list.some((d) => d.id === target)) return;
    const current = this.dashboards.current();
    this.add({
      type: 'targetPicked',
      target: (current?.mine ? current.id : undefined) ?? list[0]?.id ?? NEW,
    });
  }

  private async pin(state: PinState, tileId: string): Promise<void> {
    this.sent = state.attempt;
    const option = state.options[state.pick] ?? state.options[0]!;
    try {
      const spec = await this.dashboards.check(option.spec);
      const tile = { id: tileId, spec, width: defaultWidth(spec) };
      let d;
      if (state.target === NEW) {
        d = await this.dashboards.create(state.newName.trim() || spec.title, [tile]);
        if (!d) throw new Error(this.dashboards.error() ?? 'The dashboard could not be made.');
      } else {
        this.dashboards.select(state.target);
        const ok = await this.dashboards.addTile(tile);
        if (!ok) throw new Error(this.dashboards.error() ?? 'The tile could not be saved.');
        d = this.dashboards.current()!;
      }
      this.add({ type: 'pinned', id: d.id, title: d.title });
    } catch (e) {
      const message =
        e instanceof Error && e.message ? e.message : 'fbmcp-c did not accept this tile.';
      this.add({ type: 'failed', message });
    }
  }
}
