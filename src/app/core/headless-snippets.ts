// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

/** Pure helpers for generating headless API / curl / MCP snippets from current portal views. */

export function resolveApiBase(apiUrl: string): string {
  const trimmed = apiUrl.replace(/\/+$/, '');
  if (trimmed) return trimmed;
  return globalThis.location?.origin ?? 'https://api.example.com';
}

export interface AlertsSnippetParams {
  workspace: string;
  state?: string;
  severity?: string;
  q?: string;
}

export function buildAlertsCurl(apiUrl: string, params: AlertsSnippetParams): string {
  const qs = new URLSearchParams();
  if (params.workspace) qs.set('workspace', params.workspace);
  if (params.state) qs.set('state', params.state);
  if (params.severity) qs.set('severity', params.severity);
  if (params.q?.trim()) qs.set('q', params.q.trim());
  const url = `${resolveApiBase(apiUrl)}/api/v1/alerts${qs.size > 0 ? `?${qs.toString()}` : ''}`;
  return `curl -s "${url}" \\\n  -H "Authorization: Bearer $ACCESS_TOKEN"`;
}

export function buildMonitoringStatusCurl(apiUrl: string, workspace: string): string {
  const url = `${resolveApiBase(apiUrl)}/api/v1/monitoring/${encodeURIComponent(workspace)}/status`;
  return `curl -s "${url}" \\\n  -H "Authorization: Bearer $ACCESS_TOKEN"`;
}

export function buildQueryCurl(apiUrl: string, body: Record<string, unknown>): string {
  const url = `${resolveApiBase(apiUrl)}/api/v1/query`;
  const payload = JSON.stringify(body, null, 2).replace(/'/g, "'\\''");
  return (
    `curl -s -X POST "${url}" \\\n` +
    `  -H "Authorization: Bearer $ACCESS_TOKEN" \\\n` +
    `  -H "Content-Type: application/json" \\\n` +
    `  -d '${payload}'`
  );
}
