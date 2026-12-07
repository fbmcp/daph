// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { InjectionToken } from '@angular/core';
import { BrandConfig, readBrand } from './brand';

/**
 * Settings read at startup from `config.json`, so one build serves every deployment.
 * fbmcp-c can serve the portal from the same origin (`apiUrl` empty) or from another one.
 */
export interface PortalConfig {
  /** fbmcp-c's base URL, without `/api/v1`. Empty: the same origin as the portal. */
  apiUrl: string;

  /**
   * fbmcp-assist's base URL (fbmcp-ai), the backend of AI mode. Empty: no AI mode. In mock mode, AI mode answers
   * from a scripted assistant in the browser.
   */
  assistUrl: string;

  /** Serve generated data from the browser instead of fbmcp-c. For development and demos only. */
  mock: boolean;

  /** Keycloak (OIDC). The portal is a public client using the authorization code flow with PKCE. */
  auth: {
    authority: string;
    clientId: string;
  };

  /** The customer's logo, accent color and fonts. Empty: daph's own look. See docs/features/branding.md. */
  brand: BrandConfig;
}

export const PORTAL_CONFIG = new InjectionToken<PortalConfig>('PORTAL_CONFIG');

export function parseConfig(c: Partial<PortalConfig>, allowMock = DAPH_ALLOW_MOCK): PortalConfig {
  if (!allowMock && c.mock === true) {
    throw new Error('config.json: mock mode is not enabled in this build.');
  }
  return {
    apiUrl: (c.apiUrl ?? '').replace(/\/+$/, ''),
    assistUrl: (c.assistUrl ?? '').replace(/\/+$/, ''),
    mock: allowMock && c.mock === true,
    auth: {
      authority: c.auth?.authority ?? '',
      clientId: c.auth?.clientId ?? 'fbmcp-portal',
    },
    brand: readBrand(c.brand),
  };
}

export async function loadConfig(): Promise<PortalConfig> {
  const response = await fetch('config.json', { cache: 'no-cache' });
  if (!response.ok) {
    throw new Error(`config.json: ${response.status}`);
  }
  const c = (await response.json()) as Partial<PortalConfig>;
  return parseConfig(c);
}
