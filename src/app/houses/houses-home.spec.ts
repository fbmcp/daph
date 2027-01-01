// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// Home of a portal for own houses: the pure model, and the page drawn with its real BLoC and repository against a fake
// fbmcp-crud.

import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { parseConfig, PORTAL_CONFIG } from '../core/config';
import { accessOf } from '../testing/access';
import { CrudApi } from '../crud-api/crud-api';
import * as crud from '../crud-api/generated/functions';
import type { CalendarHouse, CalendarStay, Tenancy } from '../data/models/houses';
import type { HouseFigures, PortfolioSummary, UpcomingItem } from '../data/models/portfolio';
import { MessagesApi } from '../messages-api/messages-api';
import { homeFigures, homeRents, houseNow, needLink, needQuery, needs, nextWeek } from './home';
import { HousesHome } from './houses-home';

const figures = (over: Partial<HouseFigures> = {}): HouseFigures => ({
  id: 'h1',
  name: 'Seaside flat',
  postcode: null,
  placeId: null,
  currency: 'EUR',
  rentalMode: 'short-let',
  archived: false,
  occupancyMonth: 0.5,
  incomeMonth: 1200,
  incomeYtd: 3000,
  netYtd: 2600,
  net12m: 5000,
  roi: null,
  openTasks: 0,
  overdueTasks: 0,
  requests: 0,
  doubleBookings: 0,
  channelProblem: false,
  urgentReviews: 0,
  reviewProblems: [],
  repliesReady: 0,
  next: null,
  ...over,
});

const summary = (over: Partial<PortfolioSummary> = {}): PortfolioSummary => ({
  asOf: '2026-03-15',
  currency: 'EUR',
  currencies: ['EUR'],
  houseCount: 1,
  occupancyMonth: 0.5,
  occupancy12m: 0.4,
  incomeMonth: 1200,
  incomeLastMonth: 1000,
  incomeYtd: 3000,
  costsMonth: 100,
  costsYtd: 400,
  netYtd: 2600,
  overdueTasks: 0,
  dueSoonTasks: 0,
  checkInsWeek: 2,
  months: [],
  upcoming: [],
  houses: [figures()],
  roi: null,
  ...over,
});

const item = (over: Partial<UpcomingItem> = {}): UpcomingItem => ({
  date: '2026-03-10',
  kind: 'maintenance',
  houseId: 'h1',
  houseName: 'Seaside flat',
  itemId: 't1',
  title: 'Smoke alarms',
  overdue: true,
  ...over,
});

const stay = (over: Partial<CalendarStay> = {}): CalendarStay => ({
  id: 's1',
  kind: 'booking',
  name: 'Ada',
  from: '2026-03-14',
  to: '2026-03-17',
  tentative: false,
  channel: null,
  source: null,
  doubleBooked: false,
  ...over,
});

const row = (stays: CalendarStay[], over: Partial<CalendarHouse> = {}): CalendarHouse => ({
  id: 'h1',
  name: 'Seaside flat',
  rentalMode: 'short-let',
  stays,
  ...over,
});

const tenancy = (rents: [string, string | null][], monthlyRent = 900): Tenancy =>
  ({
    id: 'n1',
    houseId: 'h2',
    tenantName: 'Grace',
    monthlyRent,
    rents: rents.map(([dueOn, paidOn]) => ({
      dueOn,
      paidOn,
      amount: monthlyRent,
      overdue: false,
    })),
  }) as unknown as Tenancy;

