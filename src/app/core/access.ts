// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, Injector, resource } from '@angular/core';
import { ActivatedRouteSnapshot, CanActivateChildFn, CanActivateFn, Router } from '@angular/router';
import type { Permission } from '../data/models/session';
import { SessionRepository } from '../data/session.repository';
import { AuthState } from './auth';
import { PORTAL_CONFIG, sharedHouses } from './config';
import { waitingInvitation } from './invitation';
import { Session } from './session';

/**
 * What each page of the administration area asks for. Its guard, its menu, the command bar and every link to it read
 * this list. A page that is not in it opens for nobody.
 */
const ADMINISTRATION: Readonly<Record<string, Permission>> = {
  workflows: 'workflows.manage',
  groups: 'workflows.manage',
  sandbox: 'workflows.manage',
  hygiene: 'hygiene.manage',
  detection: 'detection.manage',
  alerting: 'alerting.manage',
  incidents: 'alerting.manage',
  reports: 'reports.schedule',
  agents: 'agents.manage',
  licenses: 'licenses.manage',
  headless: 'users.manage',
  recoveries: 'users.manage',
  departures: 'users.manage',
  'ai-model': 'ai.manage',
  'ai-prompts': 'ai.manage',
  'guest-ai': 'ai.manage',
  activity: 'audit.read',
  audit: 'audit.read',
  usage: 'usage.read',
};

/** The pages about the user's own houses, and those about the market. Adding a first house is open to everyone. */
const OWN_AND_MARKET: readonly string[] = [
  'calendar',
  'financials',
  'tasks',
  'reviews',
  'messages',
  'market',
  'dashboards',
  'reports',
  'w',
];

/** A route's path, or a link as Angular's `routerLink` takes it. */
export type PagePath = string | readonly unknown[];

/** What the page at `path` asks for: null when every signed-in user may open it, undefined when nobody may. */
export function pagePermission(path: PagePath): Permission | null | undefined {
  const whole = typeof path === 'string' ? path : path.join('/');
  const [area, page, view] = whole.split(/[?#]/)[0]!.split('/').filter(Boolean);
  if (area === 'runs' || (area === 'w' && (view === 'alerts' || view === 'incidents')))
    return 'operations.read';
  // Someone who only helps with the houses of others has none of this.
  if (OWN_AND_MARKET.includes(area!)) return 'data.read';
  if (area === 'settings' && (page === 'people' || page === 'support')) return 'records.share';
  if (area === 'settings' && page === 'support-desk') return 'support.use';
  if (area !== 'administration') return null;
  return page === undefined ? 'administration.use' : ADMINISTRATION[page];
}

/**
 * What the signed-in user may do, as fbmcp-a answered it. This is the only place in the portal that knows it: pages ask
 * for a permission and never for a role. The services check every call themselves; this only hides what they would refuse.
 */
@Injectable({ providedIn: 'root' })
export class Access {
  private readonly session = inject(SessionRepository);
  private readonly injector = inject(Injector);
  private readonly auth = inject(AuthState);
  private readonly me = resource({
    params: () => this.auth.signedIn() || undefined,
    loader: () => this.session.me(),
  });
  private readonly permissions = computed(
    () => new Set<string>(this.me.hasValue() ? this.me.value().permissions : []),
  );

  readonly userName = computed(() => (this.me.hasValue() ? this.me.value().userName : null));

  /** Whether the user has the permission. False until the answer came. */
  may(permission: Permission): boolean {
    return this.permissions().has(permission);
  }

  /** Whether the user may open the page at `path`, so nothing links to a page that sends them away. */
  opens(path: PagePath): boolean {
    const permission = pagePermission(path);
    return permission === null || (permission !== undefined && this.may(permission));
  }

  /** Asks again what the user may do, after something they did gave them more rights. */
  async renew(): Promise<void> {
    await this.injector.get(Session).refresh();
    this.session.forget();
    this.me.reload();
  }

  /** The same as `may`, for a guard: waits for the answer, and is false when it does not come. */
  async allows(permission: Permission): Promise<boolean> {
    try {
      return (await this.session.me()).permissions.includes(permission);
    } catch {
      return false;
    }
  }
}

async function orHome(allowed: (access: Access) => Promise<boolean>) {
  const router = inject(Router);
  return (await allowed(inject(Access))) || router.createUrlTree(['/home']);
}

/** Opens the page only for users with `permission`; everyone else goes home. */
export const needs =
  (permission: Permission): CanActivateFn =>
  () =>
    orHome((access) => access.allows(permission));

/**
 * Home is about the user's own houses. Someone who only helps with the houses of others has their work instead, and an
 * invitation that waits comes before both.
 */
export const ownHome: CanActivateFn = async () => {
  const router = inject(Router);
  const access = inject(Access);
  if (!sharedHouses(inject(PORTAL_CONFIG))) return true;
  if (waitingInvitation()) return router.createUrlTree(['/invitation']);
  return (await access.allows('records.use')) && !(await access.allows('data.read'))
    ? router.createUrlTree(['/assigned'])
    : true;
};

/** Every page of the administration area: its own permission decides, and a page without one stays closed. */
export const administrationPage: CanActivateChildFn = (route: ActivatedRouteSnapshot) =>
  orHome(async (access) => {
    const permission = pagePermission(['administration', route.routeConfig?.path ?? '']);
    return !!permission && access.allows(permission);
  });
