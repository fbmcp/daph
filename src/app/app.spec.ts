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
