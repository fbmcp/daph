// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// My houses: the pure model, the form's state, and the two pages drawn with their real BLoCs and repository against
// a fake fbmcp-crud.

import { HttpErrorResponse } from '@angular/common/http';
import { Component, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { PORTAL_CONFIG, parseConfig } from '../core/config';
import { accessOf } from '../testing/access';
import { CrudApi } from '../crud-api/crud-api';
import * as crud from '../crud-api/generated/functions';
import { HomesRepository } from '../data/homes.repository';
import type { Booking, HouseFact, MaintenanceTask, Tenancy } from '../data/models/houses';
import type { PortfolioSummary, RoiFigures } from '../data/models/portfolio';
import { reduceEditor } from './editor';
import { HouseDetail } from './house-detail';
import { HouseDetailBloc } from './house-detail.bloc';
import {
  bookingDraft,
  draftProblem,
  entryDraft,
  factDraft,
  houseDraft,
  pricesDraft,
  taskDraft,
  tenancyDraft,
} from './drafts';
import { Draft, EditorKind, FIELDS } from './fields';
import { bookingInput, doneInput, houseInput } from './inputs';
import { gridRange, monthGrid, staysOf } from './month-grid';
import { byTopic, nightText, rentText } from './record-facts';
import { change, summaryKpis, upcomingText } from './summary';
import { addDays, houseLocation, houseSize, shiftMonth, versus, when } from './words';
import { LookCloser } from '../look/look-closer';
import { MyHouses } from './my-houses';

/** A list that fits in one page. */
const listed = <T>(...items: T[]) => ({ items, total: items.length });

const summary = (over: Partial<PortfolioSummary> = {}): PortfolioSummary => ({
  asOf: '2026-03-15',
  currency: 'GBP',
  currencies: ['GBP'],
  houseCount: 1,
  occupancyMonth: 0.5,
  occupancy12m: 0.4,
  incomeMonth: 1200,
  incomeLastMonth: 1000,
  incomeYtd: 3000,
  costsMonth: 100,
  costsYtd: 400,
  netYtd: 2600,
  overdueTasks: 1,
  dueSoonTasks: 0,
  checkInsWeek: 2,
  months: Array.from({ length: 12 }, (_, i) => ({
    month: new Date(Date.UTC(2025, 3 + i, 1)).toISOString().slice(0, 7),
    income: i * 100,
    costs: 50,
    net: i * 100 - 50,
    occupancy: 0.3,
  })),
  upcoming: [
    {
      date: '2026-03-10',
      kind: 'maintenance',
      houseId: 'h1',
      houseName: 'Seaside flat',
      itemId: 't1',
      title: 'Smoke alarms',
      overdue: true,
    },
  ],
  houses: [
    {
      id: 'h1',
      name: 'Seaside flat',
      postcode: 'BN1 1AA',
      placeId: null,
      currency: 'GBP',
      rentalMode: 'short-let',
      archived: false,
      occupancyMonth: 0.5,
      incomeMonth: 1200,
      incomeYtd: 3000,
      netYtd: 2600,
      net12m: 5000,
      roi: null,
      openTasks: 1,
      overdueTasks: 1,
      requests: 0,
      doubleBookings: 0,
      channelProblem: false,
      urgentReviews: 0,
      reviewProblems: [],
      repliesReady: 0,
      next: null,
    },
  ],
  roi: null,
  ...over,
});

const roi: RoiFigures = {
  income: 13_000,
  costs: 3_000,
  net: 10_000,
  purchasePrice: 160_000,
  rate: 0.0625,
  mortgage: 6_000,
  houses: 1,
};

const house = {
  id: 'h1',
  ownership: null,
  manages: true,
  name: 'Seaside flat',
  address: '1 Shore Road',
  postcode: 'BN1 1AA',
  placeId: null,
  currency: 'GBP',
  sizeUnit: 'square-feet',
  currentValue: null,
  postcodeDistrict: 'BN1',
  neighbourhood: 'Kemptown',
  city: 'Brighton',
  country: 'United Kingdom',
  type: 'flat',
  tenure: 'leasehold',
  bedrooms: 2,
  bathrooms: 1,
  squareFeet: 650,
  yearBuilt: 1890,
  purchasePrice: 100000,
  purchaseDate: '2024-05-01',
  rentalMode: 'short-let',
  nightlyRate: 120,
  monthlyRent: null,
  minNights: null,
  maxGuests: null,
  timeZone: null,
  contactEmail: null,
  contactPhone: null,
  latitude: null,
  longitude: null,
  notes: null,
  archived: false,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
} as const;

const task: MaintenanceTask = {
  id: 't1',
  houseId: 'h1',
  title: 'Smoke alarms',
  category: 'safety',
  priority: 'normal',
  dueDate: '2026-03-10',
  status: 'planned',
  vendor: null,
  estimatedCost: 80,
  actualCost: null,
  completedOn: null,
  recurrence: 'yearly',
  notes: null,
  overdue: true,
  addedBy: null,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

// Saturday 14 March to Tuesday 17 March 2026: three nights over a week's end.
const booking: Booking = {
  forgotten: false,
  id: 'b1',
  houseId: 'h1',
  guestName: 'Ada Lovelace',
  checkIn: '2026-03-14',
  checkOut: '2026-03-17',
  guests: 2,
  channel: 'airbnb',
  grossAmount: 400,
  fees: 40,
  status: 'confirmed',
  notes: null,
  nights: 3,
  netAmount: 360,
  source: null,
  reservationCode: null,
  currency: null,
  doubleBooked: false,
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

// In the house since autumn, with no end; March is owed on the data clock's 15 March 2026.
const tenancy: Tenancy = {
  forgotten: false,
  id: 'n1',
  houseId: 'h1',
  tenantName: 'Grace Hopper',
  startsOn: '2026-03-20',
  endsOn: null,
  monthlyRent: 900,
  deposit: 1800,
  rentDay: 1,
  notes: null,
  rents: [
    { dueOn: '2026-02-01', amount: 900, paidOn: '2026-02-02', overdue: false },
    { dueOn: '2026-03-01', amount: 900, paidOn: null, overdue: true },
    { dueOn: '2026-04-01', amount: 900, paidOn: null, overdue: false },
  ],
  createdAt: '2026-01-01T00:00:00Z',
  updatedAt: '2026-01-01T00:00:00Z',
};

@Component({ template: '' })
class Blank {}

type Answer = (params: never) => unknown;

async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let i = 0; i < 4; i++) {
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r, 0));
  }
  fixture.detectChanges();
}

