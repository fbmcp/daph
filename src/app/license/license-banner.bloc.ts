// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, effect, inject, Injectable } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { Access } from '../core/access';
import { portalName } from '../core/brand';
import { PORTAL_CONFIG } from '../core/config';
import { LicenseService } from './license.service';
import { licenseWarnings } from './status';

const DISMISSED = 'daph.licenseBannerDismissed';

export type BannerEvent = { type: 'dismissPressed' };

export interface BannerState {
  /** Hidden for the rest of the browser session. */
  dismissed: boolean;
}

@Injectable()
export class LicenseBannerBloc extends Bloc<BannerEvent, BannerState> {
  private readonly portal = portalName(inject(PORTAL_CONFIG).brand);
  private readonly licenses = inject(LicenseService);

  readonly dismissed = computed(() => this.state().dismissed);
  /** A customer of the installation has no licence of their own to look after. */
  private readonly access = inject(Access);
  /** Only admins can change a licence; everyone else is only told. */
  readonly manages = computed(() => this.access.opens('/administration/licenses'));
  readonly lines = computed(() => {
    if (!this.access.may('operations.read')) return [];
    const d = this.licenses.daph()?.check;
    return licenseWarnings(
      d
        ? {
            state: d.state,
            daysRemaining: d.daysRemaining,
            graceDaysRemaining: d.graceDaysRemaining,
          }
        : null,
      this.licenses.server(),
      this.portal,
    );
  });

  constructor() {
    super({ dismissed: readDismissed() });
    void this.licenses.ensureDaph();
    effect(() => {
      if (this.access.may('operations.read')) void this.licenses.loadServer();
    });
  }

  protected reduce(state: BannerState, _event: BannerEvent): BannerState {
    return state.dismissed ? state : { dismissed: true };
  }

  protected override handle(_event: BannerEvent): void {
    try {
      sessionStorage.setItem(DISMISSED, '1');
    } catch {
      // Storage blocked: hidden until the page reloads.
    }
  }
}

function readDismissed(): boolean {
  try {
    return sessionStorage.getItem(DISMISSED) === '1';
  } catch {
    return false;
  }
}
