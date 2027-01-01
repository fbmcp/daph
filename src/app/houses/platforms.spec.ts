// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The platforms tab and the calendar of all houses, with their real BLoCs and repository against a fake fbmcp-crud.

import { HttpErrorResponse } from '@angular/common/http';
import { Component, inject, input, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PORTAL_CONFIG, parseConfig } from '../core/config';
import { CrudApi } from '../crud-api/crud-api';
import * as crud from '../crud-api/generated/functions';
import type { CalendarHouse, OtherStay, StayContact } from '../data/models/houses';
import type { PlatformRequest, PlatformStatus } from '../data/models/platforms';
import { HousePlatforms } from './house-platforms';
import { HousePlatformsBloc } from './house-platforms.bloc';
import { HousesCalendar } from './houses-calendar';
import { barsBetween } from './month-grid';
import { dayRow } from './stay';
import {
  accountPageUrl,
  accountText,
  platformVerdict,
  requestFacts,
  showsPlatforms,
} from './platforms-model';

/** A list that fits in one page. */
const listed = <T>(...items: T[]) => ({ items, total: items.length });

const status = (over: Partial<PlatformStatus> = {}): PlatformStatus => ({
  available: true,
  state: 'open',
  ready: true,
  live: true,
  waiting: false,
  lastSentAt: null,
  lastReceivedAt: null,
  lastCheckedAt: null,
  error: null,
  missing: [],
  accounts: [],
  requests: [],
  ...over,
});

const request: PlatformRequest = {
  id: 'r1',
  kind: 'booking',
  guestName: 'Ida Lund',
  checkIn: '2026-03-20',
  checkOut: '2026-03-23',
  guests: 2,
  amount: 420.5,
  currency: 'EUR',
  answerBy: null,
  clash: null,
};

@Component({ template: '' })
class Blank {}

@Component({
  imports: [HousePlatforms],
  providers: [HousePlatformsBloc],
  template: `<app-house-platforms today="2026-03-15" (editHouse)="edits = edits + 1" />`,
})
class Host {
  readonly houseId = input('h1');
  edits = 0;
  private readonly bloc = inject(HousePlatformsBloc);
  ngOnInit(): void {
    this.bloc.add({ type: 'opened', houseId: this.houseId() });
  }
}

async function draw<T>(
  component: Type<T>,
  answers: [unknown, (p: Record<string, unknown>) => unknown][],
  inputs: Record<string, unknown> = {},
  messagesUrl = '',
) {
  const table = new Map(answers);
  const calls: { fn: unknown; params: Record<string, unknown> }[] = [];
  const invoke = async (fn: unknown, params: Record<string, unknown> = {}) => {
    calls.push({ fn, params });
    const answer = table.get(fn);
    if (!answer) throw new HttpErrorResponse({ status: 404 });
    return answer(params);
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', component: Blank }]),
      { provide: CrudApi, useValue: { invoke, configured: true } },
      {
        provide: PORTAL_CONFIG,
        useValue: parseConfig({ crudUrl: '/gateway/houses', messagesUrl }),
      },
    ],
  });
  const fixture = TestBed.createComponent(component);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      fixture.detectChanges();
      await new Promise((r) => setTimeout(r));
    }
    fixture.detectChanges();
  };
  await settle();
  const el = fixture.nativeElement as HTMLElement;
  const press = async (text: string) => {
    [...el.querySelectorAll('button')].find((b) => b.textContent!.trim().includes(text))!.click();
    await settle();
  };
  return {
    fixture,
    el,
    calls,
    press,
    settle,
    of: (fn: unknown) => calls.filter((c) => c.fn === fn),
  };
}

afterEach(() => vi.restoreAllMocks());

