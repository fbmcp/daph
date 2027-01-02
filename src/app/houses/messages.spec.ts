// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The Messages page, with its real BLoC and repository against a fake fbmcp-messages.

import { HttpErrorResponse } from '@angular/common/http';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CrudApi } from '../crud-api/crud-api';
import type { GuestAiAgreement } from '../data/models/guest-ai';
import type { Conversation, Draft, GuestMessage } from '../data/models/messages';
import * as api from '../messages-api/generated/functions';
import { MessagesApi } from '../messages-api/messages-api';
import { messagesNeed, needLink, needQuery } from './home';
import { day } from './words';
import { Messages } from './messages';
import { DRAFT_EVERY_MS, LOOK_EVERY_MS } from './messages.bloc';
import { messageText, moment, stayText } from './messages-model';

const said = (over: Partial<GuestMessage> = {}): GuestMessage => ({
  id: 'm1',
  at: '2026-03-15T08:00:00Z',
  files: 0,
  from: 'guest',
  inquiry: null,
  state: 'said',
  text: 'Is there parking?',
  ...over,
});

const talk = (over: Partial<Conversation> = {}): Conversation => ({
  id: 'a',
  houseId: 'h1',
  houseName: 'Seaside flat',
  booking: {
    id: 'b1',
    guestName: 'Grace Hopper',
    checkIn: '2026-04-01',
    checkOut: '2026-04-05',
    status: 'confirmed',
  },
  platform: 'Airbnb',
  guestName: 'Grace Hopper',
  waiting: true,
  unread: true,
  urgent: false,
  closed: false,
  lastAt: '2026-03-15T08:00:00Z',
  last: said(),
  ...over,
});

@Component({ template: '' })
class Blank {}

/** One conversation (or none) and what is said in it; every call is noted. */
class Service {
  talks: Conversation[] = [talk()];
  messages: GuestMessage[] = [said()];
  on: boolean | null = true;
  draft: Draft | null = null;
  agreement: GuestAiAgreement = {
    offered: false,
    hosts: [],
    agreed: false,
    everywhere: false,
    outdated: false,
    decidedAt: null,
  };
  write: (id: string, text: string) => GuestMessage = (id, text) => {
    const m = said({ id, text, from: 'owner', at: '2026-03-15T09:00:00Z' });
    this.messages = [...this.messages, m];
    this.talks = this.talks.map((c) => ({ ...c, waiting: false, last: m }));
    return m;
  };
  readonly calls: [unknown, Record<string, unknown>][] = [];

  invoke = async (fn: unknown, p: Record<string, unknown> = {}): Promise<unknown> => {
    this.calls.push([fn, p]);
    switch (fn) {
      case api.getMessagesSummary:
        return {
          on: this.on,
          waiting: this.talks.filter((c) => c.waiting).length,
          urgent: this.talks.filter((c) => c.urgent).length,
          total: this.talks.length,
        };
      case api.listConversations: {
        const items = this.talks.filter(
          (c) =>
            (!p['waiting'] || c.waiting) && (!p['bookingId'] || c.booking?.id === p['bookingId']),
        );
        return { items, total: items.length };
      }
      case api.getConversation: {
        const conversation = this.talks.find((c) => c.id === p['id']);
        if (!conversation) throw new HttpErrorResponse({ status: 404 });
        return {
          conversation,
          messages: this.messages,
          total: this.messages.length,
          draft: conversation.waiting ? this.draft : null,
        };
      }
      case api.getMessageAgreement:
      case api.saveMessageAgreement:
        return this.agreement;
      case api.openConversation:
        this.talks = this.talks.map((c) => (c.id === p['id'] ? { ...c, unread: false } : c));
        return undefined;
      case api.markConversationDone:
        this.talks = this.talks.map((c) => (c.id === p['id'] ? { ...c, waiting: false } : c));
        return undefined;
      case api.checkMessages:
        return undefined;
      case api.writeMessage: {
        const body = p['body'] as { id: string; text: string };
        return this.write(body.id, body.text);
      }
      case api.getMessageFile:
        return new Blob(['x'], { type: p['number'] === 0 ? 'image/png' : 'text/html' });
      default:
        throw new Error('not faked');
    }
  };

  of(fn: unknown): Record<string, unknown>[] {
    return this.calls.filter(([f]) => f === fn).map(([, p]) => p);
  }
}

