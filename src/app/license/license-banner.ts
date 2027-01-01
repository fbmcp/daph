// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LicenseBannerBloc } from './license-banner.bloc';

/** A line under the header while a license runs with a warning. Dismissed for the browser session. */
@Component({
  selector: 'app-license-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [LicenseBannerBloc],
  imports: [RouterLink],
  template: `
    @if (lines().length && !dismissed()) {
      <div class="banner" role="status">
        <div class="text" [title]="lines().join(' ')">
          @for (l of lines(); track l) {
            <span>{{ l }}</span>
          }
        </div>
        @if (manages()) {
          <a routerLink="/administration/licenses">Licenses</a>
        }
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
      font-size: var(--fs-sm);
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
  private readonly bloc = inject(LicenseBannerBloc);
  protected readonly manages = this.bloc.manages;

  protected readonly dismissed = this.bloc.dismissed;
  protected readonly lines = this.bloc.lines;

  protected dismiss(): void {
    this.bloc.add({ type: 'dismissPressed' });
  }
}
