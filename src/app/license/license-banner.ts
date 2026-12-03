// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LicenseService } from './license.service';
import { licenseWarnings } from './status';

const DISMISSED = 'daph.licenseBannerDismissed';

/** A line under the header while a license runs with a warning. Dismissed for the browser session. */
@Component({
  selector: 'app-license-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    @if (lines().length && !dismissed()) {
      <div class="banner" role="status">
        <div class="text">
          @for (l of lines(); track l) {
            <span>{{ l }}</span>
          }
        </div>
        <a routerLink="/settings/licenses">Licenses</a>
        <button class="btn ghost small" (click)="dismiss()" aria-label="Hide the license warning">
          Hide
        </button>
      </div>
    }
  `,
  styles: `
    .banner {
      display: flex;
      align-items: center;
      gap: 16px;
      padding: 8px 24px;
      border-bottom: 1px solid var(--line);
      background: color-mix(in srgb, var(--s5) 12%, var(--bg));
      font-size: 13px;
    }
    .text {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }
    a {
      color: var(--fg);
    }
    @media (max-width: 640px) {
      .banner {
        padding: 8px 16px;
        flex-wrap: wrap;
      }
    }
  `,
})
export class LicenseBanner {
  private readonly licenses = inject(LicenseService);

  protected readonly dismissed = signal(readDismissed());
  protected readonly lines = computed(() => {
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
    );
  });

  constructor() {
    void this.licenses.ensureDaph();
    void this.licenses.loadServer();
  }

  protected dismiss(): void {
    this.dismissed.set(true);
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
