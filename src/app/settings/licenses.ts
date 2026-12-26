// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { LicenseService } from '../license/license.service';
import { LicenseUpload } from '../license/license-upload';
import { expiryText, LicenseStatePill } from '../license/status';
import { portalName } from '../core/brand';
import { PORTAL_CONFIG } from '../core/config';
import { Me } from '../core/me';
import { cap, WORDS } from '../core/words';

/** Every license of the installation: daph and fbmcp-c here, fbmcp-w and its libraries on each agent. */
@Component({
  selector: 'app-licenses-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LicenseStatePill, LicenseUpload],
  template: `
    <div class="intro">
      <h2>Licenses</h2>
      <p class="muted">Each module reports its own licenses when it registers. Times are UTC.</p>
    </div>

    <section class="panel">
      <div class="panel-head"><h3>This installation</h3></div>
      <table class="table">
        <thead>
          <tr>
            <th>Product</th>
            <th>State</th>
            <th>Customer</th>
            <th>License id</th>
            <th>Expires</th>
            <th>Source</th>
          </tr>
        </thead>
        <tbody>
          @if (licenses.daph(); as d) {
            <tr>
              <td>{{ portal }}</td>
              <td><app-license-state [state]="d.check.state" /></td>
              <td class="mono">{{ d.check.payload?.customer ?? '—' }}</td>
              <td class="mono muted">{{ d.check.payload?.jti ?? '—' }}</td>
              <td class="mono">{{ expiry(d.check.payload?.exp) }}</td>
              <td class="mono muted" [title]="d.check.reason">{{ d.source }}</td>
            </tr>
          }
          @if (licenses.server(); as s) {
            <tr>
              <td>fbmcp-c</td>
              <td><app-license-state [state]="s.fbmcpC.state" /></td>
              <td class="mono">{{ s.fbmcpC.customer ?? '—' }}</td>
              <td class="mono muted">{{ s.fbmcpC.licenseId ?? '—' }}</td>
              <td class="mono">{{ expiry(s.fbmcpC.expiresAt) }}</td>
              <td class="mono muted" [title]="s.fbmcpC.reason">{{ s.fbmcpC.source }}</td>
            </tr>
          } @else {
            <tr>
              <td colspan="6"><div class="skeleton" style="height: 24px"></div></td>
            </tr>
          }
        </tbody>
      </table>
    </section>

    <section class="panel">
      <div class="panel-head">
        <h3>{{ cap(words.agents) }}</h3>
      </div>
      <table class="table">
        <thead>
          <tr>
            <th>{{ cap(words.agent) }}</th>
            <th>fbmcp-w</th>
            <th>fbme</th>
            <th>fbmp</th>
            <th>fbmdr</th>
            <th title="Reads APIs. Needed only for workflows with an API source.">fbma</th>
            <th title="Reads databases. Needed only for workflows with a database source.">fbmq</th>
            <th>Earliest expiry</th>
          </tr>
        </thead>
        <tbody>
          @for (a of agents(); track a.agentId) {
            <tr [class.off]="a.disabled">
              <td>
                <div class="mono">{{ a.displayName ?? a.agentId }}</div>
                <div class="mono faint">{{ a.agentId }}</div>
              </td>
              <td><app-license-state [state]="a.licenses?.fbmcpW?.state" /></td>
              <td><app-license-state [state]="a.licenses?.fbme?.state" /></td>
              <td><app-license-state [state]="a.licenses?.fbmp?.state" /></td>
              <td><app-license-state [state]="a.licenses?.fbmdr?.state" /></td>
              <td><app-license-state [state]="a.licenses?.fbma?.state" /></td>
              <td><app-license-state [state]="a.licenses?.fbmq?.state" /></td>
              <td class="mono">{{ a.earliest }}</td>
            </tr>
          } @empty {
            <tr>
              <td colspan="8" class="muted">No {{ words.agents }} yet.</td>
            </tr>
          }
        </tbody>
      </table>
    </section>

    @if (isAdmin()) {
      <section class="panel pad">
        <h3>Upload a license</h3>
        <p class="muted">
          For fbmcp-c and {{ portal }}. Those of the {{ words.agents }} are files on their machines
          (license.dir in fbmcp.json).
        </p>
        <app-license-upload />
      </section>
    }
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }
    .intro p {
      margin: 4px 0 0;
    }
    h3 {
      margin: 0;
      font-size: var(--fs-md);
      font-weight: var(--fw-medium);
    }
    .pad {
      padding: 16px 20px;
    }
    .pad p {
      margin: 4px 0 12px;
    }
    tr.off {
      opacity: 0.55;
    }
  `,
})
export class LicensesSettings {
  protected readonly words = inject(WORDS);
  protected readonly cap = cap;
  protected readonly portal = portalName(inject(PORTAL_CONFIG).brand);
  protected readonly licenses = inject(LicenseService);
  protected readonly isAdmin = inject(Me).isAdmin;

  protected readonly agents = computed(() =>
    (this.licenses.server()?.agents ?? []).map((a) => {
      const exps = [
        a.licenses?.fbmcpW,
        a.licenses?.fbme,
        a.licenses?.fbmp,
        a.licenses?.fbmdr,
        a.licenses?.fbma,
        a.licenses?.fbmq,
      ]
        .map((m) => Number(m?.expiresAt ?? 0))
        .filter((e) => e > 0);
      return { ...a, earliest: exps.length ? expiryText(Math.min(...exps)) : '—' };
    }),
  );

  constructor() {
    void this.licenses.ensureDaph();
    void this.licenses.loadServer();
  }

  protected expiry(v: string | number | null | undefined): string {
    return expiryText(v);
  }
}
