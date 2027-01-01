// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The work of coordinators and cleaners, and what the owner sees of it: drawn with their BLoCs and repositories against a
// fake fbmcp-crud.

import { HttpErrorResponse } from '@angular/common/http';
import { Component, signal, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthState } from '../core/auth';
import { parseConfig, PORTAL_CONFIG } from '../core/config';
import { CrudApi } from '../crud-api/crud-api';
import * as crud from '../crud-api/generated/functions';
import type { AssignedCleaning, AssignedHouse, Notice } from '../data/models/assigned';
import { HouseCodes } from '../houses/house-codes';
import { HousesTasks } from '../houses/houses-tasks';
import { addDays } from '../houses/words';
import { accessOf, Kind } from '../testing/access';
import {
  addressText,
  cleaningGroups,
  localToday,
  nextGuestText,
  noticeText,
} from './assigned-model';
import { AssignedPage } from './assigned-page';

@Component({ template: '' })
class Blank {}

const TODAY = localToday();
const day = (n: number) => addDays(TODAY, n);

const house = (over: Partial<AssignedHouse> = {}): AssignedHouse => ({
  id: 'h1',
  name: 'Seaside flat',
  address: '1 Beach Road',
  postcode: 'BN1',
  neighbourhood: null,
  city: 'Brighton',
  country: null,
  role: 'cleaner',
  seesContacts: false,
  seesCodes: false,
  ...over,
});
const cleaning = (over: Partial<AssignedCleaning> = {}): AssignedCleaning => ({
  id: 'c1',
  houseId: 'h1',
  arrivesOn: day(-3),
  leavesOn: TODAY,
  nextArrival: null,
  state: 'planned',
  urgent: false,
  late: false,
  doneAt: null,
  doneByYou: false,
  ...over,
});
const notice = (over: Partial<Notice> = {}): Notice => ({
  id: 'n1',
  houseId: 'h1',
  kind: 'new',
  leavesOn: '2026-03-07',
  before: null,
  createdAt: '2026-03-01T10:00:00Z',
  seen: false,
  ...over,
});
const task = {
  id: 't1',
  houseId: 'h2',
  title: 'Shower drips',
  category: 'repair',
  priority: 'urgent',
  dueDate: day(1),
  status: 'planned',
  vendor: null,
  completedOn: null,
  recurrence: 'none',
  notes: null,
  overdue: false,
  addedByYou: false,
};
const stay = {
  id: 's1',
  houseId: 'h2',
  kind: 'booking',
  guest: 'Grace',
  guests: 2,
  from: day(2),
  to: day(5),
  confirmed: true,
};

type Answer = (params: Record<string, unknown>) => unknown;

async function show<T>(
  page: Type<T>,
  answers: [unknown, Answer][],
  inputs: Record<string, unknown> = {},
  kind: Kind = 'member',
) {
  const table = new Map(answers);
  const calls: { fn: unknown; params: Record<string, unknown> }[] = [];
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', component: Blank }]),
      accessOf(kind),
      { provide: AuthState, useValue: { signedIn: signal(true) } },
      {
        provide: PORTAL_CONFIG,
        useValue: parseConfig({ crudUrl: '/gateway/houses', accountsUrl: '/gateway/accounts' }),
      },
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
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  const settle = async () => {
    for (let i = 0; i < 6; i++) {
      fixture.detectChanges();
      await fixture.whenStable();
      await new Promise((r) => setTimeout(r));
    }
  };
  await settle();
  const el = fixture.nativeElement as HTMLElement;
  const press = async (name: string) => {
    const button = [...el.querySelectorAll('button')].find((b) =>
      (b.getAttribute('aria-label') ?? b.textContent!).trim().startsWith(name),
    );
    if (!button) throw new Error(`no button "${name}"`);
    button.click();
    await settle();
  };
  const fill = async (name: string, value: string) => {
    const field = [...el.querySelectorAll('.field')].find((f) => f.textContent!.includes(name))!;
    const box = field.querySelector<HTMLInputElement>('input, select, textarea')!;
    box.value = value;
    box.dispatchEvent(new Event(box.tagName === 'SELECT' ? 'change' : 'input'));
    await settle();
  };
  const sent = (fn: unknown) => calls.filter((c) => c.fn === fn).map((c) => c.params);
  const open = async (tab: string) => {
    fixture.componentRef.setInput('tab', tab);
    await settle();
  };
  return { el, press, fill, sent, open, calls };
}

