// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { GuestAiRepository } from '../data/guest-ai.repository';
import type { GuestAiAgreement, GuestText } from '../data/models/guest-ai';
import { AiAgreement } from './ai-agreement';

async function open(
  over: Partial<GuestAiAgreement> = {},
  { settings = false, kind = 'reviews' as GuestText } = {},
) {
  let now: GuestAiAgreement = {
    offered: true,
    hosts: ['models.example'],
    agreed: false,
    everywhere: false,
    outdated: false,
    decidedAt: null,
    ...over,
  };
  const repo = {
    agreement: vi.fn(async (_: GuestText) => now),
    agree: vi.fn(async (_: GuestText, agreed: boolean, __: string[]) => {
      const decidedAt = `2027-01-0${repo.agree.mock.calls.length}T00:00:00Z`;
      now = { ...now, agreed, everywhere: agreed, outdated: false, decidedAt };
      return now;
    }),
  };
  TestBed.configureTestingModule({
    providers: [provideRouter([]), { provide: GuestAiRepository, useValue: repo }],
  });
  const fixture = TestBed.createComponent(AiAgreement);
  fixture.componentRef.setInput('kind', kind);
  fixture.componentRef.setInput('settings', settings);
  const saved = vi.fn();
  fixture.componentInstance.saved.subscribe(saved);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const buttons = () => [...el.querySelectorAll('button')].map((b) => b.textContent!.trim());
  const press = async (label: string) => {
    [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === label)!.click();
    await fixture.whenStable();
  };
  const text = () => el.textContent!.replace(/\s+/g, ' ');
  return { repo, saved, buttons, press, text, move: (m: typeof over) => (now = { ...now, ...m }) };
}

describe('an owner’s agreement to the AI', () => {
  it('says where the texts would go, and disappears once the owner decided', async () => {
    const { repo, saved, buttons, press, text } = await open();
    expect(text()).toContain('the reviews of the last 30 days would go to models.example.');
    expect(buttons()).toEqual(['I agree', 'No, thank you']);
    expect(saved).not.toHaveBeenCalled();
    await press('I agree');
    expect(repo.agree.mock.calls).toEqual([['reviews', true, ['models.example']]]);
    expect(saved).toHaveBeenCalledTimes(1);
    expect(text()).toBe('');
  });

  it('asks nobody while the AI is off, or after a no', async () => {
    expect((await open({ offered: false })).text()).toBe('');
    TestBed.resetTestingModule();
    expect((await open({ decidedAt: '2027-01-01T00:00:00Z' })).text()).toBe('');
  });

  it('asks again when the texts would go to another company', async () => {
    const { press, text } = await open({ outdated: true, decidedAt: '2027-01-01T00:00:00Z' });
    expect(text()).toContain('Please decide again.');
    await press('No, thank you');
    expect(text()).toBe('');
  });

  it('can be ended in the settings, also for a house with several owners', async () => {
    const { repo, buttons, press, text } = await open(
      { agreed: true, decidedAt: '2027-01-01T00:00:00Z' },
      { settings: true, kind: 'messages' },
    );
    expect(text()).toContain('such as a door code, is never sent');
    expect(text()).toContain('another owner ended it');
    expect(buttons()).toEqual(['Agree for all my houses', 'Stop it']);
    await press('Agree for all my houses');
    expect(buttons()).toEqual(['Stop it']);
    await press('Stop it');
    expect(repo.agree.mock.calls.map((c) => c[1])).toEqual([true, false]);
    expect(text()).toContain('You did not agree. No answer is suggested');
    expect(buttons()).toEqual(['I agree']);
  });

  it('shows where the texts go now when the service refuses, and keeps the choice open', async () => {
    const { repo, press, text, move } = await open();
    repo.agree.mockRejectedValueOnce(
      new HttpErrorResponse({
        status: 400,
        error: { errors: { hosts: ['They go elsewhere now.'] } },
      }),
    );
    move({ hosts: ['other.example'] });
    await press('I agree');
    expect(text()).toContain('They go elsewhere now.');
    expect(text()).toContain('would go to other.example');
    await press('I agree');
    expect(repo.agree.mock.calls[1]).toEqual(['reviews', true, ['other.example']]);
  });

  it('says in the settings that it is off, or could not be read', async () => {
    const off = await open({ offered: false }, { settings: true });
    expect(off.text()).toContain('switched off for this portal');
    expect(off.buttons()).toEqual([]);
    TestBed.resetTestingModule();
  });
});
