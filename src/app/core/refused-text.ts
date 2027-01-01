// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Session } from './session';

/** Says why something was not saved or searched: the firewall took its text for an attack. */
@Component({
  selector: 'app-refused-text',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (session.textRefused()) {
      <div class="refused" role="alert">
        <span>
          This was not saved or searched, because a part of the text looks like an attack on the
          portal. Please write it in other words, without code or unusual signs.
        </span>
        <button type="button" class="btn ghost small" (click)="session.textRefused.set(false)">
          Close
        </button>
      </div>
    }
  `,
  styles: `
    .refused {
      position: fixed;
      z-index: 1000;
      bottom: 16px;
      left: 50%;
      transform: translateX(-50%);
      display: flex;
      align-items: center;
      gap: 16px;
      width: min(560px, calc(100vw - 32px));
      box-sizing: border-box;
      padding: 12px 16px;
      border: 1px solid var(--line);
      border-radius: 8px;
      background: color-mix(in srgb, var(--warn) 12%, var(--bg));
      font-size: var(--fs-sm);
    }
  `,
})
export class RefusedText {
  protected readonly session = inject(Session);
}
