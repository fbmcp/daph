// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable, resource } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { ActivityRepository } from '../data/activity.repository';

export const PAGE_SIZE = 25;

export interface ActivityState {
  /** The kind of thing changed; empty: everything. */
  target: string;
  page: number;
}

export type ActivityEvent =
  { type: 'targetPicked'; target: string } | { type: 'pageTurned'; page: number };

@Injectable()
export class ActivityBloc extends Bloc<ActivityEvent, ActivityState> {
  private readonly activity = inject(ActivityRepository);

  readonly list = resource({
    params: () => this.state(),
    loader: ({ params }) => this.activity.page(params.page, PAGE_SIZE, params.target || undefined),
  });

  constructor() {
    super({ target: '', page: 1 });
  }

  protected reduce(state: ActivityState, event: ActivityEvent): ActivityState {
    return event.type === 'targetPicked'
      ? { target: event.target, page: 1 }
      : { ...state, page: event.page };
  }
}
