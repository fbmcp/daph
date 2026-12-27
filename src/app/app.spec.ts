// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The app shell, drawn with its BLoC against fake stores.

import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { OidcSecurityService } from 'angular-auth-oidc-client';
import { describe, expect, it, vi } from 'vitest';
import { AssistService } from './ai/assist';
import { App } from './app';
import { AuthState } from './core/auth';
import { PORTAL_CONFIG, parseConfig } from './core/config';
import { Kiosk } from './core/kiosk';
import { ActiveRunsService } from './core/active-runs';
import { LiveService } from './core/live';
import { Me } from './core/me';
import { ThemeService } from './core/theme';
import { UsageTracker } from './core/usage';
import { LicenseService } from './license/license.service';
import { SandboxService } from './sandbox/sandbox-service';
import { WorkspaceStore } from './workspaces/shared/workspace-store';

@Component({ template: '' })
class Blank {}

function shell(crudUrl: string, asks = false) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', component: Blank }]),
      { provide: PORTAL_CONFIG, useValue: parseConfig({ crudUrl }) },
      { provide: Kiosk, useValue: { active: signal(false) } },
      { provide: ThemeService, useValue: { choice: signal('system'), set: vi.fn() } },
      {
        provide: Me,
        useValue: {
          known: signal(true),
          userName: signal('ada.lovelace'),
          isAdmin: signal(true),
          canChangeWorkflows: signal(true),
        },
      },
      {
        provide: WorkspaceStore,
        useValue: {
          workspaces: signal([
            { slug: 'dubai', title: 'Dubai', preset: 'real-estate', workflows: [{}, {}] },
          ]),
        },
      },
      {
        provide: AssistService,
        useValue: {
          available: signal(asks),
          houses: signal(asks),
          configured: asks,
          check: async () => {},
        },
      },
      { provide: LiveService, useValue: { start: () => {} } },
      {
        provide: ActiveRunsService,
        useValue: { runs: signal([{ workflowId: 'sales' }]), start: () => {} },
      },
      { provide: SandboxService, useValue: { check: async () => {}, visible: signal(false) } },
      { provide: UsageTracker, useValue: { start: () => {} } },
      {
        provide: LicenseService,
        useValue: {
          daph: signal(null),
          server: signal(null),
          ensureDaph: async () => {},
          loadServer: async () => {},
        },
      },
      { provide: OidcSecurityService, useValue: {} },
      { provide: AuthState, useValue: { signedIn: signal(true) } },
    ],
  });
  const fixture = TestBed.createComponent(App);
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

describe('the menu', () => {
  const links = (el: HTMLElement) =>
    [...el.querySelectorAll('header nav a')].map((a) => a.getAttribute('href'));

  it('is about the houses, with the market apart and no word on how data gets in', async () => {
    const { fixture, el } = shell('https://houses.test');
    await fixture.whenStable();
    expect(links(el)).toEqual(['/home', '/houses', '/calendar', '/money', '/tasks', '/reviews']);
    expect(el.querySelector('.ingest')).toBeNull();
    const market = el.querySelector<HTMLAnchorElement>('header a.market')!;
    expect(market.getAttribute('href')).toBe('/market');
    expect(market.classList).not.toContain('active');
    await TestBed.inject(Router).navigateByUrl('/w/dubai/map');
    await fixture.whenStable();
    expect(market.classList).toContain('active');
    expect(el.querySelector('header')!.textContent).not.toMatch(/workspace|workflow|ingestion/i);
  });

  it('stays as it was without own houses', async () => {
    const { fixture, el } = shell('');
    await fixture.whenStable();
    expect(links(el)).toEqual(['/home', '/dashboards', '/reports']);
    expect(el.querySelector('app-workspace-switcher')!.textContent).toContain('Workspaces');
  });
});

