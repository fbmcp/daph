// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AccountLineBloc } from './account-line.bloc';
import { moment } from './words';

/** A line under the header while the account is about to be deleted, or while there are terms to agree to. */
@Component({
  selector: 'app-account-line',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [AccountLineBloc],
  imports: [RouterLink],
  template: `
    @if (bloc.deletedAt(); as at) {
      <div class="line" role="status">
        Your account is deleted on {{ time(at) }}.
        <a routerLink="/settings/privacy">Keep it, or get a copy of your data</a>
      </div>
    } @else if (bloc.newTerms(); as t) {
      <div class="line" role="status">
        {{ t.accepted ? 'Our terms have changed.' : 'Please read our terms.' }}
        <a routerLink="/settings/privacy">Read and agree</a>
      </div>
    }
  `,
  styles: `
    .line {
      display: flex;
      flex-wrap: wrap;
      gap: 4px 16px;
      padding: 6px 24px;
      border-bottom: 1px solid var(--line);
      background: color-mix(in srgb, var(--warn) 12%, var(--bg));
      font-size: var(--fs-sm);
    }
    a {
      color: var(--fg);
    }
    @media (max-width: 640px) {
      .line {
        padding: 6px 16px;
      }
    }
  `,
})
export class AccountLine {
  protected readonly bloc = inject(AccountLineBloc);
  protected readonly time = moment;
}
