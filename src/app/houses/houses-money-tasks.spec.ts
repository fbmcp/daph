// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The Financials and Tasks pages of all houses: the pure models, and the pages drawn with their real BLoCs and repository
// against a fake fbmcp-crud.

import { HttpErrorResponse } from '@angular/common/http';
import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { parseConfig, PORTAL_CONFIG } from '../core/config';
import { CrudApi } from '../crud-api/crud-api';
import * as crud from '../crud-api/generated/functions';
import type { LedgerEntry, MaintenanceTask, Tenancy } from '../data/models/houses';
import type { CurrencyMoney, HouseFigures } from '../data/models/portfolio';
import { LookCloser } from '../look/look-closer';
import { HousesMoney } from './houses-money';
import { HousesTasks } from './houses-tasks';
import { openRents, partLines, periodRange, rangeText, rentsVerdict } from './money';
import { firstHouse, houseField, taskGroups, tasksVerdict } from './tasks';

const TODAY = '2026-03-15';

const house = (id: string, name: string, currency = 'EUR'): HouseFigures =>
  ({ id, name, currency }) as HouseFigures;
const flat = house('h1', 'Seaside flat');
const villa = house('h2', 'Villa', 'AED');

const task = (over: Partial<MaintenanceTask> = {}): MaintenanceTask => ({
  id: 't1',
  houseId: 'h1',
  title: 'Gutters',
  category: 'repair',
  priority: 'normal',
  dueDate: '2026-03-10',
  status: 'planned',
  vendor: null,
  estimatedCost: null,
  actualCost: null,
  completedOn: null,
  recurrence: 'none',
  notes: null,
  overdue: true,
  addedBy: null,
  createdAt: '',
  updatedAt: '',
  ...over,
});

const tenancy = (over: Partial<Tenancy> = {}): Tenancy =>
  ({
    id: 'n1',
    houseId: 'h1',
    tenantName: 'Grace',
    endsOn: null,
    rents: [
      { dueOn: '2026-02-01', amount: 900, paidOn: '2026-02-02', overdue: false },
      { dueOn: '2026-03-01', amount: 900, paidOn: null, overdue: true },
      { dueOn: '2026-04-01', amount: 900, paidOn: null, overdue: false },
    ],
    ...over,
  }) as Tenancy;

const money = (over: Partial<CurrencyMoney> = {}): CurrencyMoney => ({
  currency: 'EUR',
  income: 1300,
  costs: 70,
  net: 1230,
  months: ['2026-01', '2026-02', '2026-03'].map((month) => ({
    month,
    income: 400,
    costs: 20,
    net: 380,
    occupancy: null,
  })),
  incomeParts: [
    { category: 'rent', amount: 900 },
    { category: null, amount: 400 },
  ],
  costParts: [{ category: 'maintenance', amount: 70 }],
  houses: [{ id: 'h1', name: 'Seaside flat', income: 1300, costs: 70, net: 1230 }],
  ...over,
});

const entry = (over: Partial<LedgerEntry> = {}): LedgerEntry => ({
  id: 'e1',
  houseId: 'h1',
  date: '2026-03-02',
  kind: 'expense',
  category: 'tax',
  amount: 70,
  description: 'Council',
  maintenanceTaskId: null,
  tenancyId: null,
  createdAt: '',
  updatedAt: '',
  ...over,
});

describe('what Tasks says', () => {
  it('groups by when a task is due, what was done last, and leaves out empty groups', () => {
    const groups = taskGroups(
      [
        task({ id: 'later', dueDate: '2026-03-22' }),
        task({ id: 'today', dueDate: TODAY }),
        task({ id: 'sixth', dueDate: '2026-03-21' }),
        task({ id: 'old', status: 'done', completedOn: '2026-03-01' }),
        task({ id: 'new', status: 'done', completedOn: '2026-03-14' }),
      ],
      TODAY,
    );
    expect(groups.map((g) => [g.id, g.tasks.map((t) => t.id)])).toEqual([
      ['week', ['today', 'sixth']],
      ['later', ['later']],
      ['done', ['new', 'old']],
    ]);
  });

  it('says in one sentence what is due', () => {
    const say = (...due: string[]) =>
      tasksVerdict(
        taskGroups(
          due.map((dueDate, i) => task({ id: String(i), dueDate })),
          TODAY,
        ),
      );
    expect(say('2026-03-01', '2026-03-02', TODAY)).toBe(
      '2 tasks are overdue and 1 more due in the next 7 days.',
    );
    expect(say('2026-03-01')).toBe('1 task is overdue.');
    expect(say(TODAY)).toBe('1 task is due in the next 7 days.');
    expect(say('2026-05-01')).toBe('Nothing is due in the next 7 days.');
    expect(say()).toBe('There is nothing to do.');
  });

  it('asks for the house, unless there is only one', () => {
    expect(firstHouse([flat])).toBe('h1');
    expect(firstHouse([flat, villa])).toBe('');
    expect(houseField([flat, villa], true).names).toEqual({
      h1: 'Seaside flat (EUR)',
      h2: 'Villa (AED)',
    });
  });
});

