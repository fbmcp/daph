// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The reviews of the houses, with their real BLoC and repository against a fake fbmcp-crud.

import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CrudApi } from '../crud-api/crud-api';
import * as crud from '../crud-api/generated/functions';
import type { Review, ReviewSummary, ReviewTopicCount } from '../data/models/reviews';
import { HousesReviews } from './houses-reviews';
import { Reviews } from './reviews';
import { filterText, reviewFilter, reviewsVerdict, reviewTask } from './reviews-model';

const review = (over: Partial<Review> = {}, reply: Partial<Review['reply']> = {}): Review => ({
  id: 'r1',
  houseId: 'h1',
  houseName: 'Seaside flat',
  checkIn: '2026-03-01',
  checkOut: '2026-03-04',
  platform: 'Airbnb',
  guestName: 'Mia',
  text: 'Das WLAN war langsam.',
  english: 'The Wi-Fi was slow.',
  language: 'de',
  score: 7.5,
  hidden: false,
  writtenAt: '2026-03-05T10:00:00Z',
  sorted: true,
  urgent: false,
  topics: [{ topic: 'wifi', good: false, quote: 'WLAN war langsam' }],
  ...over,
  reply: {
    state: 'ready',
    text: 'Danke, Mia.',
    english: 'Thank you.',
    edited: false,
    outdated: false,
    error: null,
    at: null,
    canPost: true,
    ...reply,
  },
});

const count = (over: Partial<ReviewTopicCount> = {}): ReviewTopicCount => ({
  houseId: 'h1',
  houseName: 'Seaside flat',
  topic: 'wifi',
  praise: 1,
  complaints: 3,
  label: 'keeps-coming-up',
  hasTask: false,
  ...over,
});

const summary = (over: Partial<ReviewSummary> = {}): ReviewSummary => ({
  available: true,
  count: 4,
  unsorted: 0,
  limitReached: false,
  urgent: 0,
  repliesReady: 1,
  platforms: [{ platform: 'Airbnb', count: 4, score: 8.2 }],
  topics: [count({ houseId: null, houseName: null, label: 'none' })],
  problems: [count()],
  ...over,
});

const refused = () => {
  throw new HttpErrorResponse({ status: 409, error: 'This review takes no reply now.' });
};

async function open(
  reviews: Review[],
  over: Partial<ReviewSummary> = {},
  answers: [unknown, (p: Record<string, unknown>) => unknown][] = [],
  inputs: Record<string, unknown> = {},
  component: typeof Reviews | typeof HousesReviews = HousesReviews,
) {
  const table = new Map<unknown, (p: Record<string, unknown>) => unknown>([
    [crud.listReviews, () => ({ items: reviews, total: reviews.length })],
    [crud.getReviewSummary, () => summary(over)],
    [
      crud.getReviewAgreement,
      () => ({
        offered: false,
        hosts: [],
        agreed: false,
        everywhere: false,
        outdated: false,
        decidedAt: null,
      }),
    ],
    ...answers,
  ]);
  const calls: [unknown, Record<string, unknown>][] = [];
  const invoke = vi.fn(async (fn: unknown, params: Record<string, unknown> = {}) => {
    calls.push([fn, params]);
    const answer = table.get(fn);
    if (!answer) throw new HttpErrorResponse({ status: 500 });
    return answer(params);
  });
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: CrudApi, useValue: { invoke, configured: true } }],
  });
  const fixture = TestBed.createComponent<object>(component);
  for (const [k, v] of Object.entries(inputs)) fixture.componentRef.setInput(k, v);
  const settle = async () => {
    for (let i = 0; i < 6; i++) {
      fixture.detectChanges();
      await fixture.whenStable();
      await new Promise((r) => setTimeout(r, 0));
    }
  };
  await settle();
  const el = fixture.nativeElement as HTMLElement;
  return {
    el,
    settle,
    of: (fn: unknown) => calls.filter(([f]) => f === fn).map(([, p]) => p),
    press: async (text: string) => {
      const b = [...el.querySelectorAll('button')].find((x) => x.textContent!.trim() === text);
      if (!b) throw new Error(`There is no button “${text}”.`);
      b.click();
      await settle();
    },
    type: async (text: string) => {
      const box = el.querySelector('textarea')!;
      box.value = text;
      box.dispatchEvent(new Event('input'));
      await settle();
    },
  };
}

