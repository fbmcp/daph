// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, Routes } from '@angular/router';
import { beforeEach, describe, expect, it } from 'vitest';
import { routes } from '../app.routes';
import { SessionRepository } from '../data/session.repository';
import { Kind, PERMISSIONS } from '../testing/access';
import { Access, administrationPage, ownHome, pagePermission } from './access';
import { AuthState } from './auth';
import { parseConfig, PORTAL_CONFIG, PortalConfig } from './config';
import { forgetInvitation, keepInvitation } from './invitation';

@Component({ template: '' })
class Blank {}

const area = (path: string) => routes.find((r) => r.path === path)!;
const pages = (path: string) =>
  area(path)
    .children!.filter((c) => c.path)
    .map((c) => c.path!);

/** The guards of a route that are about who the user is. Those about signing in and licences are tested elsewhere. */
const own = (r: Routes[number]) =>
  (r.canActivate ?? []).filter(
    (g) => String(g).includes('allows') || String(g).includes('orHome') || g === ownHome,
  );

/** An installation that has everything. */
const ALL = {
  crudUrl: '/gateway/houses',
  accountsUrl: '/gateway/accounts',
  messagesUrl: '/gateway/messages',
};

function as(kind: Kind | 'unknown', config: Partial<PortalConfig> = ALL): Router {
  TestBed.resetTestingModule();
  const blank = (list: Routes): Routes =>
    list
      .filter((r) => r.path !== '**')
      .map((r) =>
        r.redirectTo !== undefined
          ? r
          : {
              path: r.path,
              canMatch: r.canMatch,
              canActivate: own(r),
              canActivateChild: r.canActivateChild,
              ...(r.children ? { children: blank(r.children) } : { component: Blank }),
            },
      );
  TestBed.configureTestingModule({
    providers: [
      provideRouter(blank(routes)),
      { provide: PORTAL_CONFIG, useValue: parseConfig(config) },
      { provide: AuthState, useValue: { signedIn: signal(true) } },
      {
        provide: SessionRepository,
        useValue: {
          me: async () => {
            if (kind === 'unknown') throw new Error('fbmcp-a does not answer');
            return { userId: 'u', userName: 'ada', roles: [], permissions: PERMISSIONS[kind] };
          },
        },
      },
    ],
  });
  return TestBed.inject(Router);
}

async function landing(
  kind: Kind | 'unknown',
  url: string,
  config: Partial<PortalConfig> = ALL,
): Promise<string> {
  const router = as(kind, config);
  await router.navigateByUrl(url);
  return router.url;
}

describe('who opens which page', () => {
  beforeEach(() => TestBed.resetTestingModule());

  it('gives every administration page a permission', () => {
    expect(area('administration').canActivateChild).toEqual([administrationPage]);
    expect(pages('administration').length).toBeGreaterThan(15);
    for (const p of pages('administration'))
      expect(pagePermission('/administration/' + p), p).toBeTruthy();
    expect(pagePermission('/administration/something-new')).toBeUndefined();
  });

  it.each(['none', 'customer', 'viewer', 'operator', 'unknown'] as const)(
    'keeps the administration closed for: %s',
    async (kind) => {
      for (const p of ['', ...pages('administration').map((p) => '/' + p)]) {
        const url = '/administration' + p.replace(/:\w+/, 'x');
        expect(await landing(kind, url), url).toBe('/home');
      }
    },
  );

  it('opens every administration page for an admin', async () => {
    for (const p of pages('administration')) {
      const url = '/administration/' + p.replace(/:\w+/, 'x');
      expect(await landing('admin', url)).toBe(url);
    }
    expect(await landing('admin', '/administration')).toBe('/administration/workflows');
  });

  it('opens the runs, alerts and incidents for the staff and not for customers', async () => {
    const work = [
      '/runs',
      '/runs/w1',
      '/w/atm/alerts',
      '/w/atm/alerts/a1',
      '/w/atm/incidents',
      '/w/atm/incidents/i1',
    ];
    for (const url of work) {
      for (const kind of ['viewer', 'operator', 'admin'] as const)
        expect(await landing(kind, url), kind + ' ' + url).toBe(url);
      for (const kind of ['none', 'customer', 'unknown'] as const)
        expect(await landing(kind, url), kind + ' ' + url).toBe('/home');
    }
  });

  it('gives someone who only helps their work, and nothing about the market or houses of their own', async () => {
    const owners = [
      '/calendar',
      '/financials',
      '/tasks',
      '/reviews',
      '/market',
      '/dashboards',
      '/dashboards/d1',
      '/reports',
      '/reports/r1',
      '/w/dubai',
      '/w/dubai/homes',
      '/w/dubai/map',
      '/runs',
      '/settings/people',
      '/administration',
    ];
    for (const url of ['/home', ...owners])
      expect(await landing('member', url), url).toBe('/assigned');
    for (const url of ['/assigned', '/houses', '/settings/account'])
      expect(await landing('member', url), url).toBe(url);
    for (const url of ['/home', '/assigned', '/tasks', '/settings/people'])
      expect(await landing('customer', url), url).toBe(url);
    expect(await landing('unknown', '/home')).toBe('/home');
    // Without accounts nobody can be invited, so there is no such page, and nobody is sent to it.
    const alone = { crudUrl: '/gateway/houses' };
    await expect(landing('member', '/assigned', alone)).rejects.toThrow('Cannot match');
    expect(await landing('member', '/home', alone)).toBe('/home');
  });

  it('shows an invitation that waits before Home', async () => {
    keepInvitation('secret');
    expect(await landing('customer', '/home')).toBe('/invitation');
    expect(await landing('member', '/tasks')).toBe('/invitation');
    expect(await landing('customer', '/tasks')).toBe('/tasks');
    forgetInvitation();
    expect(await landing('customer', '/home')).toBe('/home');
  });

  it('opens their own settings for everyone', async () => {
    for (const kind of ['none', 'customer', 'viewer', 'operator', 'admin'] as const) {
      expect(await landing(kind, '/settings')).toBe('/settings/account');
      expect(await landing(kind, '/settings/appearance')).toBe('/settings/appearance');
    }
  });

  it('knows nothing until fbmcp-a answers, then what it answered', async () => {
    as('operator');
    const access = TestBed.inject(Access);
    expect(access.may('operations.manage')).toBe(false);
    TestBed.tick();
    await new Promise((done) => setTimeout(done));
    expect(access.userName()).toBe('ada');
    expect(access.may('operations.manage')).toBe(true);
    expect(access.may('workflows.manage')).toBe(false);
    expect(access.opens(['/runs', 'w1'])).toBe(true);
    expect(access.opens(['/administration/workflows', 'x'])).toBe(false);
    expect(access.opens('/dashboards?x=1')).toBe(true);
    expect(access.opens(['/w', 'atm', 'alerts'])).toBe(true);
    as('customer');
    TestBed.inject(Access);
    TestBed.tick();
    await new Promise((done) => setTimeout(done));
    expect(await TestBed.inject(Access).allows('operations.read')).toBe(false);
    expect(TestBed.inject(Access).opens(['/w', 'atm', 'incidents'])).toBe(false);
    expect(TestBed.inject(Access).opens(['/w', 'atm'])).toBe(true);
  });
});