describe('what Home says', () => {
  it('lists what needs the user, the most pressing first, each with the tab that solves it', () => {
    const s = summary({
      houses: [
        figures({ id: 'a', name: 'A', doubleBookings: 1 }),
        figures({ id: 'b', name: 'B', requests: 2, channelProblem: true }),
        figures({ id: 'c', name: 'C', channelProblem: true }),
      ],
      upcoming: [
        item(),
        item({ kind: 'rent', itemId: 'n1', title: 'Grace' }),
        item({ itemId: 't2', overdue: false, date: '2026-03-15' }),
      ],
    });
    expect(needs(s).map((n) => [n.text, n.houseName, n.tab])).toEqual([
      ['2 guests wait for your answer', 'B', 'platforms'],
      ['Two stays share the same nights', 'A', 'bookings'],
      ['Airbnb or Booking.com needs you', 'C', 'platforms'],
      ['Rent from Grace is overdue', 'Seaside flat', 'bookings'],
      ['Smoke alarms is overdue', 'Seaside flat', 'maintenance'],
    ]);
  });

  it('puts a danger near the top, and what repeats and the replies last', () => {
    const s = summary({
      houses: [
        figures({ id: 'a', name: 'A', repliesReady: 2, reviewProblems: ['wifi'] }),
        figures({ id: 'b', name: 'B', repliesReady: 1, urgentReviews: 1, channelProblem: true }),
      ],
      upcoming: [item()],
    });
    const found = needs(s);
    expect(found.map((n) => [n.text, n.houseName])).toEqual([
      ['A guest wrote about a danger', 'B'],
      ['Airbnb or Booking.com needs you', 'B'],
      ['Smoke alarms is overdue', 'Seaside flat'],
      ['Guests keep complaining about: Wi-Fi', 'A'],
      ['3 replies to reviews are ready to read', '2 houses'],
    ]);
    expect(found.map((n) => n.topic)).toEqual(['safety', undefined, undefined, 'wifi', undefined]);
    expect([needLink(found[0]!), needQuery(found[0]!)]).toEqual([
      ['/houses', 'b'],
      { tab: 'reviews', show: 'urgent' },
    ]);
    expect(needQuery(found[3]!)).toEqual({ tab: 'reviews', topic: 'wifi', good: false });
    expect([needLink(found[4]!), needQuery(found[4]!)]).toEqual([
      ['/reviews'],
      { show: 'replies' },
    ]);
    const one = needs(summary({ houses: [figures({ repliesReady: 1 })] }))[0]!;
    expect([one.text, needLink(one)]).toEqual([
      'A reply to a review is ready to read',
      ['/houses', 'h1'],
    ]);
  });

  it('keeps seven days, today included, without what is overdue', () => {
    const on = (date: string) => item({ itemId: date, date, overdue: false });
    const s = summary({
      upcoming: [item(), on('2026-03-15'), on('2026-03-21'), on('2026-03-22')],
    });
    expect(nextWeek(s).map((u) => u.itemId)).toEqual(['2026-03-15', '2026-03-21']);
  });

  it('counts the rents due by the end of the month, never across currencies', () => {
    const rents = homeRents(
      [
        {
          currency: 'EUR',
          tenancy: tenancy([
            ['2026-02-01', null],
            ['2026-03-31', null],
            ['2026-04-01', null],
          ]),
        },
        { currency: 'AED', tenancy: tenancy([['2026-03-01', null]], 14_000) },
        { currency: 'EUR', tenancy: tenancy([['2026-03-01', '2026-03-02']]) },
      ],
      '2026-03-15',
    );
    expect(rents.open).toEqual([
      { currency: 'EUR', amount: 1800, count: 2 },
      { currency: 'AED', amount: 14_000, count: 1 },
    ]);
    expect(rents.nextDue).toBe('2026-04-01');
  });

  it('gives each currency its own line, and the arrivals the place of the rents without tenants', () => {
    const both = [summary(), summary({ currency: 'AED', incomeMonth: 14_000, netYtd: -5 })];
    const f = homeFigures(both, null);
    expect(f.map((x) => x.id)).toEqual(['income', 'profit', 'nights', 'arrivals']);
    expect(f[0]!.lines).toHaveLength(2);
    expect(f[0]!.lines[0]!.value).toContain('€');
    expect(f[0]!.lines[1]!.value).toContain('AED');
    expect(f[1]!.lines[1]!.tone).toBe('danger');
    const paid = homeFigures([summary()], { open: [], nextDue: '2026-04-01' })[3]!;
    expect(paid.lines[0]).toMatchObject({ value: 'All paid', note: 'Next is due in 17 days' });
  });

  it('says who is in a house and who comes next', () => {
    const today = '2026-03-15';
    const next = stay({ id: 's2', name: 'Mia', from: '2026-03-19', to: '2026-03-21' });
    const later = stay({ id: 's3', name: 'Leo', from: '2026-04-01', to: '2026-04-02' });
    expect(houseNow(row([later, next, stay()]), today)).toEqual({
      now: 'Ada is here',
      next: 'Mia arrives in 4 days',
    });
    // The day a stay ends is free again, and an unconfirmed guest is not there.
    expect(houseNow(row([stay({ to: today })]), today).now).toBe('Empty tonight');
    expect(houseNow(row([stay({ tentative: true })]), today).now).toBe('Empty tonight');
    const lives = stay({ kind: 'tenancy', name: 'Grace', to: null });
    expect(houseNow(row([lives], { rentalMode: 'long-let' }), today).now).toBe('Grace lives here');
    expect(houseNow(row([], { rentalMode: 'long-let' }), today).now).toBe('No tenant');
  });
});