async function open(url: string, service = new Service()) {
  TestBed.configureTestingModule({
    providers: [
      provideRouter(
        [
          { path: 'messages', component: Messages },
          { path: '**', component: Blank },
        ],
        withComponentInputBinding(),
      ),
      { provide: CrudApi, useValue: { configured: true } },
      { provide: MessagesApi, useValue: { invoke: service.invoke, configured: true } },
    ],
  });
  const harness = await RouterTestingHarness.create();
  await harness.navigateByUrl(url);
  const settle = async () => {
    for (let i = 0; i < 6; i++) {
      harness.detectChanges();
      await vi.advanceTimersByTimeAsync(1);
    }
  };
  await settle();
  const el = harness.routeNativeElement!;
  const button = (text: string) =>
    [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === text);
  const type = (text: string) => {
    const box = el.querySelector('textarea')!;
    box.value = text;
    box.dispatchEvent(new Event('input'));
  };
  return { el, service, settle, button, type };
}

beforeEach(() => {
  vi.useFakeTimers({ now: new Date('2026-03-15T10:00:00Z') });
});
afterEach(() => vi.useRealTimers());

describe('The words of messages', () => {
  it('says what a message without words is, and which stay it is about', () => {
    const on = (iso: string) => day(iso, '2026-03-15');
    const asks = said({
      text: null,
      inquiry: { checkIn: '2026-05-01', checkOut: '2026-05-04', guests: 2 },
    });
    expect(messageText(asks, '2026-03-15')).toBe(
      `Asks about a stay: ${on('2026-05-01')} → ${on('2026-05-04')}, 2 guests`,
    );
    expect(messageText(said({ text: null, files: 2 }))).toBe('Sent 2 files');
    expect(stayText(talk({ booking: null }))).toBe('No booking yet');
    expect(stayText(talk(), '2026-03-15')).toBe(`${on('2026-04-01')} → ${on('2026-04-05')}`);
    const now = new Date(2026, 2, 15, 18, 0);
    expect(moment(new Date(2026, 2, 15, 9, 5).toISOString(), now)).toMatch(/^0?9:05/);
    expect(moment(new Date(2026, 2, 14, 9, 5).toISOString(), now)).toContain(
      on('2026-03-14') + ', ',
    );
  });

  it('is one line of what needs the user on Home', () => {
    expect(messagesNeed(0)).toBeNull();
    const need = messagesNeed(3)!;
    expect(need.text).toBe('3 guests wait for your answers to their messages');
    expect([needLink(need), needQuery(need)]).toEqual([['/messages'], { show: 'waiting' }]);
  });
});