describe('what Financials says', () => {
  it('has periods of whole months', () => {
    expect(periodRange('month', '2026-12-25')).toEqual({ from: '2026-12-01', to: '2027-01-01' });
    expect(periodRange('year', TODAY)).toEqual({ from: '2026-01-01', to: '2026-04-01' });
    expect(periodRange('last-year', TODAY)).toEqual({ from: '2025-01-01', to: '2026-01-01' });
    expect(periodRange('12-months', TODAY)).toEqual({ from: '2025-04-01', to: '2026-04-01' });
    expect(rangeText(periodRange('year', TODAY))).toMatch(/31.*2026|Mar 31, 2026/);
  });

  it('lists the rents that are not paid, the oldest first, and says how they stand', () => {
    const houses = new Map([
      ['h1', flat],
      ['h2', villa],
    ]);
    const open = openRents(
      [
        tenancy(),
        tenancy({
          id: 'n2',
          houseId: 'h2',
          tenantName: 'Omar',
          rents: [{ dueOn: '2026-03-20', amount: 14_000, paidOn: null, overdue: false }],
        }),
        tenancy({ id: 'n3', houseId: 'archived' }),
      ],
      houses,
    );
    expect(open.map((r) => [r.tenancy.tenantName, r.rent.dueOn, r.currency])).toEqual([
      ['Grace', '2026-03-01', 'EUR'],
      ['Omar', '2026-03-20', 'AED'],
      ['Grace', '2026-04-01', 'EUR'],
    ]);
    expect(rentsVerdict(open, TODAY)).toBe('The rent of Grace is overdue.');
    expect(rentsVerdict(open.slice(1), TODAY)).toBe('Every rent that was due is paid.');
    expect(rentsVerdict(open.slice(1), '2026-03-20')).toBe('The rent of Omar is due today.');
    expect(rentsVerdict([], TODAY)).toBeNull();
  });

  it('names bookings, and draws each line against the largest', () => {
    expect(
      partLines(money().incomeParts, 'EUR').map((p) => [p.label, Math.round(p.share)]),
    ).toEqual([
      ['Rent', 100],
      ['Bookings', 44],
    ]);
  });
});

type Answer = (params: Record<string, unknown>) => unknown;

async function open<T>(page: Type<T>, answers: [unknown, Answer][], houses = [flat, villa]) {
  const table = new Map<unknown, Answer>([
    [
      crud.getPortfolioSummary,
      () => ({
        asOf: TODAY,
        currency: 'EUR',
        currencies: ['EUR'],
        houseCount: houses.length,
        houses,
      }),
    ],
    ...answers,
  ]);
  const calls: { fn: unknown; params: Record<string, unknown> }[] = [];
  const invoke = vi.fn(async (fn: unknown, params: Record<string, unknown> = {}) => {
    calls.push({ fn, params });
    const answer = table.get(fn);
    if (!answer) throw new HttpErrorResponse({ status: 500 });
    return answer(params);
  });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: CrudApi, useValue: { invoke, configured: true } },
      { provide: PORTAL_CONFIG, useValue: parseConfig({ crudUrl: '/gateway/houses' }) },
      { provide: LookCloser, useValue: { open: () => {} } },
    ],
  });
  const fixture = TestBed.createComponent(page);
  const settle = async () => {
    for (let i = 0; i < 6; i++) {
      fixture.detectChanges();
      await fixture.whenStable();
      await new Promise((r) => setTimeout(r, 0));
    }
  };
  await settle();
  const el = fixture.nativeElement as HTMLElement;
  const press = async (text: string, within: ParentNode = el) => {
    const button = [...within.querySelectorAll('button')].find((b) =>
      b.textContent!.trim().startsWith(text),
    );
    button!.click();
    await settle();
  };
  const fill = async (label: string, value: string) => {
    const field = [...el.querySelectorAll('.field')].find((f) => f.textContent!.includes(label))!;
    const box = field.querySelector<HTMLInputElement | HTMLSelectElement>('input, select')!;
    box.value = value;
    box.dispatchEvent(new Event(box.tagName === 'SELECT' ? 'change' : 'input'));
    await settle();
  };
  const last = (fn: unknown) => calls.filter((c) => c.fn === fn).at(-1)?.params;
  const count = (fn: unknown) => calls.filter((c) => c.fn === fn).length;
  return { el, press, fill, settle, last, count };
}

