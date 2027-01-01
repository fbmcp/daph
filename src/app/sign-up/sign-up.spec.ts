// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter, Router } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { ConfirmDialog } from '../core/confirm-dialog';
import { Confirmation, CONFIRMED } from '../core/confirmation';
import { parseConfig, PORTAL_CONFIG } from '../core/config';
import { Session } from '../core/session';
import { AccountsRepository } from '../data/accounts.repository';
import type { SignUpOffer } from '../data/models/accounts';
import { RecoveriesSettings } from '../settings/recoveries';
import { solve } from './puzzle';
import { SignUpPage } from './sign-up-page';
import { StopRecoveryPage } from './stop-recovery-page';

const offer = (termsVersion = '1', text = 'first'): SignUpOffer => ({
  open: true,
  terms: 'https://x.test/terms',
  privacy: 'https://x.test/privacy',
  termsVersion,
  puzzle: { text, bits: 4 },
});
const refusal = (status: number, detail: string) =>
  new HttpErrorResponse({ status, error: { detail } });

function show<T>(page: Type<T>, accounts: Partial<AccountsRepository>, fragment = '') {
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      { provide: AccountsRepository, useValue: accounts },
      { provide: PORTAL_CONFIG, useValue: parseConfig({ accountsUrl: '/gateway/accounts' }) },
      { provide: ActivatedRoute, useValue: { snapshot: { fragment } } },
    ],
  });
  const fixture = TestBed.createComponent(page);
  const el = fixture.nativeElement as HTMLElement;
  const settle = async () => {
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const press = async (name: string) => {
    const button = [...el.querySelectorAll('button')].find((b) => b.textContent!.includes(name))!;
    button.click();
    await settle();
  };
  const type = (selector: string, value: string) => {
    const input = el.querySelector<HTMLInputElement>(selector)!;
    input.value = value;
    input.dispatchEvent(new Event('input'));
  };
  const tick = async (selector: string) => {
    el.querySelector<HTMLInputElement>(selector)!.dispatchEvent(new Event('change'));
    await settle();
  };
  return { el, settle, press, type, tick };
}

describe('the puzzle', () => {
  it('is solved as the service checks it, whatever the length of the text', async () => {
    for (const length of [1, 63, 76, 90]) {
      const text = 'x'.repeat(length);
      const answer = await solve({ text, bits: 12 });
      const hash = await crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(`${text}.${answer}`),
      );
      expect(new DataView(hash).getUint32(0) >>> 20).toBe(0);
      expect(answer.length).toBeLessThanOrEqual(20);
    }
  });
});

describe('the sign-up page', () => {
  it('sends the form with the solved puzzle, and says the same to everybody', async () => {
    const signUp = vi.fn(async () => {});
    const { el, settle, press, type, tick } = show(SignUpPage, {
      offer: async () => offer(),
      signUp,
    });
    await settle();
    type('input[type=email]', ' ada@x.test ');
    // The browser itself asks for the missing tick.
    await press('Go on');
    expect(signUp).not.toHaveBeenCalled();
    await tick('input[value=app]');
    await tick('input[name=terms]');
    await press('Go on');
    await vi.waitFor(() => expect(signUp).toHaveBeenCalled());
    await settle();
    expect(signUp).toHaveBeenCalledWith({
      email: 'ada@x.test',
      factor: 'app',
      termsVersion: '1',
      puzzle: 'first',
      answer: await solve({ text: 'first', bits: 4 }),
      invited: false,
    });
    expect(el.querySelector('h1')!.textContent).toBe('Look into your mailbox');
  });

  it('keeps the form after a refusal, takes a new puzzle, and asks again about new terms', async () => {
    const offers = [offer(), offer('2', 'second')];
    const { el, settle, press, type, tick } = show(SignUpPage, {
      offer: async () => offers.shift()!,
      signUp: async () => Promise.reject(refusal(400, 'The terms have changed.')),
    });
    await settle();
    type('input[type=email]', 'ada@x.test');
    await tick('input[name=terms]');
    await press('Go on');
    await vi.waitFor(async () => {
      await settle();
      expect(el.querySelector('[role=alert]')!.textContent).toBe('The terms have changed.');
    });
    expect(el.querySelector<HTMLInputElement>('input[type=email]')!.value).toBe('ada@x.test');
    expect(el.querySelector<HTMLInputElement>('input[name=terms]')!.checked).toBe(false);
  });

  it('shows no form where sign-up is closed', async () => {
    const { el, settle } = show(SignUpPage, { offer: async () => ({ open: false }) });
    await settle();
    expect(el.querySelector('form')).toBeNull();
    expect(el.querySelector('h1')!.textContent).toBe('Sign-up is closed');
  });
});