afterEach(() => vi.restoreAllMocks());

describe('what the page says', () => {
  it('groups cleanings by when they are due, the urgent ones of a day first', () => {
    const all = [
      cleaning({ id: 'later', leavesOn: '2026-03-20' }),
      cleaning({ id: 'easy', leavesOn: '2026-03-12' }),
      cleaning({ id: 'urgent', leavesOn: '2026-03-12', urgent: true }),
      cleaning({ id: 'today', leavesOn: '2026-03-10' }),
      cleaning({ id: 'late', leavesOn: '2026-03-08', late: true }),
      cleaning({ id: 'done', leavesOn: '2026-03-09', state: 'done' }),
      cleaning({ id: 'gone', leavesOn: '2026-03-11', state: 'cancelled' }),
    ];
    const groups = cleaningGroups(all, '2026-03-10');
    expect(groups.map((g) => [g.id, g.cleanings.map((c) => c.id)])).toEqual([
      ['late', ['late']],
      ['today', ['today']],
      ['week', ['urgent', 'easy']],
      ['later', ['later']],
      ['done', ['done']],
    ]);
  });

  it('tells each change, the next guest and the address', () => {
    const say = (n: Partial<Notice>) => noticeText(notice(n), '2026-03-01');
    expect(say({})).toMatch(/^New cleaning on .*7/);
    expect(say({ kind: 'moved', before: '2026-03-05' })).toMatch(/of .*5.* is now on .*7/);
    expect(say({ kind: 'cancelled' })).toContain('is cancelled');
    expect(say({ kind: 'urgent' })).toContain('next guest arrives on the day');
    expect(say({ kind: 'tomorrow' })).toMatch(/^Reminder/);
    expect(nextGuestText(cleaning({ urgent: true }), TODAY)).toContain('the same day');
    expect(nextGuestText(cleaning(), TODAY)).toBe('');
    expect(addressText(house())).toBe('1 Beach Road, BN1 Brighton');
  });

  it('takes the day from the clock of the user', () => {
    expect(localToday(new Date(2026, 2, 5, 0, 30))).toBe('2026-03-05');
  });
});

const cleaner = (...more: [unknown, Answer][]): [unknown, Answer][] => [
  [crud.listAssignedHouses, () => [house()]],
  [crud.listAssignedCleanings, () => [cleaning({ urgent: true })]],
  [crud.listNotices, () => [notice(), notice({ id: 'n0', kind: 'cancelled', seen: true })]],
  ...more,
];

