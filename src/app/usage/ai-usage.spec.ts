// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { AssistRepository } from '../data/assist.repository';
import { AssistantRepository } from '../data/assistant.repository';
import { AiUsage } from './ai-usage';

async function open(used = 1200, reservedTokens = 0, monthlyTokens = 5000) {
  const budget = { monthlyTokens, usedTokens: used, reservedTokens, updatedBy: '' };
  const settings = {
    budget: vi.fn(async () => ({ ...budget })),
    storeBudget: vi.fn(async (tokens: number) => ({ ...budget, monthlyTokens: tokens })),
  };
  TestBed.configureTestingModule({
    providers: [
      {
        provide: AssistRepository,
        useValue: { configured: true, usage: async () => [], info: async () => null },
      },
      { provide: AssistantRepository, useValue: settings },
    ],
  });
  const fixture = TestBed.createComponent(AiUsage);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const save = async (value: string) => {
    el.querySelector<HTMLInputElement>('.budget input')!.value = value;
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    await fixture.whenStable();
  };
  return { el, settings, save };
}

describe("the assistant's monthly budget", () => {
  it('shows what is used of it, and saves a change', async () => {
    const { el, settings, save } = await open();
    expect(el.textContent).toMatch(/used 1,200 of\s+5,000 tokens/);
    expect(el.textContent).not.toContain('paused');
    await save('9000');
    expect(settings.storeBudget).toHaveBeenCalledWith(9000);
    expect(settings.budget).toHaveBeenCalledTimes(2);
    expect(el.textContent).toContain('Saved.');
  });

  it('says when it is used up', async () => {
    const { el } = await open(5000);
    expect(el.textContent).toContain('The budget is used up.');
  });

  it('counts what is set aside, as the service does', async () => {
    const { el } = await open(4000, 1000);
    expect(el.textContent).toContain('1,000 more are set aside');
    expect(el.textContent).toContain('The budget is used up.');
  });

  it('names no next month when the budget is 0', async () => {
    const { el } = await open(0, 0, 0);
    expect(el.textContent).toContain('paused until the budget is raised');
    expect(el.textContent).not.toContain('next month');
  });

  it('saves nothing that is not a whole number of tokens', async () => {
    const { el, settings, save } = await open();
    for (const wrong of ['', '-1', '1.5', '1000000000001']) await save(wrong);
    expect(settings.storeBudget).not.toHaveBeenCalled();
    expect(el.textContent).toContain('Enter a whole number of tokens');
  });
});
