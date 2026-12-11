// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, effect, inject, Injectable, resource, signal, untracked } from '@angular/core';
import { DetectionRepository } from '../data/detection.repository';
import { DEFAULT_DETECTION, detectionOf, thresholdsIn } from '../overview/detection';
import { AuthState } from './auth';

/**
 * The portal-wide detection settings every page reads: fbmcp-c's defaults with what operators changed on top. Until they
 * arrive (or when they cannot be read) the pages use the built-in defaults, which are fbmcp-c's.
 */
@Injectable({ providedIn: 'root' })
export class DetectionSettings {
  private readonly repo = inject(DetectionRepository);
  private readonly auth = inject(AuthState);
  private readonly loads = signal(0);
  private readonly doc = resource({
    params: () => (this.auth.signedIn() ? this.loads() : undefined),
    loader: () => this.repo.settings(),
  });

  readonly values = computed(() =>
    this.doc.hasValue()
      ? detectionOf({ ...this.doc.value().defaults, ...this.doc.value().values })
      : DEFAULT_DETECTION,
  );
  private settle!: () => void;
  private readonly settled = new Promise<void>((resolve) => (this.settle = resolve));

  constructor() {
    // Pages open once the settings are in (or could not be read), so they never show numbers made with the defaults.
    effect(() => {
      const s = this.doc.status();
      if (s === 'resolved' || s === 'local' || s === 'error') untracked(() => this.settle());
    });
  }

  /** Resolves once the settings were read, or could not be. */
  ready(): Promise<void> {
    return this.settled;
  }

  /** The Overview thresholds in `values`: the layer under a workflow's own. */
  readonly thresholds = computed(() => thresholdsIn(this.values()));

  /** Reads them again, after a save. */
  reload(): void {
    this.loads.update((n) => n + 1);
  }
}
