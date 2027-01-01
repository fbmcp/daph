// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { HeadlessSettingsBloc } from './headless-settings.bloc';

/**
 * Administration > Headless access (admin only): lists Keycloak service accounts from fbmcp-a and provides
 * ready-to-copy snippets for headless monitoring (REST, SSE, Prometheus, and MCP).
 */
@Component({
  selector: 'app-headless-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [HeadlessSettingsBloc],
  template: `
    <div class="head">
      <div>
        <h2>Headless monitoring &amp; service clients</h2>
        <p class="sub">
          Connect CI/CD pipelines, Prometheus, OEM UIs, and AI agents (MCP) in parallel with this
          portal using Keycloak service accounts.
        </p>
      </div>
      <button type="button" class="btn ghost small" (click)="bloc.refresh()">Refresh</button>
    </div>

    <section class="panel">
      <h3>Keycloak service accounts</h3>
      <p class="hint">
        Confidential clients with <code>client_credentials</code> enabled in Keycloak and their
        resolved <code>fbmcp-a</code> roles.
      </p>

      @if (bloc.error()) {
        <div class="error-box">Could not load service accounts from fbmcp-a.</div>
      } @else if (bloc.loading() && bloc.accounts().length === 0) {
        <div class="skeleton" style="height: 84px"></div>
      } @else if (bloc.accounts().length === 0) {
        <p class="empty">
          No service-account clients found. Set <code>FBMCP_HEADLESS_CLIENT_SECRET</code> in the
          auth deployment to provision <code>fbmcp-headless</code>.
        </p>
      } @else {
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Client ID</th>
                <th>Name</th>
                <th>Status</th>
                <th>Roles</th>
              </tr>
            </thead>
            <tbody>
              @for (sa of bloc.accounts(); track sa.clientId) {
                <tr>
                  <td>
                    <code>{{ sa.clientId }}</code>
                  </td>
                  <td>{{ sa.name || '—' }}</td>
                  <td>
                    <span class="pill" [class.ok]="sa.enabled" [class.off]="!sa.enabled">
                      {{ sa.enabled ? 'Enabled' : 'Disabled' }}
                    </span>
                  </td>
                  <td>
                    @if (sa.roles.length === 0) {
                      <span class="muted">None</span>
                    } @else {
                      @for (r of sa.roles; track r) {
                        <span class="role-chip">{{ r }}</span>
                      }
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      }
    </section>

    <section class="panel">
      <h3>Headless endpoints &amp; snippets</h3>
      <div class="snippets">
        <div class="snippet">
          <div class="snippet-head">
            <strong>1. Obtain a service-account token (Keycloak)</strong>
            <button
              type="button"
              class="btn ghost small"
              (click)="bloc.copy('token', bloc.tokenCurl())"
            >
              {{ bloc.copiedKey() === 'token' ? 'Copied' : 'Copy' }}
            </button>
          </div>
          <pre><code>{{ bloc.tokenCurl() }}</code></pre>
        </div>

        @if (bloc.monitoring) {
          <div class="snippet">
            <div class="snippet-head">
              <strong>2. Read server-evaluated Monitoring status &amp; verdict</strong>
              <button
                type="button"
                class="btn ghost small"
                (click)="bloc.copy('status', bloc.statusCurl())"
              >
                {{ bloc.copiedKey() === 'status' ? 'Copied' : 'Copy' }}
              </button>
            </div>
            <pre><code>{{ bloc.statusCurl() }}</code></pre>
          </div>

          <div class="snippet">
            <div class="snippet-head">
              <strong>3. Prometheus scrape config (<code>/api/v1/monitoring/metrics</code>)</strong>
              <button
                type="button"
                class="btn ghost small"
                (click)="bloc.copy('prom', bloc.metricsSnippet())"
              >
                {{ bloc.copiedKey() === 'prom' ? 'Copied' : 'Copy' }}
              </button>
            </div>
            <pre><code>{{ bloc.metricsSnippet() }}</code></pre>
          </div>

          <div class="kv-grid">
            <div class="kv">
              <span class="kv-label">Live alerts SSE stream</span>
              <code>{{ bloc.alertsStreamUrl() }}</code>
            </div>
          </div>
        }
      </div>
    </section>

    @if (bloc.mcpVerticals().length) {
      <section class="panel">
        <h3>Per-vertical MCP endpoints</h3>
        <p class="hint">
          Dedicated Streamable HTTP MCP servers per vertical (composing analytics and
          <code>fbmcp-crud</code> tools), authenticated with the same Keycloak bearer token.
        </p>
        <div class="snippets">
          @for (v of bloc.mcpVerticals(); track v.preset) {
            <div class="snippet">
              <div class="snippet-head">
                <div>
                  <strong>{{ v.title }} MCP</strong>
                  <span class="role-chip">{{ v.endpoint }}</span>
                  @if (v.crudEnabled) {
                    <span class="pill ok">Analytics + CRUD</span>
                  }
                </div>
                <div class="copy-group">
                  <button
                    type="button"
                    class="btn ghost small"
                    (click)="bloc.copy('mcp-cfg-' + v.preset, v.configJson)"
                  >
                    {{ bloc.copiedKey() === 'mcp-cfg-' + v.preset ? 'Copied' : 'Copy config' }}
                  </button>
                  <button
                    type="button"
                    class="btn ghost small"
                    (click)="bloc.copy('mcp-curl-' + v.preset, v.initCurl)"
                  >
                    {{ bloc.copiedKey() === 'mcp-curl-' + v.preset ? 'Copied' : 'Copy curl' }}
                  </button>
                </div>
              </div>
              <pre><code>{{ v.configJson }}</code></pre>
            </div>
          }
        </div>
      </section>
    }
  `,
  styles: `
    .head {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      margin-bottom: 16px;
    }
    .head h2 {
      margin: 0 0 4px;
    }
    .sub,
    .hint {
      margin: 0 0 12px;
      color: var(--ink-soft);
      font-size: 0.92rem;
    }
    .panel {
      margin-bottom: 16px;
      padding: 16px 18px;
    }
    .panel h3 {
      margin: 0 0 6px;
      font-size: 1rem;
    }
    .table-wrap {
      overflow-x: auto;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.9rem;
    }
    th,
    td {
      text-align: left;
      padding: 8px 10px;
      border-bottom: 1px solid var(--line);
    }
    .pill {
      display: inline-block;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 0.78rem;
      font-weight: 600;
    }
    .pill.ok {
      background: color-mix(in srgb, var(--ok) 15%, transparent);
      color: var(--ok);
    }
    .pill.off {
      background: color-mix(in srgb, var(--ink-soft) 15%, transparent);
      color: var(--ink-soft);
    }
    .role-chip {
      display: inline-block;
      margin-right: 4px;
      padding: 1px 7px;
      border-radius: 6px;
      border: 1px solid var(--line);
      font-size: 0.78rem;
    }
    .snippets {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }
    .snippet-head {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      flex-wrap: wrap;
      margin-bottom: 6px;
      font-size: 0.88rem;
    }
    .copy-group {
      display: flex;
      gap: 6px;
    }
    pre {
      margin: 0;
      padding: 10px 12px;
      border-radius: 8px;
      background: var(--bg-soft, var(--bg));
      border: 1px solid var(--line);
      overflow-x: auto;
      font-size: 0.82rem;
      line-height: 1.45;
    }
    .kv-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(260px, 1fr));
      gap: 10px;
      margin-top: 4px;
    }
    .kv {
      padding: 10px 12px;
      border: 1px solid var(--line);
      border-radius: 8px;
      display: flex;
      flex-direction: column;
      gap: 4px;
    }
    .kv-label {
      font-size: 0.78rem;
      color: var(--ink-soft);
    }
    .empty {
      color: var(--ink-soft);
      font-size: 0.9rem;
    }
  `,
})
export class HeadlessSettings {
  protected readonly bloc = inject(HeadlessSettingsBloc);
}
