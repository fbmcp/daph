// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HousesRepository } from '../data/houses.repository';
import { MessagesRepository } from '../data/messages.repository';
import type { GuestCopy, GuestStay } from '../data/models/houses';
import type { ConversationDetail } from '../data/models/messages';
import { copyForPrograms, readableCopy } from './guest-copy';
import { GuestData } from './guest-data';

const stay = (over: Partial<GuestStay> = {}): GuestStay => ({
  id: 'b1',
  kind: 'booking',
  house: 'Villa',
  name: 'Ada',
  email: 'ada@x.test',
  phone: null,
  from: '2026-03-14',
  to: '2026-03-17',
  guests: 2,
  status: 'Confirmed',
  platform: 'Airbnb',
  reservationCode: 'HM1',
  platformNotes: null,
  notes: 'Late arrival',
  amount: 400,
  deposit: null,
  currency: 'EUR',
  addedAt: '2026-01-02T03:04:05Z',
  reviews: [
    {
      platform: 'Airbnb',
      name: 'Ada',
      text: 'Lovely',
      score: 9,
      writtenAt: '2026-03-20T10:00:00Z',
      reply: 'Thank you',
    },
  ],
  payments: [],
  ...over,
});
const copy: GuestCopy = {
  stays: [stay(), stay({ id: 't1', kind: 'tenancy', platform: null, to: null, reviews: [] })],
};
const conversation = {
  total: 2,
  messages: [
    { id: 'm2', at: '2026-03-13T09:00:00Z', from: 'guest', text: 'We come late', files: 1 },
  ],
} as unknown as ConversationDetail;
const said = [{ stayId: 'b1', conversations: [conversation] }];

afterEach(() => vi.restoreAllMocks());

describe('the copy for a guest', () => {
  it('holds all that is kept, in words, and says when messages are missing', () => {
    const text = readableCopy(copy, said, '2026-04-01');
    for (const part of [
      'on 2026-04-01',
      'Villa, 2026-03-14 to 2026-03-17',
      'Email: ada@x.test',
      'State: Confirmed',
      "The owner's notes: Late arrival",
      'Lovely',
      'Answer: Thank you',
      '2026-03-13 09:00 UTC, Guest: We come late [1 picture or file]',
      'The newest 1 of 2.',
      'no end',
    ])
      expect(text).toContain(part);
    expect(text).not.toContain('Phone');
  });

  it('holds the same for other programs', () => {
    const data = JSON.parse(copyForPrograms(copy, said)) as {
      stays: { messages: { text: string }[] }[];
    };
    expect(data.stays.map((s) => s.messages.map((m) => m.text))).toEqual([['We come late'], []]);
  });
});

describe('a guest who asks for their data', () => {
  async function draw(houses: Partial<HousesRepository>, messages: Partial<MessagesRepository>) {
    TestBed.configureTestingModule({
      providers: [
        { provide: HousesRepository, useValue: houses },
        { provide: MessagesRepository, useValue: { available: true, ...messages } },
      ],
    });
    const fixture = TestBed.createComponent(GuestData);
    for (const [k, v] of Object.entries({ kind: 'booking', houseId: 'h1', stayId: 'b1' }))
      fixture.componentRef.setInput(k, v);
    const gone = vi.fn();
    fixture.componentInstance.deleted.subscribe(gone);
    const el = fixture.nativeElement as HTMLElement;
    const settle = async () => {
      for (let i = 0; i < 4; i++) {
        fixture.detectChanges();
        await new Promise((r) => setTimeout(r));
      }
    };
    await settle();
    const press = async (name: string) => {
      [...el.querySelectorAll('button')].find((b) => b.textContent!.includes(name))!.click();
      await settle();
    };
    return { el, gone, press };
  }

  it('gets a whole copy or none', async () => {
    const files: Blob[] = [];
    vi.stubGlobal(
      'URL',
      Object.assign(URL, {
        createObjectURL: (b: Blob) => (files.push(b), 'blob:x'),
        revokeObjectURL: vi.fn(),
      }),
    );
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const list = vi
      .fn(async () => ({ items: [{ id: 'c1' }], total: 1 }) as never)
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 502 }));
    const { el, press } = await draw(
      { guestCopy: async () => copy },
      { list, read: async () => conversation },
    );
    await press('Download a copy');
    expect(files).toHaveLength(0);
    expect(el.querySelector('[role=alert]')).not.toBeNull();
    await press('Download a copy');
    // Only a platform's booking has messages.
    expect(list.mock.calls.map((c) => (c as unknown[])[0])).toEqual([
      { bookingId: 'b1' },
      { bookingId: 'b1' },
    ]);
    expect(await files[0]!.text()).toContain('We come late');
  });

  it('is deleted only after a second press, and the reason is shown when they still stay', async () => {
    const deleteGuest = vi
      .fn(async () => {})
      .mockRejectedValueOnce(new HttpErrorResponse({ status: 409, error: 'It is not over.' }));
    const { el, gone, press } = await draw({ deleteGuest }, {});
    await press('Delete this guest');
    expect(deleteGuest).not.toHaveBeenCalled();
    await press('Delete for good');
    expect(el.querySelector('[role=alert]')!.textContent).toBe('It is not over.');
    expect(gone).not.toHaveBeenCalled();
    await press('Delete this guest');
    await press('Delete for good');
    expect(deleteGuest).toHaveBeenLastCalledWith({ kind: 'booking', houseId: 'h1', id: 'b1' });
    expect(gone).toHaveBeenCalledOnce();
  });
});
