// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The command bar: Cmd-K opens it, typing filters, Enter goes or asks.

import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { AssistService } from '../ai/assist';
import { ChatBloc } from '../ai/chat.bloc';
import { writeSaved } from '../ai/saved-questions';
import { parseConfig, PORTAL_CONFIG } from '../core/config';
import { Me } from '../core/me';
import { HousesRepository } from '../data/houses.repository';
import { SandboxService } from '../sandbox/sandbox-service';
import { WorkspaceStore } from '../workspaces/shared/workspace-store';
import { CommandBar, CommandTrigger } from './command-bar';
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

function setUp(ai: boolean, crudUrl = '', houses: object = mine) {
  const asked = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', component: Blank }]),
      {
        provide: Me,
        useValue: { isAdmin: signal(false), canChangeWorkflows: signal(true) },
      },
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
        useValue: { available: signal(ai), houses: signal(ai), configured: ai },
      },
      { provide: HousesRepository, useValue: houses },
      { provide: ChatBloc, useValue: { add: asked } },
      { provide: SandboxService, useValue: { visible: signal(false) } },
    ],
  });
  const fixture = TestBed.createComponent(CommandBar);
  const trigger = TestBed.createComponent(CommandTrigger);
  return { fixture, el: fixture.nativeElement as HTMLElement, trigger, asked };
}

const press = (target: EventTarget, key: string, mod = false) =>
  target.dispatchEvent(new KeyboardEvent('keydown', { key, metaKey: mod, bubbles: true }));

describe('command bar', () => {
  it('matches every word in any order', () => {
    expect(matches('ATM fleet · Dashboard', 'dash atm')).toBe(true);
    expect(matches('ATM fleet', 'atm hotel')).toBe(false);
  });

  it('opens with Cmd-K, filters as you type and goes to the picked page', async () => {
    const { fixture, el } = setUp(false);
    await fixture.whenStable();
    press(document, 'k', true);
    await fixture.whenStable();
    const box = el.querySelector<HTMLInputElement>('.dialog input')!;
    expect(box).not.toBeNull();
    expect(el.textContent).toContain('Set up data ingestion');
    expect(el.textContent).not.toContain('Audit trail');
    expect(el.textContent).not.toContain('Sandbox');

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

  it('starts with the houses, and calls the rest the market, in a portal for own houses', async () => {
    const { fixture, el } = setUp(false, 'https://houses.test');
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
    expect(items[3]).toContain('Money');
    expect(items[4]).toContain('Tasks');
    expect(el.querySelector('.dialog')!.textContent).not.toMatch(/workspace|workflow|ingestion/i);
  });

  const search = async (ai: boolean, text: string, houses?: object) => {
    const { fixture, el } = setUp(ai, 'https://houses.test', houses);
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
    const { fixture, box, items } = await search(true, 'jose');
    expect(items[0]).toContain('José GarcíaGuest · Kypseli flat · 20 Dec 2026');
    expect(items[1]).toContain('Jose MartinCancelled · Marina loft · 4 Jul 2025');
    // The question for the assistant comes after what was found.
    expect(items[2]).toContain('Ask the assistant');
    press(box, 'Enter');
    await fixture.whenStable();
    expect(TestBed.inject(Router).url).toBe('/houses/h1?tab=bookings');
  });

  it('asks the chat about the houses, on Home when the page has none', async () => {
    const { fixture, el, asked } = setUp(true, 'https://houses.test');
    await TestBed.inject(Router).navigateByUrl('/settings');
    await fixture.whenStable();
    press(document, 'k', true);
    await fixture.whenStable();
    const box = el.querySelector<HTMLInputElement>('.dialog input')!;
    box.value = 'which rents are unpaid';
    box.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    press(box, 'Enter');
    await vi.waitFor(() => expect(asked).toHaveBeenCalledTimes(2));
    expect(TestBed.inject(Router).url).toBe('/home');
    expect(asked.mock.calls[0]![0]).toEqual({
      type: 'scoped',
      scope: { preset: 'real-estate', domain: 'own-houses', workspace: 'Your houses' },
    });
  });

  it('asks a saved question when it is picked', async () => {
    writeSaved(['Which ATMs failed most?']);
    const { fixture, el, asked } = setUp(true);
    await fixture.whenStable();
    press(document, 'k', true);
    await fixture.whenStable();
    press(el.querySelector('.dialog input')!, 'Enter');
    await vi.waitFor(() => expect(asked).toHaveBeenCalled());
    expect(JSON.stringify(asked.mock.calls)).toContain('Which ATMs failed most?');
    writeSaved([]);
  });

  it('finds a house by its name or its city, before the pages', async () => {
    expect((await search(false, 'dubai')).items).toEqual(['Marina loftDubai↵']);
  });

  it('says so when the houses cannot be searched, and still finds the pages', async () => {
    const down = { ...mine, people: async () => Promise.reject(new Error('down')) };
    const { el, items } = await search(false, 'money', down);
    expect(items[0]).toContain('Money');
    expect(el.textContent).toContain('could not be searched');
  });

  it('offers the question to the assistant first when AI mode is on', async () => {
    const { fixture, el, trigger, asked } = setUp(true);
    await fixture.whenStable();
    (trigger.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('.trigger')!.click();
    await fixture.whenStable();
    const box = el.querySelector<HTMLInputElement>('.dialog input')!;
    box.value = 'which terminal failed most';
    box.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    expect(el.querySelector('.item.on')!.textContent).toContain('Ask the assistant');

    press(box, 'Enter');
    await vi.waitFor(() => expect(asked).toHaveBeenCalled());
    await fixture.whenStable();
    expect(asked).toHaveBeenCalledWith({
      type: 'asked',
      question: 'which terminal failed most',
      dashboard: null,
    });
    expect(TestBed.inject(Router).url).toBe('/dashboards?ask=1');
  });
});