describe('platforms model', () => {
  it('says in one sentence how the house stands', () => {
    const account = { id: 'a', platform: 'Airbnb', state: 'selling', error: null } as const;
    expect(platformVerdict(status({ state: null }))).toContain('not on Airbnb');
    expect(platformVerdict(status({ ready: false }))).toContain('being set up');
    expect(platformVerdict(status())).toContain('Link your');
    expect(
      platformVerdict(
        status({ accounts: [account, { ...account, id: 'b', platform: 'Booking.com' }] }),
      ),
    ).toBe('The house is on Airbnb and Booking.com.');
    expect(platformVerdict(status({ accounts: [{ ...account, state: 'reading' }] }))).toContain(
      'being read',
    );
    expect(platformVerdict(status({ accounts: [{ ...account, state: 'off' }] }))).toContain(
      'one more step',
    );
    expect(accountText({ ...account, state: 'wrong-amount' }).help).toContain('Payout Amount');
    expect(accountText({ ...account, error: 'No answer.' }).word).toBe('Problem');
  });

  it('offers the platforms for short stays only, or while the house is on them', () => {
    expect(showsPlatforms(null, 'short-let')).toBe(false);
    expect(showsPlatforms(status({ available: false }), 'short-let')).toBe(false);
    expect(showsPlatforms(status({ state: null }), 'short-let')).toBe(true);
    expect(showsPlatforms(status({ state: null }), 'long-let')).toBe(false);
    expect(showsPlatforms(status({ state: 'open' }), 'long-let')).toBe(true);
  });

  it('opens only the https account page', () => {
    const good = 'https://staging.channex.io/auth/exchange?oauth_session_key=x';
    expect(accountPageUrl(good)).toBe(good);
    expect(accountPageUrl('http://staging.channex.io/auth/exchange')).toBeNull();
    expect(accountPageUrl('javascript:alert(1)')).toBeNull();
    expect(accountPageUrl('https://staging.channex.io/other')).toBeNull();
  });

  it('says what a guest asks for, also when the dates are unknown', () => {
    const now = new Date('2026-03-15T10:00:00Z');
    expect(requestFacts(request, '2026-03-15', now)).toMatch(
      /20.* → .*23.* · 2 guests · .*420\.50/,
    );
    expect(
      requestFacts({ ...request, checkIn: null, guests: null, amount: null }, '2026-03-15', now),
    ).toBe('See the dates on Airbnb');
  });

  it('draws stays over a month, cut at its ends', () => {
    const { bars, lanes } = barsBetween(
      [
        { from: '2026-02-20', to: '2026-03-03' },
        { from: '2026-03-02', to: '2026-03-05' },
        { from: '2026-03-30', to: null },
      ],
      '2026-03-01',
      '2026-04-01',
    );
    expect(bars.map((b) => [b.col, b.span, b.lane, b.starts, b.ends])).toEqual([
      [0, 2, 0, false, true],
      [1, 3, 1, true, true],
      [29, 2, 0, true, false],
    ]);
    expect(lanes).toBe(2);
  });
});

describe('the platforms tab', () => {
  it('names the missing details and opens the form for them', async () => {
    const { fixture, el, press } = await draw(Host, [
      [
        crud.getChannel,
        () =>
          status({
            state: null,
            ready: false,
            missing: [{ field: 'timeZone', text: 'Pick a time zone.' }],
          }),
      ],
    ]);
    expect(el.textContent).toContain('Pick a time zone.');
    expect(el.textContent).not.toContain('Put it on the platforms');
    await press('Add them');
    expect(fixture.componentInstance.edits).toBe(1);
  });

  it('connects, opens the account page in a closed-off frame, and asks for news when it closes', async () => {
    let now = status({ state: null, ready: false });
    const { el, press, of } = await draw(Host, [
      [crud.getChannel, () => now],
      [crud.openChannel, () => (now = status())],
      [
        crud.linkChannelAccount,
        () => ({ url: 'https://staging.channex.io/auth/exchange?oauth_session_key=once' }),
      ],
      [crud.checkChannel, () => undefined],
    ]);
    await press('Put it on the platforms');
    await press('Link an account');
    const frame = el.querySelector('iframe')!;
    expect(frame.src).toContain('oauth_session_key=once');
    expect(frame.getAttribute('sandbox')).not.toContain('top-navigation');
    await press('Done');
    expect(el.querySelector('iframe')).toBeNull();
    expect(of(crud.checkChannel)).toHaveLength(1);
  });

  it('does not open an address that is not the account page', async () => {
    const { el, press } = await draw(Host, [
      [crud.getChannel, () => status()],
      [crud.linkChannelAccount, () => ({ url: 'javascript:alert(1)' })],
    ]);
    await press('Link an account');
    expect(el.querySelector('iframe')).toBeNull();
    expect(el.textContent).toContain('not safe');
  });

  it('answers guests: yes after a question, no with a reason', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    let now = status({
      requests: [request, { ...request, id: 'r2', guestName: 'Bo', clash: 'Ada stays then.' }],
    });
    const { el, press, of } = await draw(Host, [
      [crud.getChannel, () => now],
      [
        crud.answerChannelRequest,
        (p) => {
          now = { ...now, requests: now.requests.filter((r) => r.id !== p['requestId']) };
        },
      ],
    ]);
    expect(el.textContent).toContain('2 guests wait for your answer');
    const accept = [...el.querySelectorAll('button')].filter((b) =>
      b.textContent!.includes('Accept'),
    );
    expect(accept.map((b) => b.disabled)).toEqual([false, true]);
    await press('Accept');
    expect(of(crud.answerChannelRequest)[0]!.params).toMatchObject({
      requestId: 'r1',
      body: { accept: true },
    });
    await press('Decline');
    const text = el.querySelector('textarea')!;
    text.value = 'Sorry, taken.';
    text.dispatchEvent(new Event('input'));
    await press('Send the no');
    expect(of(crud.answerChannelRequest)[1]!.params).toMatchObject({
      requestId: 'r2',
      body: { accept: false, reason: 'dates-not-available', message: 'Sorry, taken.' },
    });
    expect(el.textContent).not.toContain('for your answer');
  });

  it('says why an answer did not go through', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { el, press } = await draw(Host, [
      [crud.getChannel, () => status({ requests: [request] })],
      [
        crud.answerChannelRequest,
        () => {
          throw new HttpErrorResponse({ status: 409, error: 'It was already decided on Airbnb.' });
        },
      ],
    ]);
    await press('Accept');
    expect(el.textContent).toContain('It was already decided on Airbnb.');
  });
});

