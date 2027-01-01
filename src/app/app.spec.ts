// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The app shell, drawn with its BLoC against fake stores.

import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { AssistService } from './ai/assist';
import { App } from './app';
import { AssignedStore } from './assigned/assigned-store';
import { AuthState } from './core/auth';
import { Session } from './core/session';
import { PORTAL_CONFIG, parseConfig } from './core/config';
import { Kiosk } from './core/kiosk';
import { ActiveRunsService } from './core/active-runs';
import { accessOf, Kind } from './testing/access';
import { ThemeService } from './core/theme';
import { UsageTracker } from './core/usage';
import { LicenseService } from './license/license.service';
import { SandboxService } from './sandbox/sandbox-service';
import { WorkspaceStore } from './workspaces/shared/workspace-store';

@Component({ template: '' })
class Blank {}

const startRuns = vi.fn();

interface Who {
  kind?: Kind;
  helps?: boolean;
  news?: number;
}

const store = ({ helps = false, news = 0 }: Who = {}) => ({
  provide: AssignedStore,
  useValue: { helps: signal(helps), unseen: signal(news) },
});

function shell(crudUrl: string, messagesUrl = '', who: Who = {}) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', component: Blank }]),
      {
        provide: PORTAL_CONFIG,
        useValue: parseConfig({
          crudUrl,
          messagesUrl,
          accountsUrl: crudUrl && '/gateway/accounts',
        }),
      },
      { provide: Kiosk, useValue: { active: signal(false) } },
      { provide: ThemeService, useValue: { choice: signal('system'), set: vi.fn() } },
      accessOf(who.kind ?? 'admin'),
      store(who),
      {
        provide: WorkspaceStore,
        useValue: {
          workspaces: signal([
            { slug: 'dubai', title: 'Dubai', preset: 'real-estate', workflows: [{}, {}] },
          ]),
        },
      },
      { provide: AssistService, useValue: { configured: false } },
      {
        provide: ActiveRunsService,
        useValue: { runs: signal([{ workflowId: 'sales' }]), watch: startRuns },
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
      { provide: Session, useValue: { signOutFailed: signal(false), textRefused: signal(false) } },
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
    const { fixture, el } = shell('/gateway/houses');
    await fixture.whenStable();
    expect(links(el)).toEqual([
      '/home',
      '/houses',
      '/calendar',
      '/financials',
      '/tasks',
      '/reviews',
    ]);
    expect(el.querySelector('.ingest')).toBeNull();
    expect(startRuns).not.toHaveBeenCalled();
    const market = el.querySelector<HTMLAnchorElement>('header a.market')!;
    expect(market.getAttribute('href')).toBe('/market');
    expect(market.classList).not.toContain('active');
    await TestBed.inject(Router).navigateByUrl('/w/dubai/map');
    await fixture.whenStable();
    expect(market.classList).toContain('active');
    expect(el.querySelector('header')!.textContent).not.toMatch(/workspace|workflow|ingestion/i);
  });

  it('has Messages only where guests write to the owner here', async () => {
    const names = async (messagesUrl: string) => {
      TestBed.resetTestingModule();
      const { fixture, el } = shell('/gateway/houses', messagesUrl);
      await fixture.whenStable();
      return links(el);
    };
    expect(await names('')).not.toContain('/messages');
    expect(await names('/gateway/messages')).toContain('/messages');
  });

  it('has My work for those who help, and nothing of an owner for those who only help', async () => {
    const both = shell('/gateway/houses', '', { kind: 'customer', helps: true, news: 2 });
    await both.fixture.whenStable();
    expect(links(both.el)).toContain('/tasks');
    expect(links(both.el).at(-1)).toBe('/assigned');
    expect(both.el.querySelector('.news')!.textContent).toBe('2');

    TestBed.resetTestingModule();
    const { fixture, el } = shell('/gateway/houses', '/gateway/messages', { kind: 'member' });
    await fixture.whenStable();
    expect(links(el)).toEqual(['/assigned', '/houses']);
    expect(el.querySelector('header a.market')).toBeNull();
    expect(el.querySelector('.news')).toBeNull();
  });

  it('stays as it was without own houses', async () => {
    const { fixture, el } = shell('');
    await fixture.whenStable();
    expect(links(el)).toEqual(['/home', '/dashboards', '/reports']);
    expect(el.querySelector('app-workspace-switcher')!.textContent).toContain('Workspaces');
  });
});

describe('app shell', () => {
  it('starts what runs with the app once signed in, opens and closes the account menu, and signs out', async () => {
    const started: string[] = [];
    const signOut = vi.fn(async () => true);
    const runs = signal<{ workflowId: string }[]>([]);
    const signedIn = signal(false);
    const theme = { choice: signal('system'), set: vi.fn() };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', component: Blank }]),
        { provide: PORTAL_CONFIG, useValue: parseConfig({}) },
        { provide: Kiosk, useValue: { active: signal(false) } },
        { provide: ThemeService, useValue: theme },
        accessOf('viewer'),
        store(),
        { provide: WorkspaceStore, useValue: { workspaces: signal([]) } },
        { provide: AssistService, useValue: { configured: false } },
        {
          provide: ActiveRunsService,
          useValue: { runs, watch: () => started.push('activeRuns') },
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
        {
          provide: Session,
          useValue: { signOut, signOutFailed: signal(false), textRefused: signal(false) },
        },
        { provide: AuthState, useValue: { signedIn } },
      ],
    });
    const fixture = TestBed.createComponent(App);
    const el = fixture.nativeElement as HTMLElement;
    await fixture.whenStable();
    // Signed out: the guard is on its way to the sign-in page, so no header and none of the app's own reads.
    expect(el.querySelector('header')).toBeNull();
    expect(started.filter((s) => s !== 'usage')).toEqual([]);

    signedIn.set(true);
    await fixture.whenStable();
    expect(started.sort()).toEqual(['activeRuns', 'sandbox', 'usage']);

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
    expect(signOut).toHaveBeenCalledOnce();
  });
});
