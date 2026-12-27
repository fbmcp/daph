// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource, signal } from '@angular/core';
import {
  buildMcpClientConfig,
  buildMcpEndpoint,
  buildMcpInitCurl,
  resolveMcpBase,
} from '../core/headless-snippets';
import { PORTAL_CONFIG } from '../core/config';
import { AssistRepository } from '../data/assist.repository';
import { ASSISTANT_PRESETS, type AssistantPreset } from '../data/models/assistant';
import { ServiceAccount, UsersRepository } from '../data/users.repository';

export interface VerticalMcpSnippet {
  preset: AssistantPreset;
  title: string;
  endpoint: string;
  mcpConnected: boolean;
  crudEnabled: boolean;
  canWrite: boolean;
  configJson: string;
  initCurl: string;
}

const VERTICAL_TITLES: Record<AssistantPreset, string> = {
  monitoring: 'Monitoring',
  schools: 'Schools',
  hotels: 'Hotels',
  financial: 'Financial',
  'real-estate': 'Real estate',
  general: 'General',
};

@Injectable()
export class HeadlessSettingsBloc {
  private readonly users = inject(UsersRepository);
  private readonly assist = inject(AssistRepository);
  private readonly config = inject(PORTAL_CONFIG);
  private readonly rev = signal(0);

  readonly copiedKey = signal<string | null>(null);

  private readonly accountsRes = resource({
    params: () => this.rev(),
    loader: () => this.users.serviceAccounts(),
  });

  private readonly infoRes = resource({
    params: () => (this.assist.configured ? this.rev() : undefined),
    loader: () => this.assist.info().catch(() => null),
  });

  readonly accounts = computed<ServiceAccount[]>(() => this.accountsRes.value() ?? []);
  readonly loading = computed(() => this.accountsRes.isLoading());
  readonly error = computed(() => this.accountsRes.error() != null);

  readonly apiBase = computed(() =>
    this.config.apiUrl
      ? this.config.apiUrl
      : (globalThis.location?.origin ?? 'https://api.example.com'),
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

  readonly alertsStreamUrl = computed(() => `${this.apiBase()}/api/v1/stream/alerts`);

  readonly mcpBase = computed(() =>
    resolveMcpBase(
      this.config.mcpUrl || this.infoRes.value()?.mcpBaseUrl || '',
      this.config.assistUrl,
      this.config.apiUrl,
    ),
  );

  readonly mcpVerticals = computed<VerticalMcpSnippet[]>(() => {
    const base = this.mcpBase();
    const reported = this.infoRes.value()?.assistants ?? [];
    if (reported.length > 0) {
      return reported.map((a) => {
        const endpoint = a.mcpEndpoint || buildMcpEndpoint(base, a.preset);
        return {
          preset: a.preset,
          title: a.title || VERTICAL_TITLES[a.preset],
          endpoint,
          mcpConnected: a.mcpConnected,
          crudEnabled: a.crudEnabled,
          canWrite: a.canWrite,
          configJson: buildMcpClientConfig(a.preset, endpoint),
          initCurl: buildMcpInitCurl(endpoint),
        };
      });
    }
    const defaults: AssistantPreset[] = ASSISTANT_PRESETS.filter(
      (p) => p === 'monitoring' || p === 'real-estate' || p === 'general',
    );
    return defaults.map((preset) => {
      const endpoint = buildMcpEndpoint(base, preset);
      const crudEnabled =
        (preset === 'monitoring' && this.config.incidentsUrl !== '') ||
        (preset === 'real-estate' && this.config.crudUrl !== '');
      return {
        preset,
        title: VERTICAL_TITLES[preset],
        endpoint,
        mcpConnected: true,
        crudEnabled,
        canWrite: crudEnabled,
        configJson: buildMcpClientConfig(preset, endpoint),
        initCurl: buildMcpInitCurl(endpoint),
      };
    });
  });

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