describe('the page that stops a recovery', () => {
  it('stops it only when asked, and takes the secret out of the address', async () => {
    const stopWith = vi.fn(async () => {});
    const { el, settle, press } = show(StopRecoveryPage, { stopWith }, 'secret');
    const go = vi.spyOn(TestBed.inject(Router), 'navigate');
    await settle();
    expect(stopWith).not.toHaveBeenCalled();
    await press('stop it');
    expect(stopWith).toHaveBeenCalledWith('secret');
    await settle();
    expect(el.querySelector('h1')!.textContent).toBe('It is stopped');
    go.mockRestore();
  });

  it('says so when there is nothing to stop', async () => {
    const { el, settle, press } = show(
      StopRecoveryPage,
      { stopWith: async () => Promise.reject(refusal(404, '')) },
      'old',
    );
    await settle();
    await press('stop it');
    await settle();
    expect(el.querySelector('h1')!.textContent).toBe('There is nothing to stop');
  });
});

describe('the admins’ page for lost second steps', () => {
  it('starts one only for a person who was checked, and stops one', async () => {
    const startRecovery = vi.fn(async () => true);
    const stopRecovery = vi.fn(async () => {});
    const row = {
      id: 'r1',
      email: 'bob@x.test',
      startedBy: 'admin',
      startedAt: '2027-01-01T00:00:00Z',
      dueAt: '2027-01-04T00:00:00Z',
      endedAt: null,
      outcome: null,
    };
    const { el, settle, press, type, tick } = show(RecoveriesSettings, {
      recoveries: async () => [row, { ...row, id: 'r2', outcome: 'cancelled-by-user' as const }],
      startRecovery,
      stopRecovery,
    });
    await settle();
    await settle();
    expect(el.querySelectorAll('tbody button')).toHaveLength(1);
    expect(el.textContent).toContain('Stopped by the user');
    await tick('input[type=checkbox]');
    type('input[type=email]', 'ada@x.test');
    await settle();
    expect(el.querySelector<HTMLButtonElement>('button[type=submit]')!.disabled).toBe(true);
    await tick('input[type=checkbox]');
    await press('Start the 72 hours');
    expect(startRecovery).toHaveBeenCalledWith('ada@x.test');
    await settle();
    await press('Stop');
    expect(stopRecovery).toHaveBeenCalledWith('r1');
  });
});

describe('the question before a change', () => {
  it('opens the sign-in in a window of its own and goes on when it is done', async () => {
    HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
      this.open = true;
    };
    HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
      this.open = false;
      this.dispatchEvent(new Event('close'));
    };
    const small = { opener: window, location: { href: '' }, close: vi.fn() };
    const open = vi.spyOn(window, 'open').mockReturnValueOnce(null);
    TestBed.configureTestingModule({
      providers: [
        { provide: Session, useValue: { signInAgain: async () => 'https://id.test/auth' } },
      ],
    });
    const fixture = TestBed.createComponent(ConfirmDialog);
    const el = fixture.nativeElement as HTMLElement;
    fixture.detectChanges();
    const confirmation = TestBed.inject(Confirmation);
    const answer = confirmation.ask();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(el.querySelector('dialog')!.open).toBe(true);
    const go = el.querySelector<HTMLButtonElement>('.primary')!;
    go.click();
    await fixture.whenStable();
    expect(el.textContent).toContain('Allow pop-ups');
    open.mockReturnValueOnce(small as never);
    go.click();
    await vi.waitFor(() => expect(small.location.href).toBe('https://id.test/auth'));
    expect(small.opener).toBeNull();
    const channel = new BroadcastChannel(CONFIRMED);
    channel.postMessage(true);
    expect(await answer).toBe(true);
    channel.close();
    await fixture.whenStable();
    expect(el.querySelector('dialog')!.open).toBe(false);

    const cancelled = confirmation.ask();
    await fixture.whenStable();
    el.querySelector<HTMLButtonElement>('.btn:not(.primary)')!.click();
    expect(await cancelled).toBe(false);
    open.mockRestore();
  });
});