async function open<T>(
  component: Type<T>,
  answers: [unknown, Answer][],
  inputs: Record<string, unknown>,
  homes: Partial<HomesRepository> = { cities: async () => [] },
) {
  const table = new Map(answers);
  const calls: { fn: unknown; params: Record<string, unknown> }[] = [];
  const invoke = vi.fn(async (fn: unknown, params: Record<string, unknown> = {}) => {
    calls.push({ fn, params });
    const answer = table.get(fn);
    if (!answer) throw new HttpErrorResponse({ status: 404 });
    return answer(params as never);
  });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', component: Blank }]),
      { provide: CrudApi, useValue: { invoke, configured: true } },
      {
        provide: HomesRepository,
        useValue: homes,
      },
      { provide: PORTAL_CONFIG, useValue: parseConfig({ crudUrl: '/gateway/houses' }) },
      accessOf('customer'),
      { provide: LookCloser, useValue: { open: () => {} } },
    ],
  });
  const fixture = TestBed.createComponent(component);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  await settle(fixture);
  const el = fixture.nativeElement as HTMLElement;
  const button = (label: string) =>
    [...el.querySelectorAll('button')].find((b) => b.textContent!.trim().includes(label))!;
  return { fixture, el, calls, button };
}

describe('houses model', () => {
  it('checks a draft before it is sent', () => {
    const d = houseDraft(null);
    expect(draftProblem('house', d)).toBe('Name is required.');
    expect(draftProblem('house', { ...d, name: 'A', postcode: 'X1 1AA', bedrooms: 'two' })).toBe(
      'Bedrooms must be a number.',
    );
    const b = {
      guestName: 'Ada',
      checkIn: '2026-04-03',
      checkOut: '2026-04-03',
      grossAmount: '100',
      fees: '0',
    };
    expect(draftProblem('booking', b)).toBe('Check-out must be after check-in.');
    expect(draftProblem('booking', { ...b, checkOut: '2026-04-05', fees: '200' })).toBe(
      'Fees cannot be more than the amount paid.',
    );
  });

  it('describes where a house is and how big it is', () => {
    expect(houseLocation(house)).toBe('1 Shore Road, Kemptown, Brighton, BN1 1AA, United Kingdom');
    expect(houseSize(house)).toBe('2 bed · 1 bath · 650 sq ft · built 1890');
    const bare = { ...house, address: '', neighbourhood: null, city: null, country: null };
    expect(houseLocation(bare)).toBe('BN1 1AA');
    expect(
      houseSize({ ...house, bedrooms: null, bathrooms: null, squareFeet: null, yearBuilt: null }),
    ).toBe('');
  });

  it('reads a house from an older API that does not send the newer details', () => {
    const missing = {
      neighbourhood: undefined,
      city: undefined,
      country: undefined,
      bathrooms: undefined,
      squareFeet: undefined,
      yearBuilt: undefined,
    };
    const old = { ...house, ...missing } as unknown as typeof house;
    expect(houseLocation(old)).toBe('1 Shore Road, BN1 1AA');
    expect(houseSize(old)).toBe('2 bed');
  });

  it('turns drafts into the API inputs, empty fields as null', () => {
    const input = houseInput({
      ...houseDraft(null),
      name: ' Flat ',
      postcode: 'bn1 1aa',
      city: ' Brighton ',
      bedrooms: '2',
      size: '650',
      sizeUnit: 'square-feet',
      purchasePrice: '',
    });
    expect(input).toMatchObject({
      name: 'Flat',
      postcode: 'bn1 1aa',
      neighbourhood: null,
      city: 'Brighton',
      bedrooms: 2,
      squareFeet: 650,
      yearBuilt: null,
      purchasePrice: null,
      archived: false,
    });
    expect(
      bookingInput({
        guestName: 'Ada',
        checkIn: '2026-04-01',
        checkOut: '2026-04-03',
        grossAmount: '250.5',
        fees: '',
        guests: '',
        channel: 'direct',
        status: 'confirmed',
        notes: '',
      }),
    ).toMatchObject({ grossAmount: 250.5, fees: 0, guests: null, notes: null });
  });

  it('has a value for every field of a new record’s form, or the field would not show', () => {
    const drafts: Record<EditorKind, Draft> = {
      house: houseDraft(null),
      booking: bookingDraft(null, '2026-03-15'),
      tenancy: tenancyDraft(null, '2026-03-15'),
      prices: pricesDraft('2026-03-15'),
      task: taskDraft(null, '2026-03-15'),
      entry: entryDraft(null, '2026-03-15'),
      fact: factDraft(null),
    };
    for (const kind of Object.keys(drafts) as EditorKind[])
      expect(FIELDS[kind].filter((f) => !(f.key in drafts[kind])).map((f) => f.key)).toEqual([]);
  });

  it('marks a task done today and keeps the rest', () => {
    expect(doneInput(task, '2026-03-15')).toMatchObject({
      title: 'Smoke alarms',
      status: 'done',
      completedOn: '2026-03-15',
      recurrence: 'yearly',
      estimatedCost: 80,
    });
  });

  it('says days, changes and comparisons as text', () => {
    expect(addDays('2026-02-27', 3)).toBe('2026-03-02');
    expect(when('2026-03-15', '2026-03-15')).toBe('today');
    expect(when('2026-03-20', '2026-03-15')).toBe('in 5 days');
    expect(when('2026-03-12', '2026-03-15')).toBe('3 days ago');
    expect(change(1200, 1000)).toEqual({ text: '+20%', tone: 'ok' });
    expect(change(800, 1000)).toEqual({ text: '−20%', tone: 'danger' });
    expect(change(5, 0)).toBeNull();
    expect(versus(112_000, 100_000)).toBe('12% above');
    expect(versus(101_000, 100_000)).toBe('in line with');
    expect(upcomingText(summary().upcoming[0]!)).toBe('Smoke alarms is overdue');
  });

  it('builds the headline figures, without the house count for one house', () => {
    const all = summaryKpis(summary(), 'GBP');
    expect(all.map((k) => k.id)).toEqual(['houses', 'occupancy', 'income', 'net', 'maintenance']);
    expect(all.find((k) => k.id === 'maintenance')).toMatchObject({
      value: '1 overdue',
      tone: 'danger',
    });
    expect(summaryKpis(summary(), 'GBP', true).map((k) => k.id)).not.toContain('houses');
  });
});

