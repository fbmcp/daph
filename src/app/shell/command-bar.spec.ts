// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The command bar: Cmd-K opens it, typing filters, Enter goes or asks.

import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { AssistService } from '../ai/assist';
import { AssignedStore } from '../assigned/assigned-store';
import { parseConfig, PORTAL_CONFIG } from '../core/config';
import { accessOf, Kind } from '../testing/access';
import { HousesRepository } from '../data/houses.repository';
import { SandboxService } from '../sandbox/sandbox-service';
import { WorkspaceStore } from '../workspaces/shared/workspace-store';
import { CommandBar } from './command-bar';
import { matches } from './people';

@Component({ template: '' })
class Blank {}

const mine = {
  houses: async () => [
    { id: 'h1', name: 'Kypseli flat', address: '1 Fokionos Negri', city: 'Athens' },
    { id: 'h2', name: 'Marina loft', address: 'Tower 2', city: 'Dubai' },
  ],
  people: async () => [
    person('p1', 'booking', 'h1', 'José García', '2026-12-20', false),
    person('p2', 'tenancy', 'h2', 'Maria Papadopoulou', '2026-03-01', false),
    person('p3', 'booking', 'h2', 'Jose Martin', '2025-07-04', true),
  ],
};
function person(
  id: string,
  kind: string,
  houseId: string,
  name: string,
  from: string,
  cancelled: boolean,
) {
  return { id, kind, houseId, name, from, to: null, cancelled };
}

function setUp(crudUrl = '', houses: object = mine, kind: Kind = 'operator') {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', component: Blank }]),
      accessOf(kind),
      { provide: AssignedStore, useValue: { helps: signal(kind === 'member') } },
      {
        provide: WorkspaceStore,
        useValue: {
          workspaces: signal([
            { slug: 'atm', title: 'ATM fleet', preset: 'monitoring', workflows: [] },
          ]),
        },
      },
      { provide: PORTAL_CONFIG, useValue: parseConfig({ crudUrl }) },
      {
        provide: AssistService,
        useValue: { configured: true },
      },
      { provide: HousesRepository, useValue: houses },
      { provide: SandboxService, useValue: { visible: signal(false) } },
    ],
  });
  const fixture = TestBed.createComponent(CommandBar);
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

const press = (target: EventTarget, key: string, mod = false) =>
  target.dispatchEvent(new KeyboardEvent('keydown', { key, metaKey: mod, bubbles: true }));

describe('command bar', () => {
  it('matches every word in any order', () => {
    expect(matches('ATM fleet · Dashboard', 'dash atm')).toBe(true);
    expect(matches('ATM fleet', 'atm hotel')).toBe(false);
  });

  it('opens with Cmd-K, filters as you type and goes to the picked page', async () => {
    const { fixture, el } = setUp();
    await fixture.whenStable();
    press(document, 'k', true);
    await fixture.whenStable();
    const box = el.querySelector<HTMLInputElement>('.dialog input')!;
    expect(box).not.toBeNull();
    expect(el.textContent).toContain('Runs');
    for (const adminOnly of ['Administration', 'Set up data ingestion', 'Audit trail'])
      expect(el.textContent).not.toContain(adminOnly);

    box.value = 'atm fl';
    box.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    const items = [...el.querySelectorAll('.item')].map((i) => i.textContent!.trim());
    expect(items).toHaveLength(1);
    expect(items[0]).toContain('ATM fleet');

    press(box, 'Enter');
    await fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/w/atm');
    expect(el.querySelector('.dialog')).toBeNull();
  });

  it('offers the administration pages to an admin', async () => {
    const { fixture, el } = setUp('', mine, 'admin');
    await fixture.whenStable();
    press(document, 'k', true);
    await fixture.whenStable();
    for (const page of ['Administration', 'Set up data ingestion', 'Audit trail'])
      expect(el.textContent).toContain(page);
    expect(el.textContent).not.toContain('Sandbox');
  });

  it('starts with the houses, and calls the rest the market, in a portal for own houses', async () => {
    const { fixture, el } = setUp('/gateway/houses');
    await fixture.whenStable();
    press(document, 'k', true);
    await fixture.whenStable();
    const groups = [...el.querySelectorAll('.group')].map((g) => g.textContent!.trim());
    expect(groups).toEqual(['Pages', 'Houses', 'Market', 'Settings']);
    const items = [...el.querySelectorAll('.item')].map((i) => i.textContent!);
    expect(items.filter((i) => i.includes('Home'))).toHaveLength(1);
    expect(items[5]).toContain('Reviews');
    expect(items[6]).toContain('Kypseli flat');
    expect(items[1]).toContain('Houses');
    expect(items[2]).toContain('Calendar');
    expect(items[3]).toContain('Financials');
    expect(items[4]).toContain('Tasks');
    expect(el.querySelector('.dialog')!.textContent).not.toMatch(/workspace|workflow|ingestion/i);
  });

  const search = async (text: string, houses?: object) => {
    const { fixture, el } = setUp('/gateway/houses', houses);
    await fixture.whenStable();
    press(document, 'k', true);
    await fixture.whenStable();
    const box = el.querySelector<HTMLInputElement>('.dialog input')!;
    box.value = text;
    box.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    const items = [...el.querySelectorAll('.item')].map((i) =>
      i.textContent!.replace(/\s+/g, ' ').trim(),
    );
    return { fixture, el, box, items };
  };

  it('finds guests and tenants by name, with or without accents, and opens their house', async () => {
    const { fixture, box, items } = await search('jose');
    expect(items[0]).toContain('José GarcíaGuest · Kypseli flat · 20 Dec 2026');
    expect(items[1]).toContain('Jose MartinCancelled · Marina loft · 4 Jul 2025');
    expect(items).toHaveLength(2);
    press(box, 'Enter');
    await fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/houses/h1?tab=bookings');
  });

  it('finds a house by its name or its city, before the pages', async () => {
    expect((await search('dubai')).items).toEqual(['Marina loftDubai↵']);
  });

  it('says so when the houses cannot be searched, and still finds the pages', async () => {
    const down = { ...mine, people: async () => Promise.reject(new Error('down')) };
    const { el, items } = await search('money', down);
    expect(items[0]).toContain('Financials');
    expect(el.textContent).toContain('could not be searched');
  });

  it('offers someone who only helps their work, and no market or pages of an owner', async () => {
    const none = { houses: async () => [], people: async () => [] };
    const { fixture, el } = setUp('/gateway/houses', none, 'member');
    await fixture.whenStable();
    press(document, 'k', true);
    await fixture.whenStable();
    const labels = el.textContent!;
    expect(labels).toContain('My work');
    expect(labels).toContain('Houses');
    expect(labels).not.toMatch(/Financials|Tasks|Calendar|Reviews|Custom boards|Reports/);
  });
});
