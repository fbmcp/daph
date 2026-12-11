// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { DataClock } from '../core/data-clock';
import type { DashboardTile } from '../data/dashboard-types';
import { RequestCache } from '../data/request-cache';
import { isStatus } from './tile-data';
import { TileLoader } from './tile-loader';

export interface TileSize {
  width: number;
  height: number | null;
}

export interface TileState {
  spec: DashboardTile['spec'] | null;
  /** The size while a grip is dragged; null otherwise. */
  preview: TileSize | null;
}

export type TileEvent =
  | { type: 'opened'; spec: DashboardTile['spec'] }
  | { type: 'resizing'; size: TileSize }
  | { type: 'resizeEnded' };

/** One tile: what it reads, and the size it is dragged to. */
@Injectable()
export class TileBloc extends Bloc<TileEvent, TileState> {
  private readonly loader = inject(TileLoader);
  private readonly clock = inject(DataClock);
  private readonly requestCache = inject(RequestCache);

  private readonly spec = computed(() => this.state().spec);
  readonly preview = computed(() => this.state().preview);

  readonly view = resource({
    // New data from fbmcp-c's live stream bumps the version, and the tile reads again.
    params: () => {
      const spec = this.spec();
      return !spec || isStatus(spec.kind)
        ? undefined
        : { spec, v: this.requestCache.version(), at: this.clock.at() };
    },
    loader: ({ params }) => this.loader.load(params.spec, params.at),
  });

  constructor() {
    super({ spec: null, preview: null });
  }

  protected reduce(state: TileState, event: TileEvent): TileState {
    switch (event.type) {
      case 'opened':
        return event.spec === state.spec ? state : { ...state, spec: event.spec };
      case 'resizing':
        return { ...state, preview: event.size };
      case 'resizeEnded':
        return state.preview ? { ...state, preview: null } : state;
    }
  }
}
