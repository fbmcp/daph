// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Access } from '../core/access';
import { forgetLeaver, leavesAt } from '../core/browser-data';
import { parseConfig, PORTAL_CONFIG } from '../core/config';
import { AccountsRepository } from '../data/accounts.repository';
import { GuestAiRepository } from '../data/guest-ai.repository';
import { KeepingRepository } from '../data/keeping.repository';
import type { Departure, OwnAccount, OwnTerms } from '../data/models/accounts';
import type { Permission } from '../data/models/session';
import { DeparturesSettings } from '../settings/departures';
import { AccountLine } from './account-line';
import { KeepAccountPage } from './keep-account-page';
import { MyDataPage } from './my-data-page';
import { PrivacyPage } from './privacy-page';
import { keptFor, keptRows } from './words';

const terms = (accepted: string | null = '1'): OwnTerms => ({
  page: 'https://x.test/terms',
  privacy: 'https://x.test/privacy',
  agreement: 'https://x.test/agreement',
  suppliers: 'https://x.test/suppliers',
  guestNotice: 'https://x.test/guests',
  version: '1',
  accepted,
  acceptedAt: accepted && '2027-01-01T00:00:00Z',
});
const account = (over: Partial<OwnAccount> = {}): OwnAccount => ({
  email: 'ada@x.test',
  staff: false,
  deletedAt: null,
  terms: terms(),
  ...over,
});
const refusal = (status: number, detail = '') =>
  new HttpErrorResponse({ status, error: { detail } });
const OWNER: Permission[] = ['account.manage', 'data.read'];

async function show<T>(
  page: Type<T>,
  accounts: Partial<AccountsRepository>,
  { may = OWNER, fragment = '' }: { may?: Permission[]; fragment?: string } = {},
) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: AccountsRepository, useValue: { available: true, ...accounts } },
      {
        provide: KeepingRepository,
        useValue: { periods: async () => [{ what: 'guests', days: 1095 }] },
      },
      {
        provide: GuestAiRepository,
        useValue: {
          agreement: async () => ({
            offered: false,
            hosts: [],
            agreed: false,
            everywhere: false,
            outdated: false,
            decidedAt: null,
          }),
        },
      },
      { provide: Access, useValue: { may: (p: Permission) => may.includes(p) } },
      {
        provide: PORTAL_CONFIG,
        useValue: parseConfig({ crudUrl: '/gateway/houses', accountsUrl: '/gateway/accounts' }),
      },
      { provide: ActivatedRoute, useValue: { snapshot: { fragment } } },
    ],
  });
  const go = vi.spyOn(TestBed.inject(Router), 'navigate');
  const fixture = TestBed.createComponent(page);
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      fixture.detectChanges();
      await new Promise((r) => setTimeout(r));
    }
    fixture.detectChanges();
  };
  await settle();
  const button = (name: string) =>
    [...el.querySelectorAll('button')].find((b) => b.textContent!.includes(name));
  const press = async (name: string) => {
    button(name)!.click();
    await settle();
  };
  const tick = async () => {
    el.querySelector<HTMLInputElement>('input[type=checkbox]')!.dispatchEvent(new Event('change'));
    await settle();
  };
  return { el, go, settle, button, press, tick };
}

beforeEach(() => localStorage.clear());
afterEach(() => vi.restoreAllMocks());

describe('the privacy page', () => {
  it('sends a link to the copy, and says why when it cannot', async () => {
    const sendDataLink = vi
      .fn(async () => {})
      .mockRejectedValueOnce(refusal(429, 'No more links can be sent now.'));
    const { el, press } = await show(PrivacyPage, { own: async () => account(), sendDataLink });
    expect(el.textContent).toContain('ada@x.test');
    await press('Send me the link');
    expect(el.querySelector('[role=alert]')!.textContent).toBe('No more links can be sent now.');
    await press('Send me the link');
    expect(el.querySelector('[role=alert]')).toBeNull();
    expect(el.textContent).toContain('The link is on its way');
  });

  it('deletes the account only after the user has read what that does, and takes it back', async () => {
    let now = account();
    const deleteOwn = vi.fn(async () => {
      now = account({ deletedAt: '2030-01-04T00:00:00Z' });
    });
    const keepOwn = vi.fn(async () => {
      now = account();
    });
    const { el, press, tick, button } = await show(PrivacyPage, {
      own: async () => now,
      deleteOwn,
      keepOwn,
    });
    await press('Delete my account');
    expect(deleteOwn).not.toHaveBeenCalled();
    expect(el.textContent).toContain('stay valid');
    expect(button('in 72 hours')!.disabled).toBe(true);
    await tick();
    await press('in 72 hours');
    expect(deleteOwn).toHaveBeenCalledOnce();
    expect(el.textContent).toContain('2030');
    expect(localStorage.getItem('daph.leaves')).toBe('2030-01-04T00:00:00Z');
    await press('Keep my account');
    expect(keepOwn).toHaveBeenCalledOnce();
    expect(button('Delete my account')).toBeDefined();
    expect(localStorage.getItem('daph.leaves')).toBeNull();
  });

  it('asks to agree to new terms, by their version', async () => {
    let now = account({ terms: terms('0') });
    const acceptTerms = vi.fn(async () => {
      now = account();
    });
    const { el, press } = await show(PrivacyPage, { own: async () => now, acceptTerms });
    expect(el.textContent).toContain('Our terms have changed');
    await press('agree to the terms');
    expect(acceptTerms).toHaveBeenCalledWith('1');
    expect(el.textContent).not.toContain('Our terms have changed');
  });

  it('says nothing about houses to somebody who only helps, and lets no admin delete themselves', async () => {
    const helper = await show(
      PrivacyPage,
      { own: async () => account() },
      { may: ['account.manage'] },
    );
    await helper.press('Delete my account');
    expect(helper.el.textContent).not.toContain('Airbnb');
    TestBed.resetTestingModule();
    const admin = await show(PrivacyPage, {
      own: async () => account({ staff: true, terms: null }),
    });
    expect(admin.button('Delete my account')).toBeUndefined();
    expect(admin.el.textContent).toContain('Ask another admin');
  });

  it('shows only how long things are kept where an admin makes the users', async () => {
    const own = vi.fn();
    const { el, button } = await show(PrivacyPage, { available: false, own } as never);
    expect(own).not.toHaveBeenCalled();
    expect(el.textContent).toContain('3 years');
    expect(el.querySelector('a[href="/cookies"]')).not.toBeNull();
    expect(button('Delete my account')).toBeUndefined();
  });

  it('names every period, also one it has no words for', () => {
    expect([0, 1, 90, 365, 1095].map(keptFor)).toEqual([
      'As long as your account exists',
      '1 day',
      '90 days',
      '1 year',
      '3 years',
    ]);
    expect(keptRows([{ what: 'new-thing', days: 7 }])).toEqual([
      { what: 'new-thing', time: '7 days' },
    ]);
  });
});