describe('Ask', () => {
  const button = (el: HTMLElement) => el.querySelector<HTMLButtonElement>('header .ask');

  it('is on the pages of the houses, and the market keeps its own', async () => {
    const { fixture, el } = shell('https://houses.test', true);
    await TestBed.inject(Router).navigateByUrl('/money');
    await fixture.whenStable();
    expect(button(el)!.getAttribute('aria-pressed')).toBe('false');
    for (const url of ['/w/dubai', '/dashboards', '/settings']) {
      await TestBed.inject(Router).navigateByUrl(url);
      await fixture.whenStable();
      expect(button(el)).toBeNull();
    }
  });

  it('is not there while the assistant is off, or without own houses', async () => {
    const off = shell('https://houses.test');
    await off.fixture.whenStable();
    expect(button(off.el)).toBeNull();
    TestBed.resetTestingModule();
    const other = shell('', true);
    await other.fixture.whenStable();
    expect(button(other.el)).toBeNull();
  });
});

describe('app shell', () => {
  it('starts what runs with the app once signed in, opens and closes the account menu, and signs out', async () => {
    const started: string[] = [];
    const logoff = vi.fn(() => ({ subscribe() {} }));
    const runs = signal<{ workflowId: string }[]>([]);
    const signedIn = signal(false);
    const theme = { choice: signal('system'), set: vi.fn() };
    sessionStorage.setItem('daph.chat', 'kept');
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', component: Blank }]),
        { provide: PORTAL_CONFIG, useValue: parseConfig({}) },
        { provide: Kiosk, useValue: { active: signal(false) } },
        { provide: ThemeService, useValue: theme },
        {
          provide: Me,
          useValue: {
            known: signal(true),
            userName: signal('ada.lovelace'),
            isAdmin: signal(false),
            canChangeWorkflows: signal(false),
          },
        },
        { provide: WorkspaceStore, useValue: { workspaces: signal([]) } },
        {
          provide: AssistService,
          useValue: {
            available: signal(false),
            houses: signal(false),
            configured: false,
            check: async () => started.push('assist'),
          },
        },
        { provide: LiveService, useValue: { start: () => started.push('live') } },
        {
          provide: ActiveRunsService,
          useValue: { runs, start: () => started.push('activeRuns') },
        },
        { provide: SandboxService, useValue: { check: async () => started.push('sandbox') } },
        { provide: UsageTracker, useValue: { start: () => started.push('usage') } },
        {
          provide: LicenseService,
          useValue: {
            daph: signal(null),
            server: signal(null),
            ensureDaph: async () => {},
            loadServer: async () => {},
          },
        },
        { provide: OidcSecurityService, useValue: { logoff } },
        { provide: AuthState, useValue: { signedIn } },
      ],
    });
    const fixture = TestBed.createComponent(App);
    const el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
    // Signed out: the guard is on its way to Keycloak, so no header and none of the app's own reads.
    expect(el.querySelector('header')).toBeNull();
    expect(started.filter((s) => s !== 'usage')).toEqual([]);

    signedIn.set(true);
    await fixture.whenStable();
    expect(started.sort()).toEqual(['activeRuns', 'assist', 'live', 'sandbox', 'usage']);

    expect(el.querySelector('.ingest')).toBeNull();
    runs.set([{ workflowId: 'errors' }]);
    await fixture.whenStable();
    expect(el.querySelector('.ingest')!.getAttribute('title')).toBe('Ingestion is running: errors');

    const account = () => el.querySelector<HTMLButtonElement>('button.user')!;
    expect(account().textContent!.trim()).toBe('AL');
    account().click();
    await fixture.whenStable();
    expect(el.querySelector('.menu')).not.toBeNull();

    await TestBed.inject(Router).navigateByUrl('/w/atm');
    await fixture.whenStable();
    document.body.click();
    await fixture.whenStable();
    expect(el.querySelector('.menu')).toBeNull();

    account().click();
    await fixture.whenStable();
    const menuButton = (text: string) =>
      [...el.querySelectorAll<HTMLButtonElement>('.menu button')].find(
        (b) => b.textContent!.trim() === text,
      )!;
    menuButton('Dark').click();
    expect(theme.set).toHaveBeenCalledWith('dark');
    menuButton('Sign out').click();
    expect(logoff).toHaveBeenCalledOnce();
    expect(sessionStorage.getItem('daph.chat')).toBeNull();
  });
});