afterEach(() => vi.restoreAllMocks());

describe('what the reviews say', () => {
  it('reads the address, and leaves out what it does not know', () => {
    expect(reviewFilter({ topic: 'wifi', good: 'false' })).toEqual({ topic: 'wifi', good: false });
    expect(reviewFilter({ good: 'false', show: 'x' })).toEqual({});
    expect(reviewFilter({ houseId: 'h1', show: 'replies' })).toEqual({
      houseId: 'h1',
      replyReady: true,
    });
    expect(filterText({ topic: 'wifi', good: false })).toBe('Complaints about: Wi-Fi');
    expect(filterText({ houseId: 'h1' })).toBe('');
  });

  it('sums them up in a sentence, and makes a task of what guests complain about', () => {
    expect(reviewsVerdict(summary({ urgent: 1 }))).toBe(
      '4 reviews in the last 12 months, 1 tells of a danger, 1 thing keeps coming up, 1 reply is ready to read.',
    );
    expect(reviewsVerdict(summary({ count: 0 }))).toBe('No reviews in the last 12 months.');
    expect(reviewTask('cleanliness', '2026-03-15')).toMatchObject({
      category: 'cleaning',
      priority: 'normal',
      dueDate: '2026-03-22',
      reviewTopic: 'cleanliness',
    });
  });
});