describe('the line under the header', () => {
  it('reminds of the deletion before anything else, and is empty when all is well', async () => {
    const both = account({ deletedAt: '2030-01-04T00:00:00Z', terms: terms(null) });
    const first = await show(AccountLine, { own: async () => both });
    expect(first.el.textContent).toContain('Your account is deleted on');
    TestBed.resetTestingModule();
    const second = await show(AccountLine, { own: async () => account({ terms: terms(null) }) });
    expect(second.el.textContent).toContain('Please read our terms');
    TestBed.resetTestingModule();
    const third = await show(AccountLine, { own: async () => account() });
    expect(third.el.textContent!.trim()).toBe('');
  });
});

describe('the links in the emails', () => {
  it('keeps the account only when asked, and takes the secret out of the address', async () => {
    const keepWith = vi.fn(async () => {});
    const { el, go, press } = await show(KeepAccountPage, { keepWith }, { fragment: 'secret' });
    expect(go).toHaveBeenCalledWith([], { replaceUrl: true });
    expect(keepWith).not.toHaveBeenCalled();
    await press('Keep my account');
    expect(keepWith).toHaveBeenCalledWith('secret');
    expect(el.querySelector('h1')!.textContent).toBe('Your account stays');
  });

  it('saves the copy once, and says what to do when the link is used up', async () => {
    const create = vi.fn(() => 'blob:x');
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: create, revokeObjectURL: vi.fn() }));
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const copy = new Blob(['zip']);
    const myData = vi
      .fn(async () => copy)
      .mockRejectedValueOnce(refusal(502))
      .mockRejectedValueOnce(refusal(429));
    const page = await show(MyDataPage, { myData }, { fragment: 'secret' });
    expect(myData).not.toHaveBeenCalled();
    await page.press('Save my data');
    expect(page.el.textContent).toContain('could not be made');
    await page.press('Save my data');
    expect(page.el.textContent).toContain('try again in an hour');
    await page.press('Save my data');
    expect(myData).toHaveBeenCalledWith('secret');
    expect(create).toHaveBeenCalledWith(copy);
    expect(click).toHaveBeenCalledOnce();
    expect(page.el.querySelector('h1')!.textContent).toBe('The copy is saved');
    TestBed.resetTestingModule();
    const old = await show(
      MyDataPage,
      { myData: async () => Promise.reject(refusal(410)) },
      { fragment: 'old' },
    );
    await old.press('Save my data');
    expect(old.el.textContent).toContain('does not work any more');
  });
});

describe('what the browser keeps of a deleted user', () => {
  it('goes once the day has come, and not before', () => {
    localStorage.setItem('daph.savedQuestions', '[]');
    localStorage.setItem('daph.theme', 'dark');
    leavesAt(new Date(Date.now() + 60_000).toISOString());
    forgetLeaver();
    expect(localStorage.getItem('daph.savedQuestions')).toBe('[]');
    leavesAt(new Date(Date.now() - 60_000).toISOString());
    forgetLeaver();
    expect(Object.keys(localStorage)).toEqual(['daph.theme']);
  });
});

describe('the admins’ page for deleted accounts', () => {
  it('says what each waits for, and stops only one that has not begun', async () => {
    const row: Departure = {
      id: 'd1',
      email: 'bob@x.test',
      startedBy: null,
      startedAt: '2027-01-01T00:00:00Z',
      dueAt: '2027-01-04T00:00:00Z',
      endedAt: null,
      outcome: null,
      step: 'waiting',
      waitsFor: [],
    };
    const stopDeparture = vi.fn(async () => {});
    const { el, press } = await show(DeparturesSettings, {
      departures: async () => [
        row,
        { ...row, id: 'd2', step: 'forgetting', waitsFor: ['fbmcp-crud-real-estate: Airbnb'] },
        { ...row, id: 'd3', email: null, outcome: 'done' },
      ],
      stopDeparture,
    });
    expect(el.querySelectorAll('tbody button')).toHaveLength(1);
    expect(el.textContent).toContain('Not finished: fbmcp-crud-real-estate: Airbnb');
    await press('Stop');
    expect(stopDeparture).toHaveBeenCalledWith('d1');
  });
});
