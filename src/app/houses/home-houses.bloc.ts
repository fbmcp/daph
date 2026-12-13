// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { Injectable, inject, resource } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { HousesRepository } from '../data/houses.repository';

export type HomeHousesEvent = { type: 'refreshPressed' };

/** Home's "Your houses": the same portfolio summary My houses reads (cached), when the deployment has houses. */
@Injectable()
export class HomeHousesBloc extends Bloc<HomeHousesEvent, object> {
  private readonly repo = inject(HousesRepository);

  readonly available = this.repo.available;
  readonly summary = resource({
    params: () => (this.available ? true : undefined),
    loader: () => this.repo.summary(),
  });

  constructor() {
    super({});
  }

  protected reduce(state: object): object {
    return state;
  }

  protected override handle(event: HomeHousesEvent): void {
    if (event.type === 'refreshPressed')
      void this.repo.summary(true).then(() => this.summary.reload());
  }
}