describe('the calendar of all houses', () => {
  const houses: CalendarHouse[] = [
    {
      id: 'h1',
      name: 'Seaside flat',
      rentalMode: 'short-let',
      stays: [
        {
          id: 'b1',
          kind: 'booking',
          name: 'Ada',
          from: '2026-03-14',
          to: '2026-03-17',
          tentative: false,
          channel: 'airbnb',
          source: 'Airbnb',
          doubleBooked: true,
        },
        {
          id: 'b2',
          kind: 'booking',
          name: 'Ben',
          from: '2026-03-16',
          to: '2026-03-18',
          tentative: false,
          channel: 'direct',
          source: null,
          doubleBooked: true,
        },
      ],
    },
    {
      id: 'h2',
      name: 'City loft',
      rentalMode: 'long-let',
      stays: [
        {
          id: 't1',
          kind: 'tenancy',
          name: 'Grace',
          from: '2026-01-01',
          to: null,
          tentative: false,
          channel: null,
          source: null,
          doubleBooked: false,
        },
      ],
    },
  ];

  const booking = {
    id: 'b1',
    houseId: 'h1',
    guestName: 'Ada',
    checkIn: '2026-03-14',
    checkOut: '2026-03-17',
    nights: 3,
    guests: 2,
    channel: 'direct',
    grossAmount: 400,
    fees: 40,
    netAmount: 360,
    status: 'confirmed',
    notes: 'Late arrival',
    source: null,
    reservationCode: null,
    currency: null,
    doubleBooked: true,
  };
  const tenancy = {
    id: 't1',
    houseId: 'h2',
    tenantName: 'Grace',
    startsOn: '2026-01-01',
    endsOn: null,
    monthlyRent: 900,
    deposit: null,
    rentDay: 1,
    notes: null,
    rents: [{ dueOn: '2026-03-01', amount: 900, paidOn: null, overdue: true }],
  };
  const contact: StayContact = {
    code: 'K7MD-2RXP',
    email: null,
    phone: '+44 7700 900123',
    message: null,
    otherStays: [],
    maybeSame: [],
  };
  const otherStay: OtherStay = {
    id: 'b9',
    kind: 'booking',
    houseId: 'h2',
    houseName: 'Villa',
    name: 'Ada L',
    from: '2025-07-01',
    to: '2025-07-05',
    cancelled: false,
  };
  type Answers = Parameters<typeof draw>[1];
  const open = async (over: Answers = [], messagesUrl = '') => {
    const page = await draw(
      HousesCalendar,
      [
        [
          crud.getPortfolioSummary,
          () => ({ asOf: '2026-03-15', houses: [{ id: 'h1', currency: 'EUR' }] }),
        ],
        [crud.getCalendar, () => houses],
        [crud.listBookings, () => listed(booking)],
        [crud.listTenancies, () => [tenancy]],
        [crud.getBookingContact, () => contact],
        [crud.getHouse, () => ({ id: 'h2', monthlyRent: 950 })],
        ...over,
      ],
      {},
      messagesUrl,
    );
    const { el, settle } = page;
    const click = async (selector: string) => {
      el.querySelector<HTMLElement>(selector)!.click();
      await settle();
    };
    const values = () =>
      [...el.querySelectorAll<HTMLInputElement>('form input')].map((i) => i.value);
    const type = async (label: string, value: string, event = 'input') => {
      const field = [...el.querySelectorAll('label.field')].find((l) =>
        l.textContent!.includes(label),
      )!;
      const input = field.querySelector<HTMLInputElement>('input, select, textarea')!;
      input.value = value;
      input.dispatchEvent(new Event(event));
      await settle();
    };
    const submit = async () => {
      el.querySelector('form')!.dispatchEvent(new Event('submit'));
      await settle();
    };
    return { ...page, click, values, type, submit };
  };

  it('opens a few days before today, moves by a week and keeps the old days until the new ones are read', async () => {
    let release = () => {};
    let slow = false;
    const { el, press, of, settle, click } = await open([
      [
        crud.getCalendar,
        () => (slow ? new Promise<CalendarHouse[]>((r) => (release = () => r(houses))) : houses),
      ],
    ]);
    // Two weeks from 12 March, and the night before them.
    expect(of(crud.getCalendar)[0]!.params).toEqual({ from: '2026-03-11', to: '2026-03-26' });
    expect(el.querySelectorAll('a.name')).toHaveLength(2);
    expect(el.querySelectorAll('.date')).toHaveLength(14);
    expect(el.querySelector('.date.today i')!.textContent).toBe('15');

    slow = true;
    await click('[aria-label="Later"]');
    expect(of(crud.getCalendar)[1]!.params).toEqual({ from: '2026-03-18', to: '2026-04-02' });
    expect(el.querySelector('.skeleton')).toBeNull();
    expect(el.querySelector('.scroll.old .date i')!.textContent).toBe('12');
    release();
    await settle();
    expect(el.querySelector('.scroll.old')).toBeNull();
    expect(el.querySelector('.date i')!.textContent).toBe('19');

    slow = false;
    await press('Today');
    await press('Month');
    expect(el.querySelectorAll('.date')).toHaveLength(31);
  });

  it('opens a booking over the calendar, with the stay it clashes with', async () => {
    const { el, click, of } = await open();
    expect(el.querySelector('.stay')!.textContent).toContain('Airbnb');
    await click('button.stay');
    const card = el.querySelector('[role="dialog"]')!;
    expect(card.textContent).toContain('Seaside flat · Airbnb · Confirmed');
    expect(card.textContent).toContain('3 nights');
    expect(card.textContent).toContain('€360');
    expect(card.textContent).toContain('Late arrival');
    expect(card.querySelector('.clash')!.textContent).toContain('Ben');
    expect(card.querySelector('.to-house')!.getAttribute('href')).toBe('/houses/h1?tab=bookings');
    expect(card.textContent).toMatch(/Phone\s*\+44 7700 900123/);
    expect(card.textContent).toMatch(/Code\s*K7MD-2RXP/);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    await click('h1');
    expect(el.querySelector('[role="dialog"]')).toBeNull();
  });

  it('edits a booking and stays on the calendar; Cancel goes back to the details', async () => {
    const { el, click, press, type, submit, of } = await open([
      [crud.updateBooking, () => booking],
    ]);
    await click('button.stay');
    await press('Edit');
    expect(el.querySelector('app-stay-details')).toBeNull();
    expect(el.querySelector('form .facts')!.textContent).toContain('Seaside flat');
    await press('Cancel');
    expect(el.querySelector('app-stay-details')).not.toBeNull();
    await press('Edit');
    await type('Guest', 'Ada L');
    await submit();
    expect(of(crud.updateBooking)[0]!.params).toMatchObject({
      houseId: 'h1',
      id: 'b1',
      body: { guestName: 'Ada L' },
    });
    expect(el.querySelector('[role="dialog"]')).toBeNull();
    expect(el.querySelector('.note.ok')!.textContent).toContain('saved');
    expect(of(crud.getCalendar)).toHaveLength(2);
  });

  it('fills in the contact when it comes, and never saves over one that was not read', async () => {
    let answer = () => {};
    const { el, click, press, type, submit, of } = await open([
      [
        crud.getBookingContact,
        () => new Promise<StayContact>((done) => (answer = () => done(contact))),
      ],
      [crud.updateBooking, () => booking],
    ]);
    const field = (label: string) =>
      [...el.querySelectorAll('label.field')]
        .find((l) => l.textContent!.includes(label))
        ?.querySelector('input');
    await click('button.stay');
    await press('Edit');
    expect(field('Phone')).toBeUndefined();
    await submit();
    expect(of(crud.updateBooking)[0]!.params).toMatchObject({ body: { contact: null } });

    await click('button.stay');
    await press('Edit');
    await type('Guest', 'Ada L');
    answer();
    await click('form h2');
    expect(field('Phone')!.value).toBe('+44 7700 900123');
    expect(field('Guest')!.value).toBe('Ada L');
    await type('Phone', '07700 900123');
    await submit();
    expect(el.querySelector('.problem')!.textContent).toContain('country code');
    await type('Phone', '');
    await type('Email', 'ada at home');
    await submit();
    expect(el.querySelector('.problem')!.textContent).toContain('name@example.com');
    await type('Email', 'ada@example.test');
    await submit();
    expect(of(crud.updateBooking)[1]!.params).toMatchObject({
      body: { guestName: 'Ada L', contact: { phone: null, email: 'ada@example.test' } },
    });
  });

  it('asks whether someone is the same person, and takes it back', async () => {
    const { el, click, press, of } = await open([
      [crud.getBookingContact, () => ({ ...contact, maybeSame: [otherStay] })],
      [crud.setBookingSamePerson, () => ({ ...contact, otherStays: [otherStay] })],
      [crud.setBookingOtherPerson, () => ({ ...contact, maybeSame: [otherStay] })],
    ]);
    await click('button.stay');
    const card = () => el.querySelector('app-stay-details')!.textContent!;
    expect(card()).toContain('Is this the same person?');
    expect(card()).toContain('Ada L · Villa');
    await press('Same person');
    expect(of(crud.setBookingSamePerson)[0]!.params).toEqual({
      houseId: 'h1',
      id: 'b1',
      body: { stayId: 'b9' },
    });
    expect(card()).toContain('Other stays of this guest');
    expect(card()).not.toContain('Is this the same person?');
    await press('Not the same person');
    expect(card()).toContain('Is this the same person?');
    expect(of(crud.getBookingContact)).toHaveLength(1);
  });

  it('says when the contact details could not be read', async () => {
    const { el, click } = await open([
      [
        crud.getBookingContact,
        () => {
          throw new Error('offline');
        },
      ],
    ]);
    await click('button.stay');
    expect(el.querySelector('app-stay-details')!.textContent).toContain(
      'The contact details could not be read.',
    );
  });

  it('leads from a platform booking to its messages, where they can be read', async () => {
    const { el, click } = await open(
      [[crud.listBookings, () => listed({ ...booking, channel: 'airbnb', source: 'Airbnb' })]],
      '/gateway/messages',
    );
    await click('button.stay');
    expect(el.querySelector('app-stay-details a[href="/messages?booking=b1"]')).not.toBeNull();
  });

  it('lets only the notes of a platform booking change', async () => {
    const { el, click, press, of } = await open([
      [
        crud.listBookings,
        () => listed({ ...booking, channel: 'airbnb', source: 'Airbnb', reservationCode: 'HM5' }),
      ],
      [crud.getBookingContact, () => ({ ...contact, phone: '+30 21 0' })],
    ]);
    await click('button.stay');
    const card = el.querySelector('app-stay-details')!;
    expect(card.querySelector('a[href="tel:+30210"]')).not.toBeNull();
    expect(card.querySelector('a[href$="/details/HM5"]')!.textContent).toContain('Open Airbnb');
    expect(card.querySelector('footer')!.textContent).not.toContain('Delete');
    // Without fbmcp-messages there is nothing to link to.
    expect(card.querySelector('a[href^="/messages"]')).toBeNull();
    await press('Edit notes');
    expect(el.querySelectorAll('form input, form select')).toHaveLength(0);
    expect(el.querySelector('form .danger')).toBeNull();
    expect(of(crud.getBookingContact)).toHaveLength(1);
  });

  it('marks a tenant’s rent paid, and says in the details when it fails', async () => {
    let ok = false;
    const { el, click, press, of } = await open([
      [
        crud.payRent,
        () => {
          if (!ok) throw new HttpErrorResponse({ status: 409, error: 'Already paid.' });
          return tenancy;
        },
      ],
    ]);
    await click('.stay.tenancy');
    expect(el.querySelector('app-stay-details')!.textContent).toContain('no end');
    await press('Mark paid');
    expect(el.querySelector('app-stay-details [role="alert"]')!.textContent).toContain('Already');
    ok = true;
    await press('Mark paid');
    expect(of(crud.payRent)[1]!.params).toMatchObject({ houseId: 'h2', id: 't1' });
    expect(el.querySelector('app-stay-details [role="alert"]')).toBeNull();
    expect(of(crud.listTenancies)).toHaveLength(2);
  });

  it('deletes a booking after asking', async () => {
    const { el, click, of } = await open([[crud.deleteBooking, () => undefined]]);
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await click('button.stay');
    await click('app-stay-details footer .bad');
    expect(of(crud.deleteBooking)).toHaveLength(0);
    ask.mockReturnValue(true);
    await click('app-stay-details footer .bad');
    expect(of(crud.deleteBooking)[0]!.params).toMatchObject({ houseId: 'h1', id: 'b1' });
    expect(el.querySelector('app-stay-details')).toBeNull();
  });

  it('says when the details cannot be read or the booking is gone', async () => {
    let answer: () => unknown = () => {
      throw new HttpErrorResponse({ status: 500 });
    };
    const { el, click, press } = await open([[crud.listBookings, () => answer()]]);
    await click('button.stay');
    expect(el.querySelector('app-stay-details')!.textContent).toContain('Ada');
    expect(el.querySelector('app-stay-details')!.textContent).toContain('could not be read');
    answer = () => listed();
    await press('Try again');
    expect(el.querySelector('app-stay-details')!.textContent).toContain('no longer here');
  });

  it('adds from a free day: a booking, or a tenant with the usual rent in a long let', async () => {
    const { el, click, press, values, submit, of } = await open([
      [crud.createTenancy, () => tenancy],
    ]);
    // Its nights are held, so only the day it ends is free again.
    expect(el.querySelector('[data-day="2026-03-14"]')).toBeNull();
    await click('[data-day="2026-03-18"]');
    expect(el.querySelector('form h2')!.textContent).toContain('Add a booking');
    expect(el.querySelector('form select')).toHaveProperty('value', 'h1');
    expect(values().slice(3, 5)).toEqual(['2026-03-18', '2026-03-20']);
    await press('Cancel');

    await press('+ Add a tenant');
    await submit();
    expect(el.querySelector('.problem')!.textContent).toContain('Pick a house.');
  });

  it('fills in the usual rent of the house that is picked, not over a typed one', async () => {
    const rents: Record<string, number | null> = { h1: 700, h2: 950 };
    const { press, type, values, submit, of } = await open([
      [crud.createTenancy, () => tenancy],
      [crud.getHouse, (p) => ({ id: p['id'], monthlyRent: rents[String(p['id'])] })],
    ]);
    await press('+ Add a tenant');
    await type('House', 'h2', 'change');
    expect(values()[5]).toBe('950');
    await type('House', 'h1', 'change');
    expect(values()[5]).toBe('700');
    rents['h2'] = null;
    await type('House', 'h2', 'change');
    expect(values()[5]).toBe('');
    await type('Monthly rent', '800');
    await type('House', 'h1', 'change');
    expect(values()).toContain('800');
    await type('Tenant', 'Alan');
    await submit();
    expect(of(crud.createTenancy)[0]!.params).toMatchObject({
      houseId: 'h1',
      body: { tenantName: 'Alan', monthlyRent: 800, startsOn: '2026-03-15' },
    });
  });

  it('draws a stay from the middle of its first day to the middle of the day it ends', () => {
    const stay = (id: string, from: string, to: string | null) => ({ id, name: id, from, to });
    const row = dayRow(
      [
        stay('leaves', '2026-03-08', '2026-03-10'),
        stay('comes', '2026-03-10', '2026-03-12'),
        stay('stays', '2026-03-13', null),
      ],
      '2026-03-10',
      5,
    );
    expect(row.lanes).toBe(1);
    expect(row.bars.map((b) => [b.stay.id, b.left, b.width, b.before, b.after])).toEqual([
      ['leaves', 0, 0.5, true, false],
      ['comes', 0.5, 2, false, false],
      ['stays', 3.5, 1.5, false, true],
    ]);
    expect(row.taken).toEqual([true, true, false, true, true]);
  });
});
