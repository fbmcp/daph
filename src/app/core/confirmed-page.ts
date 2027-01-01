// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component } from '@angular/core';
import { CONFIRMED } from './confirmation';

/** The end of the small window in which the user signed in again. */
@Component({
  selector: 'app-confirmed-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<p role="status">Thank you. You can close this window.</p>`,
  styles: `
    p {
      margin: 20vh auto 0;
      text-align: center;
    }
  `,
})
export class ConfirmedPage {
  constructor() {
    const channel = new BroadcastChannel(CONFIRMED);
    channel.postMessage(true);
    channel.close();
    window.close();
  }
}
