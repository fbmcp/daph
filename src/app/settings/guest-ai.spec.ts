// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { GuestAiRepository } from '../data/guest-ai.repository';
import type { GuestAiChoice, GuestAiMode, GuestText } from '../data/models/guest-ai';
import { GuestAiSettings } from './guest-ai';

async function open(change: Partial<GuestAiChoice> = {}, kinds = ['reviews', 'messages']) {
  const choice = { mode: 'local', ready: true, updatedBy: null, updatedAt: null, ...change };
  const repo = {
    kinds,
    read: vi.fn(async () => choice),
    save: vi.fn(async (_: GuestText, mode: GuestAiMode) => ({
      ...choice,
      mode,
      updatedBy: 'boss',
      updatedAt: '2026-12-30T10:00:00Z',
    })),
  };
  TestBed.configureTestingModule({ providers: [{ provide: GuestAiRepository, useValue: repo }] });
  const fixture = TestBed.createComponent(GuestAiSettings);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const press = async (kind: string, label: string) => {
    const group = el.querySelector(`[aria-label="AI for ${kind}"]`)!;
    [...group.querySelectorAll('button')].find((b) => b.textContent!.trim() === label)!.click();
    await fixture.whenStable();
  };
  const chosen = () =>
    [...el.querySelectorAll('[aria-checked=true]')].map((b) => b.textContent!.trim());
  return { el, repo, press, chosen };
}

describe('AI for guests', () => {
  it('is chosen for reviews and for messages apart', async () => {
    const { el, repo, press, chosen } = await open();
    expect(chosen()).toEqual(['Local', 'Local']);
    await press('messages', 'Off');
    expect(repo.save.mock.calls).toEqual([['messages', 'off']]);
    expect(chosen()).toEqual(['Local', 'Off']);
    expect(el.textContent).toContain('no answer is drafted');
    expect(el.textContent).toContain('Changed by boss');
  });

  it('saves nothing when the choice stays the same', async () => {
    const { repo, press } = await open();
    await press('reviews', 'Local');
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('keeps the old choice when saving fails, and says so', async () => {
    const { el, repo, press, chosen } = await open();
    repo.save.mockRejectedValueOnce(new Error('no'));
    await press('reviews', 'Off');
    expect(chosen()).toEqual(['Local', 'Local']);
    expect(el.textContent).toContain('could not be saved');
  });

  it('says when there is no model, and shows only what the installation has', async () => {
    const { el } = await open({ ready: false }, ['reviews']);
    expect(el.textContent).toContain('This installation has no model for it');
    expect(el.querySelectorAll('section').length).toBe(1);
  });
});