describe('Messages', () => {
  it('lists the conversations, and opening one marks it as seen', async () => {
    const { el, service } = await open('/messages');
    expect(el.textContent).toContain('1 guest waits for your answer.');
    expect(el.querySelector('.rows')!.textContent).toMatch(
      /Grace Hopper.*Seaside flat.*parking\?/s,
    );
    expect(el.querySelector('.tag')!.textContent).toBe('New');
    expect(service.of(api.openConversation)).toEqual([]);

    const link = el.querySelector<HTMLAnchorElement>('.rows a')!;
    expect(link.getAttribute('href')).toBe('/messages?open=a');
    await TestBed.inject(Router).navigateByUrl('/messages?open=a');
    await vi.advanceTimersByTimeAsync(5);
    expect(service.of(api.openConversation)).toEqual([{ id: 'a' }]);
  });

  it('sends what the owner wrote, once, and empties the box', async () => {
    const { el, service, settle, button, type } = await open('/messages?open=a');
    expect(button('Send')!.disabled).toBe(true);
    type('  Yes, behind the house.  ');
    await settle();
    button('Send')!.click();
    button('Send')!.click();
    await settle();
    const sent = service.of(api.writeMessage);
    expect(sent.map((p) => (p['body'] as { text: string }).text)).toEqual([
      'Yes, behind the house.',
    ]);
    expect(el.querySelector('textarea')!.value).toBe('');
    expect(el.querySelector('article.owner')!.textContent).toContain('Yes, behind the house.');
    expect(el.textContent).toContain('Nobody waits for your answer.');
    expect(button('No answer needed')).toBeUndefined();
  });

  it('keeps the text when sending fails, and the same text again is the same message', async () => {
    const service = new Service();
    const works = service.write;
    service.write = () => {
      throw new HttpErrorResponse({ status: 0 });
    };
    const { el, settle, button, type } = await open('/messages?open=a', service);
    type('Yes');
    await settle();
    button('Send')!.click();
    await settle();
    expect(el.querySelector('[role=status]')!.textContent).toContain('cannot be reached');
    expect(el.querySelector('textarea')!.value).toBe('Yes');
    service.write = works;
    button('Send')!.click();
    await settle();
    type('Yes, two cars');
    await settle();
    button('Send')!.click();
    await settle();
    const ids = service.of(api.writeMessage).map((p) => (p['body'] as { id: string }).id);
    expect(ids).toHaveLength(3);
    expect(ids[0]).toBe(ids[1]);
    expect(ids[2]).not.toBe(ids[0]);
  });

  it('says why the platform refused, and when it did not confirm', async () => {
    const service = new Service();
    service.write = () => {
      throw new HttpErrorResponse({ status: 409, error: 'Not accepted.' });
    };
    const { el, settle, button, type } = await open('/messages?open=a', service);
    type('Yes');
    await settle();
    button('Send')!.click();
    await settle();
    expect(el.querySelector('[role=status]')!.textContent).toBe('Not accepted.');
    service.write = (id, text) => {
      const m = said({ id, text, from: 'owner', state: 'unsure' });
      service.messages = [...service.messages, m];
      return m;
    };
    button('Send')!.click();
    await settle();
    expect(el.querySelector('article.owner')!.textContent).toContain('Airbnb did not confirm it.');
  });

  it('marks a conversation that needs no answer, and sends nothing', async () => {
    const { el, service, settle, button } = await open('/messages?open=a&show=waiting');
    button('No answer needed')!.click();
    await settle();
    expect(service.of(api.markConversationDone)).toEqual([{ id: 'a' }]);
    expect(service.of(api.writeMessage)).toEqual([]);
    expect(el.querySelector('.list')!.textContent).toContain('Nobody waits for your answer.');
    // It stays open next to the list it left.
    expect(el.querySelector('.pane h2')!.textContent).toBe('Grace Hopper');
  });

  it('looks for new messages while it is in view, and keeps what is being written', async () => {
    const { el, service, settle, type } = await open('/messages?open=a');
    type('I will ask');
    service.messages = [...service.messages, said({ id: 'm2', text: 'Hello?' })];
    service.talks = [talk({ unread: true })];
    await vi.advanceTimersByTimeAsync(LOOK_EVERY_MS);
    await settle();
    expect(el.querySelector('.messages')!.textContent).toContain('Hello?');
    expect(el.querySelector('textarea')!.value).toBe('I will ask');
    // It came in while its conversation was open: the next look marks it as seen.
    await vi.advanceTimersByTimeAsync(LOOK_EVERY_MS);
    expect(service.of(api.openConversation).length).toBeGreaterThan(1);

    const before = service.calls.length;
    const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    await vi.advanceTimersByTimeAsync(4 * LOOK_EVERY_MS);
    hidden.mockRestore();
    expect(service.calls.length).toBe(before);
  });

  it('opens the one conversation of a stay', async () => {
    const service = new Service();
    service.talks = [talk({ id: 'b', booking: null }), talk()];
    const { settle } = await open('/messages?booking=b1', service);
    await settle();
    expect(TestBed.inject(Router).url).toBe('/messages?booking=b1&open=a');
  });

  it('shows pictures in the page and only offers other files to save', async () => {
    const create = vi.fn(() => 'blob:x');
    const revoke = vi.fn();
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke }));
    const service = new Service();
    service.messages = [said({ text: null, files: 2 })];
    const { el, settle, button } = await open('/messages?open=a', service);
    button('Open file 1')!.click();
    button('Open file 2')!.click();
    await settle();
    expect(el.querySelectorAll('article img')).toHaveLength(1);
    expect(el.querySelectorAll('article a[download]')).toHaveLength(2);
    vi.unstubAllGlobals();
  });

  it('shows what was read before when a later reading fails', async () => {
    const { el, service, settle, button } = await open('/messages?open=a');
    const works = service.invoke;
    TestBed.inject(MessagesApi).invoke = (async () => {
      throw new HttpErrorResponse({ status: 502 });
    }) as never;
    await vi.advanceTimersByTimeAsync(LOOK_EVERY_MS);
    await settle();
    expect(el.querySelector('[role=alert]')!.textContent).toContain('could not be read');
    expect(el.querySelector('.messages')!.textContent).toContain('Is there parking?');
    TestBed.inject(MessagesApi).invoke = works as never;
    button('Try again')!.click();
    await settle();
    expect(el.querySelector('[role=alert]')).toBeNull();
  });

  const ready: Draft = {
    status: 'ready',
    text: 'Δωρεάν στον δρόμο. Για την πισίνα θα σας πούμε.',
    english: 'Free in the street. About the pool we will tell you.',
    questions: [
      { asks: 'where to park', fact: 'Parking is free on Shore Road.' },
      { asks: 'pool', fact: null },
    ],
    warnings: ['number'],
  };

  it('says when the limit of the month is used up, and offers nothing to use', async () => {
    const service = new Service();
    service.draft = { status: 'limit', text: null, english: null, questions: [], warnings: [] };
    const { el, button } = await open('/messages?open=a', service);
    expect(el.textContent).toContain('Your AI limit for this month is used up');
    expect(el.textContent).not.toContain('You need to answer this one');
    expect(button('Use this answer')).toBeFalsy();
  });

  it('shows a suggested answer with what it is based on, and sends it only when the owner does', async () => {
    const service = new Service();
    service.draft = { status: 'writing', text: null, english: null, questions: [], warnings: [] };
    const { el, settle, button, type } = await open('/messages?open=a', service);
    expect(el.textContent).toContain('An answer is being suggested');
    service.draft = ready;
    await vi.advanceTimersByTimeAsync(DRAFT_EVERY_MS);
    await settle();
    const draft = el.querySelector('.draft')!.textContent!;
    for (const words of [
      ready.text!,
      ready.english!,
      'you wrote “Parking is free on Shore Road.”',
      'only you can answer this',
      'a number that is not in what you wrote',
    ])
      expect(draft).toContain(words);
    expect(el.querySelector('textarea')!.value).toBe('');
    expect(button('Send')!.disabled).toBe(true);

    button('Use this answer')!.click();
    await settle();
    expect(service.of(api.writeMessage)).toEqual([]);
    expect(el.querySelector('textarea')!.value).toBe(ready.text);

    // A later suggestion does not change what the owner is about to send.
    service.draft = { ...ready, text: 'Something else' };
    await vi.advanceTimersByTimeAsync(LOOK_EVERY_MS);
    await settle();
    expect(el.querySelector('textarea')!.value).toBe(ready.text);
    expect(button('Replace your answer with this one')).toBeDefined();
    type('Free in front of the house.');
    await settle();
    button('Send')!.click();
    await settle();
    expect(service.of(api.writeMessage).map((p) => (p['body'] as { text: string }).text)).toEqual([
      'Free in front of the house.',
    ]);
    expect(el.querySelector('.draft')).toBeNull();
  });

  it('says when only the owner can answer, and points out a danger', async () => {
    const service = new Service();
    service.talks = [talk({ urgent: true })];
    service.draft = {
      ...ready,
      status: 'yours',
      text: null,
      english: null,
      warnings: [],
      questions: [{ asks: 'smell of gas', fact: null }],
    };
    const { el, button } = await open('/messages?open=a', service);
    expect(el.querySelector('.draft')!.textContent).toContain('You need to answer this one.');
    expect(button('Use this answer')).toBeUndefined();
    expect(el.querySelector('[role=alert]')!.textContent).toContain('something dangerous');
    expect(el.querySelector('.tag')!.textContent).toBe('Urgent');
    expect(el.textContent).toContain('1 of them writes about a danger.');
    expect(messagesNeed(3, 1)!.text).toContain('something dangerous');
  });

  it('asks the owner about the AI, and reads the list again when they agree', async () => {
    const service = new Service();
    const asks = { ...service.agreement, offered: true, hosts: ['models.example'] };
    service.agreement = asks;
    const { el, button, settle } = await open('/messages', service);
    expect(el.textContent).toContain('models.example');
    const before = service.of(api.getMessagesSummary).length;
    service.agreement = { ...asks, agreed: true, everywhere: true, decidedAt: 'x' };
    button('I agree')!.click();
    await settle();
    expect(service.of(api.saveMessageAgreement)).toEqual([
      { body: { agreed: true, hosts: ['models.example'] } },
    ]);
    expect(service.of(api.getMessagesSummary).length).toBeGreaterThan(before);
    expect(el.textContent).not.toContain('I agree');
  });

  it('takes no answer in a closed conversation', async () => {
    const service = new Service();
    service.talks = [talk({ closed: true, waiting: false })];
    const { el } = await open('/messages?open=a', service);
    expect(el.querySelector('textarea')).toBeNull();
    expect(el.textContent).toContain('Airbnb takes no more messages');
  });
});
