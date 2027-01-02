// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { AssistService } from '../ai/assist';
import { parseConfig, PORTAL_CONFIG } from '../core/config';
import { Session } from '../core/session';
import { SignInsRepository } from '../data/sign-ins.repository';
import { pagePermission } from '../core/access';
import { wordsOf } from '../core/words';
import { SandboxService } from '../sandbox/sandbox-service';
import { accessOf, Kind, PERMISSIONS } from '../testing/access';
import { AccountSettings } from './account';
import { AdministrationAccess, administrationGroups } from './settings-menu';
import { SettingsPage } from './settings-page';

const menu = (kind: Kind, a: Partial<AdministrationAccess> = {}, ownHouses = false) =>
  administrationGroups(
    {
      opens: (path) => {
        const p = pagePermission(path);
        return !!p && (PERMISSIONS[kind] as string[]).includes(p);
      },
      sandbox: true,
      ai: true,
      guests: true,
      incidents: true,
      accounts: true,
      ...a,
    },
    wordsOf(ownHouses),
  );
const paths = (...a: Parameters<typeof menu>) =>
  menu(...a).flatMap((g) => g.links.map((l) => l.path));

const seen = new Date().toISOString();
const SIGN_INS = [
  { id: 'a', browser: 'Safari, Mac', signedInAt: seen, lastSeenAt: seen, current: true },
  { id: 'b', browser: 'Chrome, Android', signedInAt: seen, lastSeenAt: seen, current: false },
];

function open(kind: Kind, area: 'settings' | 'administration', houses = false) {
  const signOut = vi.fn(async () => true);
  const end = vi.fn(async () => {});
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      accessOf(kind),
      { provide: AssistService, useValue: { configured: true } },
      { provide: SandboxService, useValue: { visible: signal(true) } },
      { provide: Session, useValue: { signOut, signOutFailed: signal(false) } },
      { provide: SignInsRepository, useValue: { list: async () => SIGN_INS, end } },
      {
        provide: PORTAL_CONFIG,
        useValue: parseConfig({
          signInUrl: 'https://id.test/realms/x/',
          ...(houses ? { crudUrl: '/gateway/houses', accountsUrl: '/gateway/accounts' } : {}),
        }),
      },
    ],
  });
  const fixture = TestBed.createComponent(SettingsPage);
  fixture.componentRef.setInput('area', area);
  fixture.detectChanges();
  return { el: fixture.nativeElement as HTMLElement, signOut, end };
}

describe('the administration menu', () => {
  it('has every page once for an admin, and none for anybody else', () => {
    expect(menu('admin').map((g) => g.title)).toEqual([
      'Data',
      'Detection',
      'Reports',
      'Fleet',
      'Users',
      'AI',
      'Oversight',
    ]);
    const all = paths('admin');
    expect(new Set(all).size).toBe(all.length);
    for (const kind of ['none', 'customer', 'viewer', 'operator'] as const)
      expect(menu(kind)).toEqual([]);
  });

  it('leaves out what the installation does not have', () => {
    const p = paths('admin', {
      sandbox: false,
      ai: false,
      guests: false,
      incidents: false,
      accounts: false,
    });
    for (const gone of ['sandbox', 'ai-model', 'ai-prompts', 'incidents', 'recoveries'])
      expect(p).not.toContain(gone);
    // Guests' texts have models of their own, also where there is no assistant.
    const guests = paths('admin', { ai: false });
    expect(guests).toContain('ai-model');
    expect(guests).not.toContain('ai-prompts');
  });

  it('uses no technical names in an owners’ portal', () => {
    const labels = menu('admin', {}, true).flatMap((g) => g.links.map((l) => l.label));
    expect(labels).toEqual(expect.arrayContaining(['Data sources', 'Connections']));
    expect(labels.join()).not.toMatch(/workflow|agent|\brun/i);
  });
});

describe('the settings page', () => {
  it('shows everyone only their own settings, also an admin', () => {
    const { el } = open('admin', 'settings');
    expect(el.querySelector('h1')!.textContent).toBe('Settings');
    expect([...el.querySelectorAll('nav a')].map((a) => a.textContent)).toEqual([
      'Profile and security',
      'Privacy and data',
      'Appearance',
    ]);
  });

  it('has People and access only for owners, where people can be invited', () => {
    const labels = (kind: Kind) => {
      TestBed.resetTestingModule();
      return [...open(kind, 'settings', true).el.querySelectorAll('nav a')].map(
        (a) => a.textContent,
      );
    };
    expect(labels('customer')).toEqual([
      'Profile and security',
      'People and access',
      'Help from support',
      'Privacy and data',
      'Appearance',
    ]);
    expect(labels('member')).toEqual(['Profile and security', 'Privacy and data', 'Appearance']);
    expect(labels('operator')).toContain('Support desk');
  });

  it('is the administration area with its own menu', () => {
    const { el } = open('admin', 'administration');
    expect(el.querySelector('h1')!.textContent).toBe('Administration');
    expect(el.querySelectorAll('nav a').length).toBe(
      paths('admin', { incidents: false, guests: false, accounts: false }).length,
    );
  });

  it('leads to the account page of the sign-in server, and signs out', () => {
    const { signOut } = open('customer', 'settings');
    const fixture = TestBed.createComponent(AccountSettings);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('ada.lovelace');
    expect(el.querySelector('a')!.getAttribute('href')).toBe('https://id.test/realms/x/account');
    el.querySelector('button')!.click();
    expect(signOut).toHaveBeenCalledOnce();
  });

  it('lists where the user is signed in, and ends the others', async () => {
    const { end } = open('customer', 'settings');
    const fixture = TestBed.createComponent(AccountSettings);
    await fixture.whenStable();
    const rows = [...(fixture.nativeElement as HTMLElement).querySelectorAll('li')];
    expect(rows.map((r) => r.querySelector('strong')!.textContent)).toEqual([
      'Safari, Mac',
      'Chrome, Android',
    ]);
    expect(rows[0]!.querySelector('button')).toBeNull();
    rows[1]!.querySelector('button')!.click();
    expect(end).toHaveBeenCalledExactlyOnceWith('b');
  });
});