describe('the Tasks page', () => {
  const list = (): MaintenanceTask[] => [
    task(),
    task({
      id: 't2',
      houseId: 'h2',
      title: 'Pool',
      dueDate: '2026-04-20',
      overdue: false,
      estimatedCost: 300,
    }),
  ];

  it('marks a task done in its own house, and reads the list again', async () => {
    const t = await open(HousesTasks, [
      [crud.listAllMaintenance, list],
      [crud.updateMaintenance, () => ({ task: task(), next: task({ dueDate: '2027-03-10' }) })],
    ]);
    expect(t.last(crud.listAllMaintenance)).toEqual({ doneSince: '2026-02-13' });
    expect(t.el.querySelector('.page-lead')!.textContent).toBe('1 task is overdue.');
    expect(t.el.querySelector('[data-id="later"]')!.textContent).toMatch(/Villa.*about AED\s300/s);
    await t.press('Mark done');
    expect(t.last(crud.updateMaintenance)).toMatchObject({
      houseId: 'h1',
      id: 't1',
      body: { status: 'done' },
    });
    expect(t.el.querySelector('.note')!.textContent).toContain('The next one is due');
    expect(t.count(crud.listAllMaintenance)).toBe(2);
  });

  it('adds a task only once a house is picked', async () => {
    const t = await open(HousesTasks, [
      [crud.listAllMaintenance, () => []],
      [crud.createMaintenance, () => ({ task: task(), next: null })],
    ]);
    await t.press('+ Add a task');
    await t.fill('Task', 'Paint');
    await t.press('Save');
    expect(t.el.querySelector('.problem')!.textContent).toBe('Pick a house.');
    expect(t.count(crud.createMaintenance)).toBe(0);
    await t.fill('House', 'h2');
    await t.press('Save');
    expect(t.last(crud.createMaintenance)).toMatchObject({
      houseId: 'h2',
      body: { title: 'Paint' },
    });
    expect(t.last(crud.createMaintenance)!['body']).not.toHaveProperty('house');
    expect(t.el.querySelector('app-record-form')).toBeNull();
  });

  it('asks for a house first, and offers to try again', async () => {
    const none = await open(HousesTasks, [[crud.listAllMaintenance, () => []]], []);
    expect(none.el.querySelector('a')!.getAttribute('href')).toBe('/houses?add=1');
    TestBed.resetTestingModule();
    const broken = await open(HousesTasks, []);
    expect(broken.el.querySelector('.error-box')!.textContent).toContain('could not be loaded');
  });
});

describe('the Financials page', () => {
  const answers = (): [unknown, Answer][] => [
    [crud.listAllTenancies, () => [tenancy()]],
    [
      crud.getMoney,
      () => [money(), money({ currency: 'AED', income: 14_000, net: -5, houses: [] })],
    ],
    [
      crud.listAllLedger,
      () => [entry(), entry({ id: 'e2', houseId: 'h2', description: 'Villa tax' })],
    ],
    [crud.payRent, () => tenancy()],
    [crud.updateLedgerEntry, () => entry()],
  ];

  it('shows one currency at a time, with its own entries', async () => {
    const t = await open(HousesMoney, answers());
    expect(t.last(crud.getMoney)).toEqual({ from: '2026-01-01', to: '2026-04-01' });
    const ribbon = () => t.el.querySelector('app-kpi-ribbon')!.textContent!;
    expect(ribbon()).toContain('€1,300');
    expect(t.el.querySelector('.entries')!.textContent).toContain('Council');
    expect(t.el.querySelector('.entries')!.textContent).not.toContain('Villa tax');
    await t.press('AED');
    expect(ribbon()).toMatch(/AED\s14,000/);
    expect(t.el.querySelector('.entries')!.textContent).toContain('Villa tax');
    await t.press('Last year');
    expect(t.last(crud.getMoney)).toEqual({ from: '2025-01-01', to: '2026-01-01' });
    expect(t.last(crud.listAllLedger)).toEqual({ from: '2025-01-01', to: '2026-01-01' });
    expect(ribbon()).toMatch(/AED\s14,000/);
    expect(t.el.textContent).not.toMatch(/workspace|workflow|ledger/i);
  });

  it('marks a rent paid, and reads the rents and the money again', async () => {
    const t = await open(HousesMoney, answers());
    expect(t.el.querySelector('.page-lead')!.textContent).toBe('The rent of Grace is overdue.');
    expect(t.el.querySelectorAll('.rents li')).toHaveLength(2);
    await t.press('Mark paid');
    expect(t.last(crud.payRent)).toMatchObject({
      houseId: 'h1',
      id: 'n1',
      body: { dueOn: '2026-03-01' },
    });
    expect(t.count(crud.listAllTenancies)).toBe(2);
    expect(t.count(crud.getMoney)).toBe(2);
  });

  it('edits an entry in its own house, and does not read the money again while typing', async () => {
    const t = await open(HousesMoney, answers());
    await t.press('Edit');
    expect(t.el.querySelector('.facts')!.textContent).toContain('Seaside flat');
    await t.fill('Amount', '75');
    expect(t.count(crud.getMoney)).toBe(1);
    await t.press('Save');
    expect(t.last(crud.updateLedgerEntry)).toMatchObject({
      houseId: 'h1',
      id: 'e1',
      body: { amount: 75 },
    });
    expect(t.count(crud.getMoney)).toBe(2);
  });

  it('keeps the money when only the rents cannot be read', async () => {
    const t = await open(HousesMoney, answers().slice(1));
    expect(t.el.querySelector('.note')!.textContent).toContain('rents could not be loaded');
    expect(t.el.querySelector('app-kpi-ribbon')).not.toBeNull();
  });
});