describe('the return', () => {
  const pages = (s: PortfolioSummary): [unknown, Answer][] => [
    [crud.getPortfolioSummary, () => s],
    [crud.getHouse, () => house],
    [crud.getHouseSummary, () => s],
    [crud.listHouses, () => []],
    [crud.listBookings, () => listed()],
    [crud.listMaintenance, () => listed()],
    [crud.listLedger, () => listed()],
  ];
  const withRoi = (r: RoiFigures) =>
    summary({ roi: r, houses: [{ ...summary().houses[0]!, roi: r }] });

  it('is on the card and in the headline, with the net it comes from', async () => {
    const { el } = await open(MyHouses, pages(withRoi(roi)), {});
    const card = el.querySelector('a.card')!.textContent!;
    expect(card).toContain('ROI');
    expect(card).toContain('6.3%');
    expect(card).toContain('Net before mortgage');
    expect(el.querySelector('app-kpi-ribbon')!.textContent).toContain(
      '1 house, last 12 full months',
    );
  });

  it('shows the amounts behind it on the house page', async () => {
    const { el } = await open(HouseDetail, pages(withRoi(roi)), { houseId: 'h1' });
    const rows = [...el.querySelectorAll('.roi dt')].map((x) => x.textContent!.trim());
    expect(rows).toEqual([
      'Income',
      'Running costs',
      'Net',
      'Purchase price',
      'Mortgage paid',
      'Left after the mortgage',
    ]);
  });

  it('has another name without costs, and leaves out what was not entered', async () => {
    const bare = { ...roi, costs: 0, net: 13_000, rate: 0.0813, mortgage: 0 };
    const { el } = await open(HouseDetail, pages(withRoi(bare)), {
      houseId: 'h1',
      tab: 'overview',
    });
    expect(el.textContent).toContain('8.1% ROI before costs');
    const rows = [...el.querySelectorAll('.roi dt')].map((x) => x.textContent!.trim());
    expect(rows).toEqual(['Income', 'Purchase price']);
  });

  it.each([MyHouses, HouseDetail] as Type<unknown>[])(
    'says nothing at all when there is none',
    async (page) => {
      const inputs = page === HouseDetail ? { houseId: 'h1' } : {};
      const { el } = await open(page, pages(summary()), inputs);
      expect(el.textContent).toContain('Seaside flat');
      expect(el.textContent).not.toMatch(/ROI|Return/);
    },
  );
});

describe('editor state', () => {
  it('opens, changes, fails and closes', () => {
    let ed = reduceEditor(null, {
      type: 'editorOpened',
      kind: 'house',
      id: null,
      draft: { name: '' },
    });
    ed = reduceEditor(ed, { type: 'saveFailed', problem: 'Name is required.' });
    expect(ed).toMatchObject({ problem: 'Name is required.', saving: false });
    ed = reduceEditor(ed, { type: 'fieldChanged', key: 'name', value: 'Flat' });
    expect(ed).toMatchObject({ draft: { name: 'Flat' }, problem: null });
    expect(reduceEditor(ed, { type: 'editorClosed' })).toBeNull();
    expect(reduceEditor(null, { type: 'fieldChanged', key: 'x', value: 'y' })).toBeNull();
  });
});

