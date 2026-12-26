// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource, signal } from '@angular/core';
import { PORTAL_CONFIG } from '../core/config';
import { ServiceAccount, UsersRepository } from '../data/users.repository';

@Injectable()
export class HeadlessSettingsBloc {
  private readonly users = inject(UsersRepository);
  private readonly config = inject(PORTAL_CONFIG);
  private readonly rev = signal(0);

  readonly copiedKey = signal<string | null>(null);

  private readonly accountsRes = resource({
    params: () => this.rev(),
    loader: () => this.users.serviceAccounts(),
  });

  readonly accounts = computed<ServiceAccount[]>(() => this.accountsRes.value() ?? []);
  readonly loading = computed(() => this.accountsRes.isLoading());
  readonly error = computed(() => this.accountsRes.error() != null);

  readonly apiBase = computed(() =>
    this.config.apiUrl ? this.config.apiUrl : (globalThis.location?.origin ?? 'https://api.example.com'),
  );
  readonly tokenEndpoint = computed(() =>
    this.config.auth.authority
      ? `${this.config.auth.authority.replace(/\/+$/, '')}/protocol/openid-connect/token`
      : 'https://keycloak.example.com/realms/fbmcp/protocol/openid-connect/token',
  );

  readonly tokenCurl = computed(
    () =>
      `curl -s -X POST "${this.tokenEndpoint()}" \\\n` +
      `  -d "grant_type=client_credentials" \\\n` +
      `  -d "client_id=fbmcp-headless" \\\n` +
      `  -d "client_secret=$FBMCP_HEADLESS_CLIENT_SECRET"`,
  );

  readonly statusCurl = computed(
    () =>
      `curl -s "${this.apiBase()}/api/v1/monitoring/status" \\\n` +
      `  -H "Authorization: Bearer $ACCESS_TOKEN"`,
  );

  readonly metricsSnippet = computed(
    () =>
      `scrape_configs:\n` +
      `  - job_name: fbmcp-monitoring\n` +
      `    metrics_path: /api/v1/monitoring/metrics\n` +
      `    static_configs:\n` +
      `      - targets: ['${this.apiBase().replace(/^https?:\/\//, '')}']\n` +
      `    authorization:\n` +
      `      credentials_file: /run/secrets/fbmcp_bearer_token`,
  );

  readonly otlpEndpoint = computed(() => `${this.apiBase()}/api/v1/traces/otlp?workspace=monitoring`);
  readonly alertsStreamUrl = computed(() => `${this.apiBase()}/api/v1/stream/alerts`);

  refresh(): void {
    this.rev.update((v) => v + 1);
  }

  async copy(key: string, text: string): Promise<void> {
    try {
      await navigator.clipboard?.writeText(text);
      this.copiedKey.set(key);
      setTimeout(() => {
        if (this.copiedKey() === key) this.copiedKey.set(null);
      }, 2000);
    } catch {
      this.copiedKey.set(null);
    }
  }
}
