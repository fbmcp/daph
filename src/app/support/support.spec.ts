// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// Help from support and the support desk, drawn with their BLoCs and repository against a fake fbmcp-crud.

import { HttpErrorResponse } from '@angular/common/http';
import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { CrudApi } from '../crud-api/crud-api';
import * as crud from '../crud-api/generated/functions';
import { SupportDesk } from './support-desk';
import { SupportPage } from './support-page';
import { plain } from './words';

type Answer = (params: Record<string, unknown>) => unknown;

async function show<T>(page: Type<T>, answers: [unknown, Answer][]) {
  const table = new Map(answers);
  const calls: { fn: unknown; params: Record<string, unknown> }[] = [];
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({
    providers: [
      {
        provide: CrudApi,
        useValue: {
          configured: true,
          invoke: async (fn: unknown, params: Record<string, unknown> = {}) => {
            calls.push({ fn, params });
            const answer = table.get(fn);
            if (!answer) throw new HttpErrorResponse({ status: 500 });
            return answer(params);
          },
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(page);
  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      fixture.detectChanges();
      await fixture.whenStable();
      await new Promise((r) => setTimeout(r));
    }
  };
  await settle();
  const el = fixture.nativeElement as HTMLElement;
  const press = async (name: string) => {
    const named = (b: HTMLElement) =>
      (b.getAttribute('aria-label') ?? b.textContent!).trim().startsWith(name);
    const button = [...el.querySelectorAll('button')].find(named);
    if (!button) throw new Error(`no button "${name}"`);
    button.click();
    await settle();
  };
  const change = async (selector: string, type = 'change', value?: string) => {
    const box = el.querySelector<HTMLInputElement>(selector)!;
    if (value !== undefined) box.value = value;
    box.dispatchEvent(new Event(type));
    await settle();
  };
  const sent = (fn: unknown) => calls.filter((c) => c.fn === fn).map((c) => c.params);
  return { el, press, change, sent };
}

const refuse =
  (status: number, error: unknown = null) =>
  () => {
    throw new HttpErrorResponse({ status, error });
  };

const HOUSES = [
  { id: 'h1', name: 'Seaside flat', ownership: null, manages: true },
  { id: 'h2', name: 'Barn', ownership: 'o1', manages: true },
];
const later = new Date(Date.now() + 3_600_000).toISOString();
const visit = (more = {}) => ({
  id: 'v1',
  ownership: null,
  houseIds: ['h1'],
  createdAt: '2026-03-01T10:00:00Z',
  endsAt: later,
  endedAt: null,
  codeUsed: false,
  looks: [],
  ...more,
});

describe('Help from support', () => {
  const page = (visits: unknown[], ...more: [unknown, Answer][]) =>
    show(SupportPage, [
      [crud.listHouses, () => HOUSES],
      [crud.listSupportVisits, () => visits],
      ...more,
    ]);

  it('makes a code for the picked houses and shows it once', async () => {
    const p = await page(
      [],
      [crud.allowSupport, () => ({ visit: visit(), code: 'BCDF-GHJK-2345' })],
    );
    await p.press('Make a code');
    expect(p.el.textContent).toContain('Pick at least one house.');
    expect(p.sent(crud.allowSupport)).toEqual([]);
    await p.change('input[name=house]');
    const boxes = p.el.querySelectorAll<HTMLInputElement>('input[name=house]');
    expect([...boxes].map((b) => b.disabled)).toEqual([false, true]);
    await p.change('input[name=hours][value="1"]');
    await p.press('Make a code');
    expect(p.sent(crud.allowSupport)).toEqual([{ body: { houseIds: ['h1'], hours: 1 } }]);
    expect(p.el.textContent).toContain('BCDF-GHJK-2345');
    await p.press('Done');
    expect(p.el.textContent).not.toContain('BCDF-GHJK-2345');
  });

  it('lists each look, and ends what is still open', async () => {
    const looks = [
      { houseId: 'h1', at: '2026-03-01T10:05:00Z' },
      { houseId: null, at: '2026-03-01T10:04:00Z' },
    ];
    const p = await page(
      [
        visit({ codeUsed: true, looks }),
        visit({ id: 'v2', endsAt: '2026-03-02T10:00:00Z' }),
        visit({ id: 'v3', endedAt: '2026-03-01T11:00:00Z' }),
      ],
      [crud.endSupportVisit, () => undefined],
    );
    const rows = [...p.el.querySelectorAll('tbody tr')];
    expect(rows[0]!.textContent).toMatch(/Seaside flat.*Until.*Seaside flat.*Used the code/s);
    expect(rows[1]!.textContent).toContain('Over');
    expect(rows[2]!.textContent).toContain('Ended on');
    expect(p.el.querySelectorAll('tbody button').length).toBe(1);
    await p.press('End it for');
    expect(p.sent(crud.endSupportVisit)).toEqual([{ id: 'v1' }]);
    expect(p.el.textContent).toContain('Support sees nothing of these houses any more');
  });

  it('says why no code was made', async () => {
    for (const [status, text] of [
      [403, 'sign in again first'],
      [409, 'End one of them first.'],
    ] as const) {
      const p = await page([], [crud.allowSupport, refuse(status, text)]);
      await p.change('input[name=house]');
      await p.press('Make a code');
      expect(p.el.querySelector('.error-box')!.textContent).toContain(text);
    }
  });
});

const house = {
  id: 'h1',
  name: 'Seaside flat',
  city: 'Athens',
  country: null,
  type: 'SemiDetached',
  rentalMode: 'ShortLet',
  bedrooms: 2,
  maxGuests: null,
  nightlyRate: 90,
  monthlyRent: null,
  minNights: null,
  currency: 'EUR',
  timeZone: null,
  archived: false,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
  hasContactEmail: true,
  hasContactPhone: false,
  stays: [
    {
      kind: 'booking',
      from: '2026-03-01',
      to: '2026-03-04',
      status: 'Confirmed',
      platform: 'Airbnb',
      amount: 300,
      fees: 30,
      fromPlatform: true,
      updatedAt: '2026-02-01T00:00:00Z',
    },
  ],
  channel: {
    state: 'Open',
    known: true,
    liveAt: null,
    nightsHeld: false,
    waiting: 3,
    lastSentAt: null,
    lastReceivedAt: null,
    sendError: 'The platform refused the price.',
    receiveError: null,
    attempts: 2,
    retryAt: null,
  },
  accounts: [],
  money: [{ month: '2026-03-01', income: 300, expenses: 40 }],
  tasks: [],
  cleanings: [],
  reviews: [],
};

describe('the support desk', () => {
  it('uses a code, and looks at a house only when asked to', async () => {
    const open = [{ id: 'v1', endsAt: later, houses: [{ id: 'h1', name: 'Seaside flat' }] }];
    const p = await show(SupportDesk, [
      [crud.listOpenSupportVisits, () => open],
      [crud.openSupportVisit, () => open[0]],
      [crud.getSupportHouse, () => house],
    ]);
    await p.change('input[name=code]', 'input', ' bcdf ghjk 2345 ');
    await p.press('Use the code');
    expect(p.sent(crud.openSupportVisit)).toEqual([{ body: { code: 'bcdf ghjk 2345' } }]);
    expect(p.el.querySelector<HTMLInputElement>('input[name=code]')!.value).toBe('');
    expect(p.sent(crud.getSupportHouse)).toEqual([]);
    await p.press('Look at Seaside flat');
    expect(p.sent(crud.getSupportHouse)).toEqual([{ visit: 'v1', house: 'h1' }]);
    expect(p.el.textContent).toMatch(/Semi-detached.*The platform refused the price/s);
    expect(p.el.querySelector('[aria-label="Stays"]')!.textContent).toMatch(
      /Airbnb, came by itself/,
    );
    await p.press('Close');
    expect(p.el.textContent).not.toContain('The platform refused the price');
  });

  it('says it when a code opens nothing, or the time is over', async () => {
    const p = await show(SupportDesk, [
      [
        crud.listOpenSupportVisits,
        () => [{ id: 'v1', endsAt: later, houses: [{ id: 'h1', name: 'Seaside flat' }] }],
      ],
      [crud.openSupportVisit, refuse(404)],
      [crud.getSupportHouse, refuse(404)],
    ]);
    await p.change('input[name=code]', 'input', 'x');
    await p.press('Use the code');
    expect(p.el.querySelector('[role=alert]')!.textContent).toContain('This code opens nothing');
    await p.press('Look at');
    expect(p.el.querySelector('[role=alert]')!.textContent).toContain('any more');
  });
});

it('writes the words of the database as people read them', () => {
  expect(['InProgress', 'ShortLet', 'NoSuchWord', null].map(plain)).toEqual([
    'In progress',
    'Short let',
    'No such word',
    '',
  ]);
});
