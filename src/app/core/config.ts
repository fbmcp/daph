// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { InjectionToken } from '@angular/core';
import { BrandConfig, readBrand } from './brand';

/**
 * Settings read at startup, so one build serves every deployment. The services are all behind the gateway, on the portal's
 * own address, so theirs are paths like `/gateway/houses`.
 */
export interface PortalConfig {
  /** fbmcp-c, without `/api/v1`. */
  apiUrl: string;

  /** fbmcp-assist, the backend of AI mode. Empty: no AI mode. */
  assistUrl: string;

  /** fbmcp-a: the signed-in user's roles and the users of the realm (sharing a dashboard). */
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
   * fbmcp-messages: what guests write on the booking platforms, and the owner's answers. It needs `crudUrl`. Empty: no
   * messages anywhere.
   */
  messagesUrl: string;

  /**
   * fbmcp-accounts: visitors make an account of their own, and admins help users who lost their second step. Empty: an
   * admin makes every user.
   */
  accountsUrl: string;

  /**
   * fbmcp-c's public address for programs with a token of their own, shown in ready-to-copy commands. Empty: programs have
   * no address here, and no command is shown.
   */
  publicApiUrl: string;

  /**
   * Public base URL for per-vertical MCP endpoints (`/mcp/<vertical>`), used in Administration > Headless access snippets.
   * Empty: the MCP servers have no public address.
   */
  mcpUrl: string;

  /** The realm at the sign-in server, whose own page changes a name, a password or a second step. Empty: no link to it. */
  signInUrl: string;

  /**
   * The users are strangers to each other (fbmcp-c's `Access:SeparateUsers`): nothing is shared between them, so there
   * are no Share buttons. What each user may open is not decided here: see `Access`.
   */
  separateUsers: boolean;

  /** The customer's logo, accent color and fonts. Empty: daph's own look. */
  brand: BrandConfig;
}

export const PORTAL_CONFIG = new InjectionToken<PortalConfig>('PORTAL_CONFIG');

const trimmed = (address: string | undefined): string => (address ?? '').replace(/\/+$/, '');

/** A service's path at the gateway. Any other address would get neither the session nor a signature. */
function service(path: string | undefined): string {
  const p = trimmed(path);
  if (p && !/^\/gateway\/[a-z]+$/.test(p))
    throw new Error(`config.json: ${p} is not a path of the gateway, for example /gateway/core.`);
  return p;
}

export function parseConfig(c: Partial<PortalConfig>): PortalConfig {
  return {
    apiUrl: service(c.apiUrl || '/gateway/core'),
    assistUrl: service(c.assistUrl),
    authApiUrl: service(c.authApiUrl || '/gateway/auth'),
    crudUrl: service(c.crudUrl),
    incidentsUrl: service(c.incidentsUrl),
    messagesUrl: service(c.messagesUrl),
    accountsUrl: service(c.accountsUrl),
    publicApiUrl: trimmed(c.publicApiUrl),
    mcpUrl: trimmed(c.mcpUrl),
    signInUrl: trimmed(c.signInUrl),
    separateUsers: c.separateUsers === true,
    brand: readBrand(c.brand),
  };
}

/**
 * Whether this portal is for the user's own houses: Home, the menu and the search then lead with them, and the
 * dashboards over ingested data are a separate part, Market.
 */
export const ownHousesPortal = (c: PortalConfig): boolean => c.crudUrl !== '';

/**
 * Whether owners can ask others to help with their houses. The invitation is an email, and whoever gets it may need an
 * account first, so it takes fbmcp-accounts.
 */
export const sharedHouses = (c: PortalConfig): boolean =>
  ownHousesPortal(c) && c.accountsUrl !== '';

/** Whether the owner reads and answers guests' messages here. */
export const guestMessages = (c: PortalConfig): boolean =>
  ownHousesPortal(c) && c.messagesUrl !== '';

export async function loadConfig(): Promise<PortalConfig> {
  const response = await fetch('config.json', { cache: 'no-cache' });
  if (!response.ok) {
    throw new Error(`config.json: ${response.status}`);
  }
  const c = (await response.json()) as Partial<PortalConfig>;
  return parseConfig(c);
}