describe('the reviews', () => {
  it('shows the words, the translation, the subjects and links to what is behind each figure', async () => {
    const { el } = await open([review()]);
    const card = el.querySelector('.review')!.textContent!;
    for (const part of ['Mia', '7.5 out of 10', 'Das WLAN', 'The Wi-Fi was slow.', 'Wi-Fi · bad'])
      expect(card).toContain(part);
    const links = [...el.querySelectorAll('.topics a')].map((a) => a.getAttribute('href'));
    expect(links).toEqual(['/?topic=wifi&good=false', '/?topic=wifi&good=true']);
    expect(el.textContent).not.toMatch(/channex|webhook|model|\bAI\b/i);
  });

  it('says when the limit of the month is used up, and only then', async () => {
    expect((await open([])).el.textContent).not.toContain('limit for this month');
    TestBed.resetTestingModule();
    const { el } = await open([], { limitReached: true });
    expect(el.textContent).toContain('Your AI limit for this month is used up');
    expect(el.textContent).toContain('please read new reviews yourself');
  });

  it('asks for exactly what the address says', async () => {
    const { of } = await open([], {}, [], { houseId: 'h1', topic: 'wifi', good: 'false' }, Reviews);
    expect(of(crud.listReviews).at(-1)).toMatchObject({
      houseId: 'h1',
      topic: 'wifi',
      good: false,
    });
    expect(of(crud.getReviewSummary).at(-1)).toEqual({ houseId: 'h1' });
  });

  it('posts nothing unless the owner says yes, and then the very text that they saw, once', async () => {
    const posted = vi.fn(() => review({}, { state: 'sent', text: 'Mine', canPost: false }));
    const { of, press, type } = await open([review()], {}, [[crud.postReviewReply, posted]]);
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
    await type('Meine Antwort');
    await press('Approve and post');
    expect(ask.mock.calls[0]![0]).toContain('Meine Antwort');
    expect(posted).not.toHaveBeenCalled();

    ask.mockReturnValue(true);
    await press('Approve and post');
    expect(of(crud.postReviewReply)).toEqual([{ id: 'r1', body: { text: 'Meine Antwort' } }]);
  });

  it('sends one reply when the button is pressed twice in a row', async () => {
    const { el, of, settle } = await open([review()], {}, [
      [crud.postReviewReply, () => review({}, { state: 'sent' })],
    ]);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const button = el.querySelector<HTMLButtonElement>('.reply .primary')!;
    button.click();
    button.click();
    await settle();
    expect(of(crud.postReviewReply)).toHaveLength(1);
  });

  it('keeps the text when it could not be posted, and says why', async () => {
    const { el, press, type } = await open([review()], {}, [[crud.postReviewReply, refused]]);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    await type('Meine Antwort');
    await press('Approve and post');
    expect(el.querySelector('.note.bad')!.textContent).toContain('takes no reply now');
    expect(el.querySelector('textarea')!.value).toBe('Meine Antwort');
  });

  it('has no way to approve several replies at once', async () => {
    const { el } = await open([review(), review({ id: 'r2' })]);
    const buttons = [...el.querySelectorAll('button')].map((b) => b.textContent!.trim());
    expect(buttons.filter((b) => b === 'Approve and post')).toHaveLength(2);
    expect(buttons.some((b) => /all/i.test(b))).toBe(false);
  });

  it('does not show an old translation beside a changed text', async () => {
    const { el, press, type } = await open([review()]);
    expect(el.querySelector('.reply')!.textContent).toContain('Thank you.');
    await type('Etwas anderes');
    expect(el.querySelector('.reply')!.textContent).not.toContain('Thank you.');
    await press('Cancel');
    expect(el.querySelector('textarea')!.value).toBe('Danke, Mia.');
  });

  it('shows the translation also when the language is not known, and not for English', async () => {
    const { el } = await open([review({ language: null }), review({ id: 'r2', language: 'en' })]);
    const [unknown, english] = [...el.querySelectorAll('.reply')].map((r) => r.textContent!);
    expect(unknown).toContain('Thank you.');
    expect(english).not.toContain('In English');
  });

  it('says where to look first when it is not certain that a reply was posted', async () => {
    const { el } = await open([review({}, { error: 'Look at Airbnb first.' })]);
    expect(el.querySelector('.reply .bad')!.textContent).toContain('Look at Airbnb first.');
  });

  it('offers no reply where the platform takes none, and lets the owner write one otherwise', async () => {
    const none = { text: null, english: null };
    const { el, press } = await open([
      review({ id: 'a', text: null, english: null }, { ...none, state: 'none', canPost: false }),
      review({ id: 'b' }, { ...none, state: 'posted', canPost: false }),
      review({ id: 'c' }, { ...none, state: 'discarded' }),
    ]);
    const card = (id: string) => el.querySelector(`[data-id="${id}"]`)!;
    expect(card('a').textContent).toContain('Only a score');
    expect(card('b').textContent).toContain('Answered');
    expect(el.querySelector('textarea')).toBeNull();
    await press('Write a reply');
    expect(card('c').querySelector('textarea')).not.toBeNull();
    expect(card('c').querySelector<HTMLButtonElement>('.primary')!.disabled).toBe(true);
    await press('Cancel');
    expect(el.querySelector('textarea')).toBeNull();
  });

  it('lets the owner correct what a review is about', async () => {
    const { el, of, press } = await open([review()], {}, [[crud.setReviewTopics, () => review()]]);
    await press('Correct');
    el.querySelector<HTMLButtonElement>('.edit .chip button')!.click();
    el.querySelector<HTMLInputElement>('.edit input')!.value = ' Hot water ';
    await press('+ Bad');
    await press('Save the subjects');
    expect(of(crud.setReviewTopics)).toEqual([
      { id: 'r1', body: { topics: [{ topic: 'hot water', good: false }] } },
    ]);
    expect(el.querySelector('.edit')).toBeNull();
  });

  it('makes a task of a danger and marks it as dealt with', async () => {
    const { of, press } = await open([review({ urgent: true })], { problems: [], urgent: 1 }, [
      [crud.createMaintenance, () => ({ task: {}, next: null })],
      [crud.markReviewSeen, () => undefined],
    ]);
    await press('Create a task');
    expect(of(crud.createMaintenance)[0]).toMatchObject({
      houseId: 'h1',
      body: { reviewTopic: 'safety', priority: 'urgent' },
    });
    expect(of(crud.markReviewSeen)).toEqual([{ id: 'r1' }]);
  });

  it('says so when reviews are off, or cannot be read', async () => {
    const off = await open([], {
      available: false,
      count: 0,
      platforms: [],
      topics: [],
      problems: [],
    });
    expect(off.el.textContent).toContain('not switched on');
    TestBed.resetTestingModule();
    const broken = await open([], {}, [[crud.getReviewSummary, refused]]);
    expect(broken.el.querySelector('.error-box')).not.toBeNull();
  });
});
