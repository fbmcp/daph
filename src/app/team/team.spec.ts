// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The invitation page, and People and access: drawn with their BLoCs and repository against a fake fbmcp-crud.

import { HttpErrorResponse } from '@angular/common/http';
import { Component, signal, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AssignedStore } from '../assigned/assigned-store';
import { AuthState } from '../core/auth';
import { parseConfig, PORTAL_CONFIG } from '../core/config';
import { keepInvitation, waitingInvitation } from '../core/invitation';
import { Session } from '../core/session';
import { CrudApi } from '../crud-api/crud-api';
import * as crud from '../crud-api/generated/functions';
import { InvitationPage } from './invitation-page';
import { PeoplePage } from './people-page';

@Component({ template: '' })
class Blank {}

type Answer = (params: Record<string, unknown>) => unknown;

async function show<T>(
  page: Type<T>,
  answers: [unknown, Answer][],
  { signedIn = true, fragment = null as string | null } = {},
) {
  const table = new Map(answers);
  const calls: { fn: unknown; params: Record<string, unknown> }[] = [];
  const session = { signIn: vi.fn(async () => {}), signOut: vi.fn(async () => true) };
  const refresh = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', component: Blank }]),
      { provide: PORTAL_CONFIG, useValue: parseConfig({}) },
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
      { provide: ActivatedRoute, useValue: { snapshot: { fragment } } },
      { provide: AuthState, useValue: { signedIn: signal(signedIn) } },
      { provide: Session, useValue: session },
      { provide: AssignedStore, useValue: { refresh } },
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
  const set = async (selector: string, value?: string) => {
    const box = el.querySelector<HTMLInputElement>(selector)!;
    if (value !== undefined) box.value = value;
    box.dispatchEvent(new Event(box.type === 'text' || box.type === 'email' ? 'input' : 'change'));
    await settle();
  };
  const sent = (fn: unknown) => calls.filter((c) => c.fn === fn).map((c) => c.params);
  return { el, press, set, sent, session, refresh, router: TestBed.inject(Router) };
}

const refuse =
  (status: number, error: unknown = null) =>
  () => {
    throw new HttpErrorResponse({ status, error });
  };

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('the page of an invitation', () => {
  it('keeps the secret out of the address, and asks before it accepts', async () => {
    const p = await show(InvitationPage, [[crud.acceptInvitation, () => undefined]], {
      fragment: 'secret',
    });
    expect(p.router.url).not.toContain('secret');
    expect(p.sent(crud.acceptInvitation)).toEqual([]);
    await p.press('Accept');
    expect(p.sent(crud.acceptInvitation)).toEqual([{ body: { token: 'secret' } }]);
    expect(waitingInvitation()).toBeNull();
    expect(p.refresh).toHaveBeenCalled();
    expect(p.router.url).toBe('/assigned');
  });

  it('waits for a visitor to sign in or to make an account', async () => {
    const p = await show(InvitationPage, [], { fragment: 'secret', signedIn: false });
    expect(p.el.querySelector('a')!.getAttribute('href')).toBe('/sign-up');
    await p.press('I have an account');
    expect(p.session.signIn).toHaveBeenCalledWith('/invitation');
    expect(waitingInvitation()).toBe('secret');
  });

  it('says why it cannot be accepted', async () => {
    keepInvitation('old');
    const over = await show(InvitationPage, [[crud.acceptInvitation, refuse(404)]]);
    await over.press('Accept');
    expect(over.el.textContent).toContain('This invitation is over');
    expect(waitingInvitation()).toBeNull();

    TestBed.resetTestingModule();
    keepInvitation('of another');
    const text = 'This invitation was sent to another email address.';
    const wrong = await show(InvitationPage, [[crud.acceptInvitation, refuse(409, text)]]);
    await wrong.press('Accept');
    expect(wrong.el.textContent).toContain(text);
    expect(waitingInvitation()).toBe('of another');
    await wrong.press('Sign out');
    expect(wrong.session.signOut).toHaveBeenCalled();
    await wrong.press('Forget');
    expect(waitingInvitation()).toBeNull();
    expect(wrong.router.url).toBe('/home');
  });

  it('keeps the invitation when the service does not answer', async () => {
    const p = await show(InvitationPage, [[crud.acceptInvitation, refuse(503)]], {
      fragment: 'secret',
    });
    await p.press('Accept');
    expect(p.el.textContent).toContain('It did not work');
    expect(waitingInvitation()).toBe('secret');
  });
});

