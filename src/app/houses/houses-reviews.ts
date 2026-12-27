// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Reviews } from './reviews';

/** The reviews of all houses. What is listed is in the address, so a link opens the same view. */
@Component({
  selector: 'app-houses-reviews',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Reviews],
  template: `
    <div class="dash">
      <header>
        <h1>Reviews</h1>
      </header>
      <app-reviews [topic]="topic()" [good]="good()" [show]="show()" />
    </div>
  `,
})
export class HousesReviews {
  readonly topic = input<string | undefined>(undefined);
  readonly good = input<string | undefined>(undefined);
  readonly show = input<string | undefined>(undefined);
}
