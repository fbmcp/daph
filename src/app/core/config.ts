// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { InjectionToken } from '@angular/core';
import { BrandConfig, readBrand } from './brand';

/**
 * Settings read at startup, so one build serves every deployment.
 * fbmcp-c can serve the portal from the same origin (`apiUrl` empty) or from another one.
 */
export interface PortalConfig {
  /** fbmcp-c's base URL, without `/api/v1`. Empty: the same origin as the portal. */
  apiUrl: string;

  /**
   * fbmcp-assist's base URL (fbmcp-ai), the backend of AI mode. Empty: no AI mode.
   */
  assistUrl: string;

  /**
   * fbmcp-a's base URL: the signed-in user's roles and the users of the realm (sharing a dashboard). Empty value means
   * no address, which the role-gated screens show as a failed call.
   */
  authApiUrl: string;

  /**
   * fbmcp-crud's real-estate API: the signed-in user's own houses. With it, Home and the menu are about them. Empty: no
   * houses anywhere.
   */
  crudUrl: string;

  /**
   * fbmcp-crud's monitoring API: opt-in incident management and external bridges (Jira, webhooks, etc.). Empty: no
   * incident management UI anywhere in the portal.
   */
  incidentsUrl: string;

  /**
   * Public base URL for per-vertical MCP endpoints (`/mcp/<vertical>`), used in Settings > Headless access snippets.
   * Empty: falls back to `assistUrl` or the portal origin.
   */
  mcpUrl: string;

  /**
   * The users are strangers to each other (fbmcp-c's `Access:SeparateUsers`): nothing is shared between them, and the
   * settings pages about the installation are for its staff only. fbmcp-c refuses the calls; this hides what it refuses.
   */
  separateUsers: boolean;

  /** Keycloak (OIDC). The portal is a public client using the authorization code flow with PKCE. */
  auth: {
    authority: string;
    clientId: string;
  };

  /** The customer's logo, accent color and fonts. Empty: daph's own look. */
  brand: BrandConfig;
}

export const PORTAL_CONFIG = new InjectionToken<PortalConfig>('PORTAL_CONFIG');

export function parseConfig(c: Partial<PortalConfig>): PortalConfig {
  return {
    apiUrl: (c.apiUrl ?? '').replace(/\/+$/, ''),
    assistUrl: (c.assistUrl ?? '').replace(/\/+$/, ''),
    authApiUrl: (c.authApiUrl ?? '').replace(/\/+$/, ''),
    crudUrl: (c.crudUrl ?? '').replace(/\/+$/, ''),
    incidentsUrl: (c.incidentsUrl ?? '').replace(/\/+$/, ''),
    mcpUrl: (c.mcpUrl ?? '').replace(/\/+$/, ''),
    separateUsers: c.separateUsers === true,
    auth: {
      authority: c.auth?.authority ?? '',
      clientId: c.auth?.clientId ?? 'fbmcp-portal',
    },
    brand: readBrand(c.brand),
  };
}

/**
 * Whether this portal is for the user's own houses: Home, the menu and the search then lead with them, and the
 * dashboards over ingested data are a separate part, Market.
 */
export const ownHousesPortal = (c: PortalConfig): boolean => c.crudUrl !== '';

export async function loadConfig(): Promise<PortalConfig> {
  const response = await fetch('config.json', { cache: 'no-cache' });
  if (!response.ok) {
    throw new Error(`config.json: ${response.status}`);
  }
  const c = (await response.json()) as Partial<PortalConfig>;
  return parseConfig(c);
}
