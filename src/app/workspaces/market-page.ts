// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Access } from '../core/access';
import { MarketPageBloc } from './market-page.bloc';

/** Market in a portal for own houses (`/market`): goes on to a city, and says so when there is none yet. */
@Component({
  selector: 'app-market-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [MarketPageBloc],
  imports: [RouterLink],
  template: `
    @if (bloc.failed()) {
      <div class="error-box">
        We could not load this.
        <button type="button" class="btn ghost small" (click)="bloc.add({ type: 'retryPressed' })">
          Try again
        </button>
      </div>
    } @else if (bloc.empty()) {
      <h1>Market</h1>
      <p class="muted">There are no market prices yet.</p>
      @if (access.opens('/administration/workflows/new')) {
        <a class="btn primary small" routerLink="/administration/workflows/new"
          >Add a data source</a
        >
      }
    } @else {
      <div class="skeleton" style="height: 280px"></div>
    }
  `,
})
export class MarketPage {
  protected readonly bloc = inject(MarketPageBloc);
  protected readonly access = inject(Access);
}