const person = {
  id: 'p1',
  name: 'Cleo',
  email: 'cleo@x.test',
  addedAt: '2026-03-01T00:00:00Z',
  houses: [{ houseId: 'h1', role: 'cleaner', seesContacts: false, seesCodes: true }],
};
const invitation = {
  id: 'i1',
  name: null,
  email: 'carl@x.test',
  role: 'coordinator',
  houseIds: ['h2'],
  seesContacts: true,
  seesCodes: false,
  createdAt: '2026-03-01T00:00:00Z',
  expiresAt: '2026-03-08T00:00:00Z',
};
const view = {
  id: 'v1',
  houseId: 'h1',
  person: null,
  code: 'Front door',
  at: '2026-03-02T00:00:00Z',
};
const people = (...more: [unknown, Answer][]): [unknown, Answer][] => [
  [crud.getTeam, () => ({ people: [person], invitations: [invitation] })],
  [
    crud.listHouses,
    () => [
      { id: 'h1', name: 'Seaside flat' },
      { id: 'h2', name: 'Villa' },
    ],
  ],
  [crud.listCodeViews, () => ({ items: [view], total: 1 })],
  ...more,
];

describe('People and access', () => {
  it('lists who helps, who is invited, and who looked at codes', async () => {
    const { el } = await show(PeoplePage, people());
    const part = (name: string) => el.querySelector(`[aria-label="${name}"]`)!.textContent!;
    expect(part('People who help')).toMatch(/Cleo.*cleo@x\.test.*Seaside flat.*Cleaner, codes/s);
    expect(part('Open invitations')).toMatch(/carl@x\.test.*Coordinator.*Villa/s);
    expect(part('Who looked at codes')).toMatch(/Someone who no longer helps.*Front door/s);
  });

  it('invites a cleaner with nothing more than asked for', async () => {
    const p = await show(PeoplePage, people([crud.inviteToTeam, () => invitation]));
    await p.press('+ Invite');
    await p.press('Send the invitation');
    expect(p.el.textContent).toContain('Enter their email address.');
    await p.set('input[name=email]', ' new@x.test ');
    await p.press('Send the invitation');
    expect(p.el.textContent).toContain('Pick at least one house');
    expect(p.sent(crud.inviteToTeam)).toEqual([]);
    await p.set('input[name=house]');
    await p.press('Send the invitation');
    expect(p.sent(crud.inviteToTeam)).toEqual([
      {
        body: {
          email: 'new@x.test',
          name: null,
          role: 'cleaner',
          houseIds: ['h1'],
          seesContacts: false,
          seesCodes: false,
        },
      },
    ]);
    expect(p.el.textContent).toContain('on its way to new@x.test');
    expect(p.el.querySelector('app-access-form')).toBeNull();
  });

  it('takes the contacts away when a coordinator becomes a cleaner', async () => {
    const p = await show(PeoplePage, people([crud.inviteToTeam, () => invitation]));
    await p.press('+ Invite');
    expect(p.el.querySelector('input[name=contacts]')).toBeNull();
    await p.set('input[name=role][value=coordinator]');
    await p.set('input[name=contacts]');
    await p.set('input[name=codes]');
    await p.set('input[name=role][value=cleaner]');
    await p.set('input[name=email]', 'new@x.test');
    await p.set('input[name=house]');
    await p.press('Send the invitation');
    expect(p.sent(crud.inviteToTeam)[0]!['body']).toMatchObject({
      role: 'cleaner',
      seesContacts: false,
      seesCodes: true,
    });
  });

  it('keeps the form when the user does not sign in again, or the email cannot be sent', async () => {
    for (const [status, text] of [
      [403, 'sign in again first'],
      [503, 'The email could not be sent'],
      [409, 'This person already helps you.'],
    ] as const) {
      TestBed.resetTestingModule();
      const p = await show(PeoplePage, people([crud.inviteToTeam, refuse(status, text)]));
      await p.press('+ Invite');
      await p.set('input[name=email]', 'new@x.test');
      await p.set('input[name=house]');
      await p.press('Send the invitation');
      expect(p.el.querySelector('[role=alert]')!.textContent).toContain(text);
      expect(p.el.querySelector<HTMLInputElement>('input[name=email]')!.value).toBe('new@x.test');
    }
  });

  it('changes a person house by house, and removes them', async () => {
    const saved = people(
      [crud.updateTeamPerson, () => person],
      [crud.removeTeamPerson, () => undefined],
      [crud.cancelInvitation, () => undefined],
    );
    const p = await show(PeoplePage, saved);
    await p.press('Change what Cleo sees');
    await p.set('select[aria-label="What they do at Villa"]', 'coordinator');
    await p.set('input[aria-label="Sees contacts of guests at Villa"]');
    await p.set('select[aria-label="What they do at Seaside flat"]', '');
    await p.press('Save');
    expect(p.sent(crud.updateTeamPerson)).toEqual([
      {
        id: 'p1',
        body: {
          name: 'Cleo',
          houses: [{ houseId: 'h2', role: 'coordinator', seesContacts: true, seesCodes: false }],
        },
      },
    ]);
    const asked = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true);
    await p.press('Remove Cleo');
    expect(p.sent(crud.removeTeamPerson)).toEqual([]);
    await p.press('Remove Cleo');
    expect(asked).toHaveBeenCalledTimes(2);
    expect(p.sent(crud.removeTeamPerson)).toEqual([{ id: 'p1' }]);
    await p.press('Take back');
    expect(p.sent(crud.cancelInvitation)).toEqual([{ id: 'i1' }]);
  });
});