describe('My houses page', () => {
  it('leads with what needs the user, then a card per house', async () => {
    const { el } = await open(
      MyHouses,
      [
        [crud.getPortfolioSummary, () => summary()],
        [crud.listHouses, () => []],
      ],
      {},
    );
    expect(el.querySelector('.verdict')!.textContent).toContain(
      '1 overdue maintenance task, 2 guests arrive this week',
    );
    expect(el.querySelector('.card h3')!.textContent).toContain('Seaside flat');
    expect(el.textContent).toContain('Smoke alarms is overdue');
  });

  it('asks for a first house when there is none, and opens the new house after saving', async () => {
    const { el, calls, button, fixture } = await open(
      MyHouses,
      [
        [crud.getPortfolioSummary, () => summary({ houseCount: 0, houses: [], upcoming: [] })],
        [crud.listHouses, () => []],
        [crud.createHouse, () => house],
      ],
      {},
    );
    const router = TestBed.inject(Router);
    const go = vi.spyOn(router, 'navigate');
    expect(el.textContent).toContain('Add your first house');
    button('Add a house').click();
    await settle(fixture);

    // Saving without a name is refused before anything is sent.
    (el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await settle(fixture);
    expect(el.querySelector('.problem')!.textContent).toContain('Name is required.');

    const set = (label: string, value: string) => {
      const field = [...el.querySelectorAll('label.field')].find((l) =>
        l.textContent!.includes(label),
      )!;
      const input = field.querySelector('input')!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    };
    expect(el.querySelector('form')!.textContent).not.toContain('Market area');
    set('Name', 'Seaside flat');
    set('Postcode', 'BN1 1AA');
    await settle(fixture);
    (el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await settle(fixture);

    const sent = calls.find((c) => c.fn === crud.createHouse)!;
    expect(sent.params['body']).toMatchObject({
      name: 'Seaside flat',
      postcode: 'BN1 1AA',
      type: 'flat',
    });
    expect(go).toHaveBeenCalledWith(['/houses', 'h1']);
    // No city's prices are read here, so there is no area to pick, and none is sent.
    expect(sent.params['body']).toMatchObject({ placeId: null });
  });
});

describe('the link to add a house', () => {
  it('opens the form, and leaves the address so that it opens once', async () => {
    const go = vi.spyOn(Router.prototype, 'navigate');
    const { el } = await open(
      MyHouses,
      [
        [crud.getPortfolioSummary, () => summary({ houseCount: 0, houses: [], upcoming: [] })],
        [crud.listHouses, () => []],
      ],
      { add: '1' },
    );
    expect(el.querySelector('form h2')!.textContent).toContain('Add a house');
    expect(go).toHaveBeenCalledWith(['/houses'], { replaceUrl: true });
    go.mockRestore();
  });
});

describe('what the platforms need', () => {
  it('leads My houses, and the card opens where it is solved', async () => {
    const s = summary();
    const { el } = await open(
      MyHouses,
      [
        [
          crud.getPortfolioSummary,
          () => ({ ...s, houses: [{ ...s.houses[0]!, requests: 1, doubleBookings: 2 }] }),
        ],
        [crud.listHouses, () => []],
      ],
      {},
    );
    expect(el.querySelector('.verdict')!.textContent).toContain(
      '1 guest waits for your answer, Seaside flat is double booked',
    );
    expect(el.querySelector('a.card')!.getAttribute('href')).toContain('tab=platforms');
  });
});

describe('a house page', () => {
  it('marks a task done in one click and shows the next one', async () => {
    const { el, calls, button, fixture } = await open(
      HouseDetail,
      [
        [crud.getHouse, () => house],
        [crud.getHouseSummary, () => summary()],
        [crud.listBookings, () => listed()],
        [crud.listMaintenance, () => listed(task)],
        [crud.listLedger, () => listed()],
        [
          crud.updateMaintenance,
          () => ({
            task: { ...task, status: 'done' },
            next: { ...task, id: 't2', dueDate: '2027-03-10' },
          }),
        ],
      ],
      { houseId: 'h1', tab: 'maintenance' },
    );
    expect(el.querySelector('h1')!.textContent).toContain('Seaside flat');
    expect(el.textContent).toContain('overdue');
    button('Mark done').click();
    await settle(fixture);
    const sent = calls.find((c) => c.fn === crud.updateMaintenance)!;
    expect(sent.params).toMatchObject({ houseId: 'h1', id: 't1', body: { status: 'done' } });
    expect(el.querySelector('.note')!.textContent).toContain('The next one is due 2027-03-10');
    // The figures reload after a change.
    expect(calls.filter((c) => c.fn === crud.getHouseSummary).length).toBe(2);
  });

  it('says so when the house is not the user’s', async () => {
    const { el } = await open(HouseDetail, [], { houseId: 'nope' });
    expect(el.querySelector('.error-box')!.textContent).toContain('not yours');
  });
});

describe('the bookings calendar', () => {
  it('lays a month out in Monday weeks and keeps the check-out day free', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
    const weeks = monthGrid('2026-03', staysOf([booking], []));
    // 1 March 2026 is a Sunday, so the grid runs Monday 23 February to Sunday 5 April.
    expect(weeks.length).toBe(6);
    expect(weeks[0]!.days[0]).toEqual({ iso: '2026-02-23', inMonth: false });
    expect(weeks[5]!.days[6]).toEqual({ iso: '2026-04-05', inMonth: false });
    const bars = weeks.flatMap((w, i) => w.bars.map((b) => ({ week: i, ...b, stay: b.stay.id })));
    expect(bars).toEqual([
      { week: 2, stay: 'b1', col: 5, span: 2, lane: 0, starts: true, ends: false },
      { week: 3, stay: 'b1', col: 0, span: 1, lane: 0, starts: false, ends: true },
    ]);
  });

  it('stacks a cancelled booking under the one that counts', () => {
    const cancelled = { ...booking, id: 'b0', checkIn: '2026-03-13', status: 'cancelled' } as const;
    const [week] = monthGrid('2026-03', staysOf([cancelled, booking], [])).filter(
      (w) => w.bars.length > 1,
    );
    expect(week!.lanes).toBe(2);
    expect(week!.bars.map((b) => [b.stay.id, b.lane])).toEqual([
      ['b1', 0],
      ['b0', 1],
    ]);
  });

  it('adds, edits and deletes bookings from the calendar', async () => {
    const { el, calls, button, fixture } = await open(
      HouseDetail,
      [
        [crud.getHouse, () => house],
        [crud.getHouseSummary, () => summary()],
        [crud.listBookings, () => listed(booking)],
        [crud.listTenancies, () => []],
        [crud.listMaintenance, () => listed()],
        [crud.listLedger, () => listed()],
        [crud.deleteBooking, () => undefined],
      ],
      { houseId: 'h1', tab: 'calendar' },
    );
    // The month of the data clock (15 March), not of the real today.
    expect(el.querySelector('app-booking-calendar h3')!.textContent).toContain('2026');
    expect(el.querySelectorAll('.stay').length).toBe(2);

    // A free day opens a new booking from it.
    (el.querySelector('.day[data-day="2026-03-20"]') as HTMLButtonElement).click();
    await settle(fixture);
    const inputs = () => [...el.querySelectorAll<HTMLInputElement>('form input[type="date"]')];
    expect(inputs().map((i) => i.value)).toEqual(['2026-03-20', '2026-03-22']);
    expect(el.querySelector('form h2')!.textContent).toContain('Add a booking');
    button('Cancel').click();
    await settle(fixture);

    // A booking opens its details; from there its form, which can delete it.
    (el.querySelector('.stay') as HTMLButtonElement).click();
    await settle(fixture);
    expect(el.querySelector('app-stay-details')!.textContent).toContain('Ada');
    expect(el.querySelector('form')).toBeNull();
    [...el.querySelectorAll<HTMLButtonElement>('app-stay-details button')]
      .find((b) => b.textContent!.trim() === 'Edit')!
      .click();
    await settle(fixture);
    expect(el.querySelector('form h2')!.textContent).toContain('Edit the booking');
    expect(inputs().map((i) => i.value)).toEqual(['2026-03-14', '2026-03-17']);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    (el.querySelector('form .danger') as HTMLButtonElement).click();
    await settle(fixture);
    expect(calls.find((c) => c.fn === crud.deleteBooking)!.params).toMatchObject({
      houseId: 'h1',
      id: 'b1',
    });
    expect(el.querySelector('[role="dialog"]')).toBeNull();
    // Read again after the change: the calendar's bookings and the list's.
    const read = calls.filter((c) => c.fn === crud.listBookings);
    expect(read.filter((c) => 'from' in c.params).length).toBe(2);
    expect(read.length).toBe(4);
  });
});

describe('a house with a long history', () => {
  // 1,300 nights, one guest each; the latest is tonight's.
  const nights: Booking[] = Array.from({ length: 1300 }, (_, i) => ({
    ...booking,
    id: `n${i}`,
    guestName: `Guest ${i}`,
    checkIn: addDays('2026-03-15', -i),
    checkOut: addDays('2026-03-15', 1 - i),
  }));
  /** Answers as the service does: only the days and the page that were asked for. */
  const service: Answer = (p) => {
    const [from, to] = [p['from'], p['to']] as (string | undefined)[];
    const rows = nights.filter((b) => (!from || b.checkOut > from) && (!to || b.checkIn < to));
    const [n, size] = [Number(p['page'] ?? 1), Number(p['pageSize'] ?? 100)];
    if (size > 500) throw new HttpErrorResponse({ status: 400 });
    return { items: rows.slice((n - 1) * size, n * size), total: rows.length };
  };
  const pages: [unknown, Answer][] = [
    [crud.getHouse, () => house],
    [crud.getHouseSummary, () => summary()],
    [crud.listBookings, service],
    [crud.listTenancies, () => []],
    [crud.listMaintenance, () => listed()],
    [crud.listLedger, () => listed()],
    [crud.listPrices, () => []],
  ];

  it('lists the latest bookings, says how many there are, and shows more on request', async () => {
    const { el, button, fixture } = await open(HouseDetail, pages, {
      houseId: 'h1',
      tab: 'bookings',
    });
    const rows = () => [...el.querySelectorAll('tbody tr')];
    expect(rows().length).toBe(100);
    expect(rows()[0]!.textContent).toContain('Guest 0');
    expect(el.querySelector('app-more-rows')!.textContent).toMatch(/100 of 1.?300 bookings/);
    for (let i = 0; i < 4; i++) {
      button('Show more').click();
      await settle(fixture);
    }
    expect(rows().length).toBe(1300);
    expect(new Set(rows().map((r) => r.textContent)).size).toBe(1300);
    expect(el.querySelector('app-more-rows')!.textContent!.trim()).toBe('');
  });

  it('draws tonight’s guest in the calendar, and one of years ago', async () => {
    const { el, fixture } = await open(HouseDetail, pages, { houseId: 'h1', tab: 'calendar' });
    expect(el.textContent).toContain('Guest 0');
    const bloc = fixture.debugElement.injector.get(HouseDetailBloc);
    bloc.add({ type: 'monthPicked', month: '2023-02' });
    await settle(fixture);
    expect(el.querySelectorAll('.stay').length).toBeGreaterThan(28);
  });
});

describe('a booking from a platform', () => {
  const sold: Booking = {
    ...booking,
    id: 'b2',
    source: 'Airbnb',
    reservationCode: 'HM5',
    currency: 'EUR',
    doubleBooked: true,
  };

  it('shows it whole, lets only the notes change, and says where to change the rest', async () => {
    const { el, calls, button, fixture } = await open(
      HouseDetail,
      [
        [crud.getHouse, () => house],
        [crud.getHouseSummary, () => summary()],
        [crud.listBookings, () => listed(sold)],
        [crud.listTenancies, () => []],
        [crud.listMaintenance, () => listed()],
        [crud.listLedger, () => listed()],
        [
          crud.getBookingContact,
          () => ({
            code: 'K7MD-2RXP',
            email: 'g@guest.test',
            phone: '+30 21 0',
            message: 'Late arrival',
            otherStays: [],
            maybeSame: [],
          }),
        ],
        [crud.updateBooking, () => sold],
      ],
      { houseId: 'h1', tab: 'bookings' },
    );
    const row = [...el.querySelectorAll('tbody tr')].find((r) => r.textContent!.includes('Ada'))!;
    expect(row.textContent).toContain('double booked');
    expect(row.textContent).toContain('€360');
    expect(row.textContent).not.toContain('Delete');
    expect(calls.some((c) => c.fn === crud.getBookingContact)).toBe(false);

    button('Open').click();
    await settle(fixture);
    const form = el.querySelector('form')!;
    expect(form.querySelector('h2')!.textContent).toContain('Booking from Airbnb');
    expect(form.querySelector('.facts')!.textContent).toContain('Late arrival');
    expect(form.querySelector('.facts a[href="tel:+30210"]')).not.toBeNull();
    expect(form.querySelector<HTMLAnchorElement>('.elsewhere a')!.href).toBe(
      'https://www.airbnb.com/hosting/reservations/details/HM5',
    );
    expect(form.querySelectorAll('input, select').length).toBe(0);
    expect(form.querySelector('.danger')).toBeNull();

    const notes = form.querySelector('textarea')!;
    notes.value = 'Key in the box';
    notes.dispatchEvent(new Event('input'));
    form.dispatchEvent(new Event('submit'));
    await settle(fixture);
    expect(calls.find((c) => c.fn === crud.updateBooking)!.params).toMatchObject({
      id: 'b2',
      body: { notes: 'Key in the box' },
    });
    expect(calls.filter((c) => c.fn === crud.getBookingContact).length).toBe(1);
  });

  it('marks a double booking in the calendar', () => {
    const [stay] = staysOf([sold], []);
    expect(stay).toMatchObject({ doubled: true, meta: '3n · Airbnb' });
  });
});

describe('tenants and prices', () => {
  const page = (over: [unknown, Answer][] = []): [unknown, Answer][] => [
    [crud.getHouse, () => house],
    [crud.getHouseSummary, () => summary()],
    [crud.listBookings, () => listed(booking)],
    [crud.listTenancies, () => [tenancy]],
    [crud.listMaintenance, () => listed()],
    [crud.listLedger, () => listed()],
    [
      crud.listPrices,
      () => [
        { night: '2026-03-20', price: 180, minNights: 3, own: true },
        { night: '2026-03-21', price: 120, minNights: 1, own: false },
      ],
    ],
    ...over,
  ];
  const submit = async (el: HTMLElement, fixture: ComponentFixture<unknown>) => {
    (el.querySelector('form') as HTMLFormElement).dispatchEvent(new Event('submit'));
    await settle(fixture);
  };
  const set = (el: HTMLElement, label: string, value: string) => {
    const field = [...el.querySelectorAll('label.field')].find((l) =>
      l.textContent!.includes(label),
    )!;
    const input = field.querySelector('input')!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  };

  it('draws a tenancy with no end to the end of the month', () => {
    const weeks = monthGrid('2026-03', staysOf([], [tenancy]));
    const bars = weeks.flatMap((w) => w.bars);
    expect(bars.map((b) => [b.span, b.starts, b.ends])).toEqual([
      [3, true, false],
      [7, false, false],
      [7, false, false],
    ]);
    expect(gridRange('2026-03')).toEqual({ from: '2026-02-23', to: '2026-04-05' });
  });

  it('says which rent is next, what a night costs, and what is wrong with a draft', () => {
    expect(rentText(tenancy, '2026-03-15')).toMatch(/Mar.* · overdue$/);
    expect(rentText({ ...tenancy, rents: [] }, '2026-03-15')).toBe('');
    const n = { night: '2026-03-20', price: 180, minNights: 3, own: true };
    expect(nightText(n, 'GBP')).toMatch(/180\.00 a night, at least 3 nights$/);
    expect(nightText({ ...n, price: null }, 'GBP')).toBe('');
    const d = { tenantName: 'G', startsOn: '2026-03-20', monthlyRent: '900', rentDay: '1' };
    expect(draftProblem('tenancy', { ...d, endsOn: '' })).toBeNull();
    expect(draftProblem('tenancy', { ...d, endsOn: '2026-03-20' })).toContain('must be after');
    expect(
      draftProblem('house', { ...houseDraft(null), name: 'A', longitude: '-0.12' }),
    ).toBeNull();
    const u = { ...summary().upcoming[0]!, kind: 'rent', title: 'Grace' } as const;
    expect(upcomingText(u)).toBe('Rent from Grace is overdue');
  });

  it('lists a tenant and marks the oldest unpaid rent paid', async () => {
    const { el, calls, button, fixture } = await open(
      HouseDetail,
      page([[crud.payRent, () => tenancy]]),
      { houseId: 'h1', tab: 'bookings' },
    );
    expect(el.querySelector('.tenants')!.textContent).toContain('Grace Hopper');
    expect(el.querySelector('.tenants')!.textContent).toContain('no end');
    button('Mark paid').click();
    await settle(fixture);
    expect(calls.find((c) => c.fn === crud.payRent)!.params).toMatchObject({
      houseId: 'h1',
      id: 'n1',
      body: { dueOn: '2026-03-01' },
    });
    expect(el.querySelector('.note.ok')!.textContent).toContain('Grace Hopper is paid');
    // The rent is in the ledger too.
    expect(calls.filter((c) => c.fn === crud.listLedger).length).toBe(2);
    expect(calls.filter((c) => c.fn === crud.listTenancies).length).toBe(2);
  });

  it('shows tenants and prices in the calendar, and reads the prices of its days only then', async () => {
    const { el, calls, fixture } = await open(HouseDetail, page(), {
      houseId: 'h1',
      tab: 'bookings',
    });
    expect(calls.some((c) => c.fn === crud.listPrices)).toBe(false);
    expect(el.querySelector('app-booking-calendar')).toBeNull();
    fixture.componentRef.setInput('tab', 'calendar');
    await settle(fixture);
    expect(calls.find((c) => c.fn === crud.listPrices)!.params).toEqual({
      houseId: 'h1',
      from: '2026-02-23',
      to: '2026-04-05',
    });
    const cell = (iso: string) => el.querySelector(`.day[data-day="${iso}"] .price`);
    expect(cell('2026-03-20')!.textContent).toContain('180');
    expect(cell('2026-03-20')!.classList).toContain('own');
    expect(cell('2026-03-21')!.classList).not.toContain('own');
    expect(cell('2026-03-22')).toBeNull();
    (el.querySelector('.stay.tenancy') as HTMLButtonElement).click();
    await settle(fixture);
    const card = el.querySelector('app-stay-details')!;
    expect(card.textContent).toContain('Grace Hopper');
    expect(card.textContent).toContain('Mark paid');
  });

  it('sets prices for a range, and shows why a tenant cannot move in', async () => {
    const { el, calls, button, fixture } = await open(
      HouseDetail,
      page([
        [crud.setPrices, () => []],
        [
          crud.createTenancy,
          () => {
            throw new HttpErrorResponse({ status: 409, error: 'These nights overlap Ada.' });
          },
        ],
      ]),
      { houseId: 'h1', tab: 'calendar' },
    );
    button('Set prices').click();
    await settle(fixture);
    set(el, 'First night', '2026-04-01');
    set(el, 'Last night', '2026-04-30');
    await submit(el, fixture);
    expect(el.querySelector('.problem')!.textContent).toContain('Give a price');
    set(el, 'Price a night', '150');
    await settle(fixture);
    await submit(el, fixture);
    expect(calls.find((c) => c.fn === crud.setPrices)!.params['body']).toEqual({
      from: '2026-04-01',
      to: '2026-04-30',
      nights: 'all',
      price: 150,
      minNights: null,
      reset: false,
    });
    expect(calls.filter((c) => c.fn === crud.listPrices).length).toBe(2);

    button('Add a tenant').click();
    await settle(fixture);
    set(el, 'Tenant', 'Alan');
    set(el, 'Monthly rent', '800');
    await settle(fixture);
    await submit(el, fixture);
    expect(el.querySelector('.problem')!.textContent).toContain('These nights overlap Ada.');
  });

  it('opens on the overview, and so does a link to a tab the house does not have', async () => {
    for (const tab of [undefined, 'nothing']) {
      const { el, calls } = await open(HouseDetail, page(), { houseId: 'h1', tab });
      expect(el.querySelector('.tabs a.on')!.textContent).toContain('Overview');
      expect(el.querySelector('app-money-chart')).not.toBeNull();
      expect(calls.some((c) => c.fn === crud.listPrices)).toBe(false);
      TestBed.resetTestingModule();
    }
  });

  it('reads a tenant’s contact when the form opens from the list, and saves a change to it', async () => {
    const { el, calls, fixture } = await open(
      HouseDetail,
      page([
        [
          crud.getTenancyContact,
          () => ({
            code: 'T7MD-2RXP',
            email: null,
            phone: '+44 7700 900123',
            message: null,
            otherStays: [],
            maybeSame: [],
          }),
        ],
        [crud.updateTenancy, () => tenancy],
      ]),
      { houseId: 'h1', tab: 'bookings' },
    );
    expect(calls.some((c) => c.fn === crud.getTenancyContact)).toBe(false);
    [...el.querySelectorAll<HTMLButtonElement>('.tenants button')]
      .find((b) => b.textContent!.trim() === 'Edit')!
      .click();
    await settle(fixture);
    set(el, 'Email', 'grace@example.test');
    await submit(el, fixture);
    expect(calls.find((c) => c.fn === crud.updateTenancy)!.params).toMatchObject({
      id: 'n1',
      body: { contact: { phone: '+44 7700 900123', email: 'grace@example.test' } },
    });
  });

  it('adds a tenant from a free day of a long let', async () => {
    const { el, button, fixture } = await open(
      HouseDetail,
      page([[crud.getHouse, () => ({ ...house, rentalMode: 'long-let', monthlyRent: 950 })]]),
      { houseId: 'h1', tab: 'calendar' },
    );
    (el.querySelector('.day[data-day="2026-03-10"]') as HTMLButtonElement).click();
    await settle(fixture);
    expect(el.querySelector('form h2')!.textContent).toContain('Add a tenant');
    const values = [...el.querySelectorAll<HTMLInputElement>('form input')].map((i) => i.value);
    expect(values).toEqual(['', '', '', '2026-03-10', '', '950', '1', '']);
  });

  it('says on My houses that a rent is overdue', async () => {
    const late = { ...summary().upcoming[0]!, kind: 'rent', title: 'Grace' };
    const card = { ...summary().houses[0]!, overdueTasks: 0 };
    const s = {
      ...summary(),
      overdueTasks: 0,
      checkInsWeek: 0,
      upcoming: [late],
      houses: [card],
    };
    const { el } = await open(
      MyHouses,
      [
        [crud.getPortfolioSummary, () => s],
        [crud.listHouses, () => []],
      ],
      {},
    );
    expect(el.querySelector('.verdict')!.textContent).toContain('1 overdue rent.');
    expect(el.querySelector('.card .state')!.textContent).toContain('1 overdue');
  });
});

describe('what guests and tenants should know', () => {
  const fact = (over: Partial<HouseFact> = {}): HouseFact => ({
    id: 'f1',
    houseId: 'h1',
    text: 'One space in the garage.',
    question: 'Is there parking?',
    caveat: 'Vans do not fit.',
    topic: 'Parking',
    audience: 'anyone',
    createdAt: '2026-03-01T00:00:00Z',
    updatedAt: '2026-03-01T00:00:00Z',
    ...over,
  });
  const page = (items: HouseFact[], over: [unknown, Answer][] = []): [unknown, Answer][] => [
    [crud.getHouse, () => house],
    [crud.getHouseSummary, () => summary()],
    [crud.listBookings, () => listed()],
    [crud.listTenancies, () => []],
    [crud.listMaintenance, () => listed()],
    [crud.listLedger, () => listed()],
    [crud.listFacts, () => ({ items, used: 1200, limit: 5000 })],
    ...over,
  ];
  const type = (el: HTMLElement, label: string, value: string) => {
    const field = [...el.querySelectorAll('form label.field')].find((l) =>
      l.textContent!.includes(label),
    )!;
    const input = field.querySelector<HTMLInputElement | HTMLTextAreaElement>('input, textarea')!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  };
  const submit = async (el: HTMLElement, fixture: ComponentFixture<unknown>) => {
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    await settle(fixture);
  };

  it('puts the entries of a topic together, however it is written, and those without one first', () => {
    const groups = byTopic([
      fact(),
      fact({ id: 'f2', topic: null }),
      fact({ id: 'f3', topic: 'parking' }),
    ]);
    expect(groups.map((g) => [g.topic, g.facts.map((f) => f.id)])).toEqual([
      ['', ['f2']],
      ['Parking', ['f1', 'f3']],
    ]);
  });

  it('is on the overview, with no tab of its own', async () => {
    const { el } = await open(HouseDetail, page([fact()]), { houseId: 'h1' });
    const section = el.querySelector('app-good-to-know')!;
    expect(section.textContent).toContain('Is there parking?');
    expect(section.textContent).toContain('Vans do not fit.');
    expect(section.textContent).toContain('Anyone who asks');
    expect(section.textContent).toContain('1,200 of 5,000 characters');
    expect(el.querySelector('.tabs')!.textContent).not.toContain('Good to know');
  });

  it('starts empty, and a fact alone is enough, kept to confirmed guests and tenants', async () => {
    const { el, calls, button, fixture } = await open(
      HouseDetail,
      page([], [[crud.createFact, () => fact()]]),
      { houseId: 'h1' },
    );
    const section = el.querySelector('app-good-to-know')!;
    expect(section.textContent).toContain('Add what guests and tenants often ask');
    expect(section.textContent).not.toContain('characters');
    button('+ Add').click();
    await settle(fixture);
    await submit(el, fixture);
    expect(el.querySelector('.problem')!.textContent).toContain('is required');
    type(el, 'What people should know', 'The lift is small.');
    await settle(fixture);
    await submit(el, fixture);
    expect(calls.find((c) => c.fn === crud.createFact)!.params).toEqual({
      houseId: 'h1',
      body: {
        text: 'The lift is small.',
        question: null,
        caveat: null,
        topic: null,
        audience: 'booked',
      },
    });
    expect(calls.filter((c) => c.fn === crud.listFacts).length).toBe(2);
    // It moves no figure.
    expect(calls.filter((c) => c.fn === crud.getHouseSummary).length).toBe(1);
  });

  it('says why an entry does not fit, and keeps what was typed', async () => {
    const problem = 'This is 12 characters too long.';
    const refuse = () => {
      throw new HttpErrorResponse({ status: 409, error: problem });
    };
    const { el, button, fixture } = await open(
      HouseDetail,
      page([fact()], [[crud.updateFact, refuse]]),
      { houseId: 'h1' },
    );
    el.querySelector<HTMLButtonElement>('app-good-to-know li button')!.click();
    await settle(fixture);
    type(el, 'What people should know', 'Long');
    await settle(fixture);
    await submit(el, fixture);
    expect(el.querySelector('.problem')!.textContent).toBe(problem);
    expect(el.querySelector('form textarea')).toHaveProperty('value', 'Long');
    expect(button('Delete')).toBeDefined();
  });

  it('offers to delete the house only to the one who manages it', async () => {
    const actions = async (more: object) => {
      TestBed.resetTestingModule();
      const own = [[crud.getHouse, () => ({ ...house, ...more })]] as Parameters<typeof page>[1];
      const { el } = await open(HouseDetail, page([], own), { houseId: 'h1' });
      return el.querySelector('header.head')!.textContent!;
    };
    expect(await actions({})).toContain('Delete');
    const shared = await actions({ ownership: 'o1', manages: false });
    expect(shared).toContain('owned together');
    expect(shared).not.toContain('Delete');
  });

  it('shows the first five, and all on request', async () => {
    const many = Array.from({ length: 7 }, (_, i) => fact({ id: 'f' + i, text: 'Fact ' + i }));
    const { el, button, fixture } = await open(HouseDetail, page(many), { houseId: 'h1' });
    const rows = () => el.querySelectorAll('app-good-to-know li').length;
    expect(rows()).toBe(5);
    button('Show all 7').click();
    await settle(fixture);
    expect(rows()).toBe(7);
    button('Show fewer').click();
    await settle(fixture);
    expect(rows()).toBe(5);
  });

  it('can be read again when it failed, and the rest of the page still draws', async () => {
    let fail = true;
    const answer = () => {
      if (fail) throw new HttpErrorResponse({ status: 500 });
      return { items: [fact()], used: 60, limit: 5000 };
    };
    const { el, button, fixture } = await open(HouseDetail, page([], [[crud.listFacts, answer]]), {
      houseId: 'h1',
    });
    expect(el.querySelector('app-good-to-know')!.textContent).toContain('could not be loaded');
    expect(el.querySelector('app-money-chart')).not.toBeNull();
    fail = false;
    button('Try again').click();
    await settle(fixture);
    expect(el.querySelector('app-good-to-know')!.textContent).toContain('Is there parking?');
  });
});

describe('when fbmcp-crud fails', () => {
  it('a house page still draws when one of its lists fails', async () => {
    const { el } = await open(
      HouseDetail,
      [
        [crud.getHouse, () => house],
        [crud.getHouseSummary, () => summary()],
        [crud.listMaintenance, () => listed(task)],
        [crud.listLedger, () => listed()],
      ],
      { houseId: 'h1', tab: 'bookings' },
    );
    expect(el.querySelector('h1')!.textContent).toContain('Seaside flat');
    expect(el.querySelector('.error-box')!.textContent).toContain('bookings and tenants could not');
    expect(el.textContent).not.toContain('No bookings yet.');
  });

  it('the bookings tab keeps the tenants when only the bookings fail, and tries again', async () => {
    let down = true;
    const { el, button, fixture } = await open(
      HouseDetail,
      [
        [crud.getHouse, () => house],
        [crud.getHouseSummary, () => summary()],
        [
          crud.listBookings,
          () => {
            if (down) throw new HttpErrorResponse({ status: 503 });
            return listed();
          },
        ],
        [crud.listTenancies, () => [tenancy]],
        [crud.listMaintenance, () => listed()],
        [crud.listLedger, () => listed()],
      ],
      { houseId: 'h1', tab: 'bookings' },
    );
    expect(el.querySelector('.error-box')!.textContent).toContain('The bookings could not be');
    expect(el.querySelector('.tenants')!.textContent).toContain('Grace Hopper');
    expect(el.textContent).not.toContain('No bookings yet.');

    down = false;
    button('Try again').click();
    await settle(fixture);
    expect(el.querySelector('.error-box')).toBeNull();
    expect(el.textContent).toContain('No bookings yet.');
  });

  it('a calendar that cannot read its stays says so instead of showing free nights', async () => {
    let down = true;
    const { el, button, fixture } = await open(
      HouseDetail,
      [
        [crud.getHouse, () => house],
        [crud.getHouseSummary, () => summary()],
        [crud.listBookings, () => listed(booking)],
        [
          crud.listTenancies,
          () => {
            if (down) throw new HttpErrorResponse({ status: 503 });
            return [tenancy];
          },
        ],
        [crud.listMaintenance, () => listed()],
        [crud.listLedger, () => listed()],
        [crud.listPrices, () => []],
      ],
      { houseId: 'h1', tab: 'calendar' },
    );
    expect(el.querySelector('.error-box')!.textContent).toContain('could not be loaded');
    expect(el.querySelector('app-booking-calendar')).toBeNull();

    down = false;
    button('Try again').click();
    await settle(fixture);
    expect(el.querySelector('.error-box')).toBeNull();
    expect(el.querySelector('.stay.tenancy')).not.toBeNull();
  });

  it('My houses offers to try again', async () => {
    const { el } = await open(MyHouses, [], {});
    expect(el.querySelector('.error-box')!.textContent).toContain('could not be loaded');
  });
});
