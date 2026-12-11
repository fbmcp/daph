// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { Bloc } from '../core/bloc/bloc';
import { LicenseService } from './license.service';

export interface LicensePageState {
  checking: boolean;
}

export type LicensePageEvent = { type: 'opened' } | { type: 'retryPressed' } | { type: 'checked' };

@Injectable()
export class LicensePageBloc extends Bloc<LicensePageEvent, LicensePageState> {
  private readonly licenses = inject(LicenseService);
  private readonly router = inject(Router);

  constructor() {
    super({ checking: false });
  }

  protected reduce(state: LicensePageState, event: LicensePageEvent): LicensePageState {
    switch (event.type) {
      case 'opened':
        return state;
      case 'retryPressed':
        return { checking: true };
      case 'checked':
        return { checking: false };
    }
  }

  protected override handle(event: LicensePageEvent): void {
    if (event.type === 'opened') {
      void this.licenses.ensureDaph();
      void this.licenses.loadServer();
    } else if (event.type === 'retryPressed') void this.retry();
  }

  /** Reads the licenses again and goes back to the data once both are usable. */
  private async retry(): Promise<void> {
    try {
      await this.licenses.reload();
      const daph = this.licenses.daph()?.check.usable;
      const server = this.licenses.server()?.fbmcpC.usable;
      if (daph && server) await this.router.navigateByUrl('/workspaces');
    } finally {
      this.add({ type: 'checked' });
    }
  }
}
