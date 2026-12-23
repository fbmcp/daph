// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable } from '@angular/core';
import { Params, Router } from '@angular/router';
import { DrillContext } from '../workspaces/shared/drill-context';
import { Look, lookParams, noLook, readLook } from './look';

/** Opens and closes the Look closer panel. What it shows is in the URL, beside the dashboard's period. */
@Injectable({ providedIn: 'root' })
export class LookCloser {
  private readonly router = inject(Router);
  private readonly drill = inject(DrillContext);

  readonly look = computed(() => readLook(this.drill.params()));

  open(look: Look): void {
    this.patch(lookParams(look));
  }

  close(): void {
    this.patch(noLook());
  }

  patch(queryParams: Params, replaceUrl = false): void {
    void this.router.navigate([], { queryParams, queryParamsHandling: 'merge', replaceUrl });
  }
}