describe('My work', () => {
  it('asks for nothing about guests, tasks or codes for a cleaner', async () => {
    const p = await show(AssignedPage, cleaner());
    expect(p.el.textContent).toContain('Seaside flat');
    expect(p.el.textContent).toContain('1 Beach Road');
    expect(p.el.textContent).toContain('The next guest arrives the same day');
    expect(new Set(p.calls.map((c) => c.fn))).toEqual(
      new Set([crud.listAssignedHouses, crud.listAssignedCleanings, crud.listNotices]),
    );
    const tabs = [...p.el.querySelectorAll('.tabs a')].map((a) => a.textContent!.trim());
    expect(tabs).toEqual(['To do', 'Houses']);
    // A link to the guests shows the work instead.
    await p.open('stays');
    expect(p.sent(crud.listAssignedStays)).toEqual([]);
    expect(p.el.textContent).toContain('Cleanings');
  });

  it('marks a cleaning done and the changes as seen', async () => {
    const p = await show(
      AssignedPage,
      cleaner(
        [crud.setAssignedCleaningDone, () => cleaning({ state: 'done' })],
        [crud.markNoticesSeen, () => undefined],
      ),
    );
    expect(p.el.querySelectorAll('.news li').length).toBe(1);
    await p.press('Mark done: Seaside flat');
    expect(p.sent(crud.setAssignedCleaningDone)).toEqual([{ id: 'c1', body: { done: true } }]);
    await p.press('I have seen it');
    expect(p.sent(crud.markNoticesSeen)).toEqual([{ body: { upTo: '2026-03-01T10:00:00Z' } }]);
  });

  it('reports a problem at the only house without asking which', async () => {
    const p = await show(AssignedPage, cleaner([crud.reportProblem, () => undefined]));
    await p.press('Report a problem');
    await p.press('Save');
    expect(p.el.textContent).toContain('What is wrong is required.');
    await p.fill('What is wrong', 'The lamp is broken');
    await p.press('Save');
    expect(p.sent(crud.reportProblem)).toEqual([
      { houseId: 'h1', body: { title: 'The lamp is broken', notes: null, urgent: false } },
    ]);
    expect(p.el.textContent).toContain('The owner sees it');
  });

  it('gives a coordinator guests and tasks, and contacts only where the owner allows it', async () => {
    const p = await show(AssignedPage, [
      [
        crud.listAssignedHouses,
        () => [
          house({ id: 'h2', name: 'Villa', role: 'coordinator', seesContacts: true }),
          house({ id: 'h3', name: 'Loft', role: 'coordinator' }),
        ],
      ],
      [crud.listAssignedCleanings, () => []],
      [crud.listNotices, () => []],
      [crud.listAssignedTasks, () => ({ items: [task], total: 1 })],
      [crud.listAssignedStays, () => [stay, { ...stay, id: 's2', houseId: 'h3', guest: 'Ada' }]],
      [crud.getAssignedContact, () => ({ phone: '+44 1', email: null })],
      [crud.finishAssignedTask, () => undefined],
      [crud.addAssignedTask, () => task],
      [
        crud.listAssignedTaskNotes,
        () => [
          { id: 'a', author: 'owner', text: 'Call Bob', writtenAt: '2026-03-01T10:00:00Z' },
          { id: 'b', author: 'someone', text: 'Done that', writtenAt: '2026-03-01T11:00:00Z' },
        ],
      ],
      [crud.addAssignedTaskNote, () => ({ id: 'c', author: 'you', text: 'x', writtenAt: '' })],
    ]);
    await p.press('Comments: Shower drips');
    const comments = p.el.querySelector('app-task-comments')!;
    expect(comments.textContent).toMatch(/The owner.*Call Bob.*Someone else who helps.*Done that/s);
    const box = comments.querySelector('input')!;
    box.value = ' On my way ';
    box.dispatchEvent(new Event('input'));
    await p.open('work');
    await p.press('Add');
    expect(p.sent(crud.addAssignedTaskNote)).toEqual([{ id: 't1', body: { text: 'On my way' } }]);
    await p.press('Mark done: Shower drips');
    expect(p.sent(crud.finishAssignedTask)).toEqual([{ id: 't1' }]);

    await p.press('+ Add a task');
    await p.fill('Task', 'Buy towels');
    await p.press('Save');
    expect(p.el.textContent).toContain('Pick a house.');
    await p.fill('House', 'h3');
    expect(p.el.querySelector('app-record-form')!.textContent).not.toMatch(/cost/i);
    await p.press('Save');
    expect(p.sent(crud.addAssignedTask)[0]).toMatchObject({
      houseId: 'h3',
      body: { title: 'Buy towels', dueDate: TODAY },
    });

    await p.open('stays');
    expect(p.el.textContent).toContain('Grace · 2 guests');
    expect(p.sent(crud.getAssignedContact)).toEqual([]);
    expect(p.el.querySelector('[aria-label^="Show the contact of Ada"]')).toBeNull();
    await p.press('Show the contact of Grace');
    expect(p.sent(crud.getAssignedContact)).toEqual([{ id: 's1' }]);
    expect(p.el.textContent).toContain('+44 1');
  });

  it('reads a code only when asked, and can hide it again', async () => {
    const p = await show(
      AssignedPage,
      [
        ...cleaner(
          [crud.listAssignedCodes, () => [{ id: 'k1', houseId: 'h1', label: 'Front door' }]],
          [crud.viewAssignedCode, () => ({ code: '4711' })],
        ),
        [crud.listAssignedHouses, () => [house({ seesCodes: true })]],
      ],
      { tab: 'houses' },
    );
    expect(p.el.textContent).toContain('Front door');
    expect(p.el.textContent).toContain('The owner sees when you look');
    expect(p.sent(crud.viewAssignedCode)).toEqual([]);
    await p.press('Show the code: Front door');
    expect(p.sent(crud.viewAssignedCode)).toEqual([{ id: 'k1' }]);
    expect(p.el.textContent).toContain('4711');
    await p.press('Hide');
    expect(p.el.textContent).not.toContain('4711');
  });

  it('says so when a house is taken back meanwhile, and when something cannot be read', async () => {
    const gone = () => {
      throw new HttpErrorResponse({ status: 404 });
    };
    const p = await show(AssignedPage, cleaner([crud.setAssignedCleaningDone, gone]));
    await p.press('Mark done: Seaside flat');
    expect(p.el.textContent).toContain('not shared with you any more');

    TestBed.resetTestingModule();
    const broken = await show(AssignedPage, [
      [crud.listAssignedHouses, () => [house()]],
      [crud.listNotices, () => []],
    ]);
    expect(broken.el.textContent).toContain('Your work could not be loaded.');
  });

  it('tells someone without a shared house what to do', async () => {
    const p = await show(AssignedPage, [[crud.listAssignedHouses, () => []]]);
    expect(p.el.textContent).toContain('Nobody shares a house with you');
    expect(p.calls.length).toBeLessThanOrEqual(2);
    expect(p.sent(crud.listNotices)).toEqual([]);
  });
});

