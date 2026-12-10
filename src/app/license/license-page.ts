// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  resource,
  signal,
} from '@angular/core';
import { Router } from '@angular/router';
import { Api } from '../api/generated/api';
import { AuthApi } from '../auth-api/auth-api';
import { getMe } from '../auth-api/generated/functions';
import { LicenseService } from './license.service';
import { LicenseUpload } from './license-upload';
import { expiryText, LicenseStatePill } from './status';
import { portalName } from '../core/brand';
import { PORTAL_CONFIG } from '../core/config';

/** Shown instead of the data pages while daph's or fbmcp-c's license is not usable. */
@Component({
  selector: 'app-license-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LicenseStatePill, LicenseUpload],
  template: `
    <div class="gate fade-in">
      <h1>License required</h1>
      <p class="muted">
        This installation needs usable licenses for the portal ({{ portal }}) and the server
        (fbmcp-c). The data pages open again as soon as both are in order.
      </p>

      @if (licenses.refusal(); as r) {
        <div class="error-box">fbmcp-c refused the request: {{ r.product }} — {{ r.detail }}</div>
      }

      <section class="panel">
        <table class="table">
          <thead>
            <tr>
              <th>Product</th>
              <th>State</th>
              <th>Customer</th>
              <th>Expires</th>
              <th>Details</th>
            </tr>
          </thead>
          <tbody>
            @if (licenses.daph(); as d) {
              <tr>
                <td>{{ portal }} <span class="faint">(this portal)</span></td>
                <td><app-license-state [state]="d.check.state" /></td>
                <td class="mono">{{ d.check.payload?.customer ?? '—' }}</td>
                <td class="mono">{{ expiry(d.check.payload?.exp) }}</td>
                <td class="muted">{{ d.check.reason }}</td>
              </tr>
            }
            @if (licenses.server()?.fbmcpC; as c) {
              <tr>
                <td>fbmcp-c <span class="faint">(server)</span></td>
                <td><app-license-state [state]="c.state" /></td>
                <td class="mono">{{ c.customer ?? '—' }}</td>
                <td class="mono">{{ expiry(c.expiresAt) }}</td>
                <td class="muted">{{ c.reason }}</td>
              </tr>
            } @else {
              <tr>
                <td>fbmcp-c <span class="faint">(server)</span></td>
                <td colspan="4" class="muted">fbmcp-c could not be reached.</td>
              </tr>
            }
          </tbody>
        </table>
      </section>

      <div class="actions">
        <button class="btn" [disabled]="checking()" (click)="retry()">
          {{ checking() ? 'Checking…' : 'Check again' }}
        </button>
      </div>

      @if (isAdmin()) {
        <section class="panel pad">
          <h2>Upload a license</h2>
          <p class="muted">
            Paste the FBM1 token or choose the .lic file you received. fbmcp-c checks it before
            storing it.
          </p>
          <app-license-upload (uploaded)="retry()" />
        </section>
      } @else {
        <p class="muted">
          Ask an administrator to upload a license, or place fbmcp-c.lic and daph.lic in the
          server's license folder.
        </p>
      }
    </div>
  `,
  styles: `
    .gate {
      max-width: 880px;
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .pad {
      padding: 16px 20px;
    }
    h2 {
      margin: 0 0 4px;
      font-size: 16px;
    }
    .actions {
      display: flex;
      gap: 8px;
    }
  `,
})
export class LicensePage {
  protected readonly portal = portalName(inject(PORTAL_CONFIG).brand);
  protected readonly licenses = inject(LicenseService);
  private readonly router = inject(Router);
  private readonly api = inject(Api);
  private readonly auth = inject(AuthApi);

  private readonly me = resource({ loader: () => this.auth.invoke(getMe) });
  protected readonly isAdmin = computed(
    () => this.me.hasValue() && this.me.value().roles.includes('admin'),
  );
  protected readonly checking = signal(false);

  constructor() {
    void this.licenses.ensureDaph();
    void this.licenses.loadServer();
  }

  protected expiry(v: string | number | null | undefined): string {
    return expiryText(v);
  }

  /** Reads the licenses again and goes back to the data once both are usable. */
  protected async retry(): Promise<void> {
    this.checking.set(true);
    try {
      await this.licenses.reload();
      const daph = this.licenses.daph()?.check.usable;
      const server = this.licenses.server()?.fbmcpC.usable;
      if (daph && server) await this.router.navigateByUrl('/workspaces');
    } finally {
      this.checking.set(false);
    }
  }
}
