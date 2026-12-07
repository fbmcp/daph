// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LicenseService } from './license.service';
import { licenseWarnings } from './status';
import { portalName } from '../core/brand';
import { PORTAL_CONFIG } from '../core/config';

const DISMISSED = 'daph.licenseBannerDismissed';

/** A line under the header while a license runs with a warning. Dismissed for the browser session. */
@Component({
  selector: 'app-license-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    @if (lines().length && !dismissed()) {
      <div class="banner" role="status">
        <div class="text" [title]="lines().join(' ')">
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
      padding: 4px 24px;
      border-bottom: 1px solid var(--line);
      background: color-mix(in srgb, var(--warn) 12%, var(--bg));
      font-size: 13px;
    }
    .text {
      flex: 1;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .text span + span {
      margin-left: 12px;
    }
    a {
      color: var(--fg);
    }
    @media (max-width: 640px) {
      .banner {
        gap: 10px;
        padding: 4px 16px;
      }
    }
  `,
})
export class LicenseBanner {
  private readonly portal = portalName(inject(PORTAL_CONFIG).brand);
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
      this.portal,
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