describe('what the owner sees of it', () => {
  const figures = { asOf: TODAY, currency: 'EUR', houses: [{ id: 'h1', name: 'Seaside flat' }] };

  it('lists the cleanings with who did them, and the comments of a task', async () => {
    const p = await show(
      HousesTasks,
      [
        [crud.getPortfolioSummary, () => figures],
        [
          crud.listAllMaintenance,
          () => [
            { ...task, houseId: 'h1', estimatedCost: null, actualCost: null, addedBy: 'Cleo' },
          ],
        ],
        [
          crud.listCleanings,
          () => [
            { ...cleaning({ id: 'c2', late: true, leavesOn: day(-1) }), doneBy: null },
            { ...cleaning({ state: 'done', doneAt: TODAY + 'T09:00:00Z' }), doneBy: 'Cleo' },
          ],
        ],
        [crud.setCleaningDone, () => cleaning()],
        [crud.listTaskNotes, () => []],
      ],
      {},
      'customer',
    );
    expect(p.el.textContent).toContain('added by Cleo');
    const part = p.el.querySelector('[aria-label="Cleanings"]')!.textContent!;
    expect(part).toMatch(/Late.*Seaside flat.*Done.*by Cleo/s);
    await p.press('Mark done: Seaside flat');
    expect(p.sent(crud.setCleaningDone)).toEqual([{ id: 'c2', body: { done: true } }]);
    await p.press('Comments: Shower drips');
    expect(p.sent(crud.listTaskNotes)).toEqual([{ houseId: 'h1', id: 't1' }]);
    expect(p.el.textContent).toContain('No comments yet.');
  });

  it('keeps codes covered until the owner wants to read one', async () => {
    const code = { id: 'k1', houseId: 'h1', label: 'Front door', code: '4711', updatedAt: '' };
    const p = await show(
      HouseCodes,
      [
        [crud.listCodes, () => [code]],
        [crud.createCode, () => code],
        [crud.deleteCode, () => undefined],
      ],
      { houseId: 'h1' },
      'customer',
    );
    expect(p.el.textContent).not.toContain('4711');
    await p.press('Show the code: Front door');
    expect(p.el.textContent).toContain('4711');
    await p.press('+ Add a code');
    await p.press('Save');
    expect(p.el.textContent).toContain('What it opens is required.');
    await p.fill('What it opens', 'Locker');
    await p.fill('Code *', '99');
    await p.press('Save');
    expect(p.sent(crud.createCode)).toEqual([
      { houseId: 'h1', body: { label: 'Locker', code: '99' } },
    ]);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await p.press('Edit: Front door');
    await p.press('Delete');
    expect(p.sent(crud.deleteCode)).toEqual([{ houseId: 'h1', id: 'k1' }]);
  });
});
