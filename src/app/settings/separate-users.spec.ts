// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, Routes } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { routes } from '../app.routes';
import { settingsPage, staffOnly } from '../core/auth';
import { parseConfig, PORTAL_CONFIG } from '../core/config';
import { wordsOf } from '../core/words';
import { SessionRepository } from '../data/session.repository';
import { settingsGroups } from './settings-menu';

@Component({ template: '' })
class Blank {}

const settings = routes.find((r) => r.path === 'settings')!;
const pages = settings.children!.filter((c) => c.path).map((c) => c.path!);

/** The settings routes as they are, with empty pages and without their own guards. */
async function landing(path: string, role: string, separateUsers: boolean): Promise<string> {
  TestBed.resetTestingModule();
  const children: Routes = settings.children!.map((c) =>
    c.path ? { path: c.path, component: Blank } : c,
  );
  TestBed.configureTestingModule({
    providers: [
      provideRouter([
        { path: 'home', component: Blank },
        { path: 'settings', canActivateChild: settings.canActivateChild, children },
      ]),
      { provide: PORTAL_CONFIG, useValue: parseConfig({ separateUsers }) },
      { provide: SessionRepository, useValue: { roles: async () => [role] } },
    ],
  });
  const router = TestBed.inject(Router);
  await router.navigateByUrl(path);
  return router.url;
}

describe('separate users', () => {
  it('guards the settings', () => expect(settings.canActivateChild).toEqual([settingsPage]));

  it('opens only their own settings for a customer', async () => {
    for (const page of pages) {
      const url = '/settings/' + page.replace(/:\w+/, 'x');
      const own = page === 'appearance';
      expect(await landing(url, 'viewer', true), page).toBe(own ? url : '/home');
    }
    expect(await landing('/settings', 'viewer', true)).toBe('/settings/appearance');
  });

  it('opens them for staff, and for everyone where users work together', async () => {
    expect(await landing('/settings/activity', 'operator', true)).toBe('/settings/activity');
    expect(await landing('/settings/activity', 'viewer', false)).toBe('/settings/activity');
    expect(await landing('/settings', 'viewer', false)).toBe('/settings/workflows');
  });

  it('keeps the alert and incident pages for staff', () => {
    const paths = routes.filter((r) => /\/(alerts|incidents)/.test(r.path ?? ''));
    expect(paths).toHaveLength(4);
    for (const r of paths) expect(r.canActivate).toContain(staffOnly);
  });

  it('lists only their own settings in the menu', () => {
    const access = { sandbox: false, admin: false, ai: true, ownHouses: false, operator: false };
    const words = wordsOf(false);
    expect(settingsGroups({ ...access, separateUsers: true }, words)).toEqual([
      { title: 'My settings', links: [{ path: 'appearance', label: 'Appearance' }] },
    ]);
    expect(
      settingsGroups({ ...access, operator: true, separateUsers: true }, words).length,
    ).toBeGreaterThan(3);
  });
});