type Answer = (params: Record<string, string>) => unknown;

async function open(answers: [unknown, Answer][], messages?: () => Promise<unknown>) {
  const table = new Map(answers);
  const invoke = vi.fn(async (fn: unknown, params: Record<string, string> = {}) => {
    const answer = table.get(fn);
    if (!answer) throw new HttpErrorResponse({ status: 500 });
    return answer(params);
  });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: CrudApi, useValue: { invoke, configured: true } },
      accessOf('viewer'),
      ...(messages
        ? [
            {
              provide: PORTAL_CONFIG,
              useValue: parseConfig({
                crudUrl: '/gateway/houses',
                messagesUrl: '/gateway/messages',
              }),
            },
            { provide: MessagesApi, useValue: { invoke: messages } },
          ]
        : []),
    ],
  });
  const fixture = TestBed.createComponent(HousesHome);
  const settle = async () => {
    for (let i = 0; i < 6; i++) {
      fixture.detectChanges();
      await fixture.whenStable();
      await new Promise((r) => setTimeout(r, 0));
    }
  };
  await settle();
  return { el: fixture.nativeElement as HTMLElement, settle };
}

describe('Home for own houses', () => {
  it('puts guests who wait for an answer first, and does without them when they cannot be read', async () => {
    const answers: [unknown, Answer][] = [[crud.getPortfolioSummary, () => summary()]];
    const { el } = await open(answers, async () => ({ on: true, waiting: 2, total: 5 }));
    const first = el.querySelector('.needs li')!;
    expect(first.textContent).toContain('2 guests wait for your answers');
    expect(first.querySelector('a')!.getAttribute('href')).toBe('/messages?show=waiting');
    TestBed.resetTestingModule();
    const without = await open(answers, async () => {
      throw new HttpErrorResponse({ status: 0 });
    });
    expect(without.el.querySelector('h1')).not.toBeNull();
    expect(without.el.textContent).not.toContain('wait for your answers');
  });

  it('shows what needs the user, the money of every currency and who is in each house', async () => {
    const eur = summary({
      currencies: ['EUR', 'AED'],
      houseCount: 2,
      overdueTasks: 8,
      houses: [
        figures(),
        figures({ id: 'h2', name: 'City loft', rentalMode: 'long-let', currency: 'AED' }),
      ],
      upcoming: Array.from({ length: 8 }, (_, i) => item({ itemId: 't' + i })),
    });
    const { el, settle } = await open([
      [
        crud.getPortfolioSummary,
        (p) => (p['currency'] === 'AED' ? { ...eur, currency: 'AED', incomeMonth: 14_000 } : eur),
      ],
      [
        crud.getCalendar,
        () => [
          row([stay()]),
          row([stay({ kind: 'tenancy', name: 'Grace', to: null })], {
            id: 'h2',
            rentalMode: 'long-let',
          }),
        ],
      ],
      [crud.listAllTenancies, () => [tenancy([['2026-03-01', null]], 14_000)]],
    ]);
    expect(el.querySelector('h1')!.textContent).toContain('Ada');
    expect(el.querySelector('.page-lead')!.textContent).toContain('8 overdue maintenance tasks');

    const lines = () => el.querySelectorAll('.needs .what').length;
    expect(lines()).toBe(5);
    const fix = el.querySelector('.needs a')!;
    expect(fix.getAttribute('href')).toBe('/houses/h1?tab=maintenance');
    el.querySelector<HTMLButtonElement>('.needs .more button')!.click();
    await settle();
    expect(lines()).toBe(8);

    const cell = (id: string) => el.querySelector(`.cell[data-id="${id}"]`)!.textContent!;
    expect(cell('income')).toContain('€');
    expect(cell('income')).toMatch(/AED\s14,000/);
    expect(cell('rents')).toContain('1 rent not paid');
    const cards = [...el.querySelectorAll('.card')].map((c) => c.textContent!);
    expect(cards[0]).toContain('Ada is here');
    expect(cards[1]).toContain('Grace lives here');
    expect(el.textContent).not.toMatch(/workspace|workflow|pipeline|dataset|ingest|records/i);
  });

  it('makes one task for a danger, however often it is pressed, and marks it as dealt with', async () => {
    let dangers = 1;
    const saved: unknown[] = [];
    const seen: unknown[] = [];
    const { el, settle } = await open([
      [crud.getPortfolioSummary, () => summary({ houses: [figures({ urgentReviews: dangers })] })],
      [crud.listReviews, () => ({ items: [{ id: 'r1' }], total: 1 })],
      [
        crud.createMaintenance,
        (p) => {
          saved.push(p);
          return { task: {}, next: null };
        },
      ],
      [
        crud.markReviewSeen,
        (p) => {
          seen.push(p);
          dangers = 0;
        },
      ],
    ]);
    const make = el.querySelector<HTMLButtonElement>('.needs .make')!;
    make.click();
    make.click();
    await settle();
    expect(saved).toHaveLength(1);
    expect(saved[0]).toMatchObject({
      houseId: 'h1',
      body: { reviewTopic: 'safety', priority: 'urgent', dueDate: '2026-03-15' },
    });
    expect(seen).toEqual([{ id: 'r1' }]);
    expect(el.querySelector('.said')!.textContent).toContain('is a task of Seaside flat');
    expect(el.querySelector('.needs')).toBeNull();
  });

  it('asks only for a first house when there is none', async () => {
    const { el } = await open([
      [crud.getPortfolioSummary, () => summary({ houseCount: 0, houses: [], currencies: [] })],
    ]);
    expect(el.querySelector('.first a')!.getAttribute('href')).toBe('/houses?add=1');
    expect(el.querySelector('.figures')).toBeNull();
  });

  it('still draws when the calendar and the tenants cannot be read', async () => {
    const { el } = await open([[crud.getPortfolioSummary, () => summary()]]);
    expect(el.querySelector('.card h3')!.textContent).toContain('Seaside flat');
    expect(el.querySelector('.who')).toBeNull();
    expect(el.querySelector('.cell[data-id="arrivals"]')).not.toBeNull();
    expect(el.querySelector('.needs')).toBeNull();
  });

  it('offers to try again when the houses cannot be read', async () => {
    const { el } = await open([]);
    expect(el.querySelector('.error-box')!.textContent).toContain('could not be loaded');
  });
});
