// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AssistService } from '../ai/assist';
import { PORTAL_CONFIG } from '../core/config';
import { GuestAiRepository } from '../data/guest-ai.repository';
import type {
  GuestAiChoice,
  GuestAiMode,
  GuestAiModel,
  GuestAiModelChange,
  GuestText,
} from '../data/models/guest-ai';
import { AiModelsSettings } from './ai-models';
import { GuestAiSettings } from './guest-ai';

const SAVED: GuestAiModel = {
  saved: true,
  baseUrl: 'https://models.example/v1',
  model: 'sorter',
  replyModel: 'writer',
  apiKeySet: true,
  apiKeyHint: '…abcd',
  parallel: 8,
  thinkingTokens: 0,
  limitName: 'max_tokens',
  options: '{"temperature":0}',
  hosts: ['models.example'],
  ownServers: false,
};

function provide(choice: Partial<GuestAiChoice>, model: Partial<GuestAiModel>) {
  let now: GuestAiChoice = {
    mode: 'on',
    ready: true,
    updatedBy: null,
    updatedAt: null,
    ...choice,
  };
  const at = { ...SAVED, ...model };
  const repo = {
    choice: vi.fn(async (_: GuestText) => now),
    switchTo: vi.fn(async (_: GuestText, mode: GuestAiMode) => {
      now = { ...now, mode, updatedBy: 'boss', updatedAt: '2026-12-30T10:00:00Z' };
      return now;
    }),
    model: vi.fn(async (_: GuestText) => at),
    // As the service does it: another server switches the work off.
    saveModel: vi.fn(async (_: GuestText, c: GuestAiModelChange) => {
      if (c.baseUrl !== at.baseUrl) now = { ...now, mode: 'off' };
      return { ...at, saved: true, baseUrl: c.baseUrl ?? null, model: c.model ?? null };
    }),
    removeModel: vi.fn(async () => {
      now = { ...now, mode: 'off' };
      return { ...at, saved: false, baseUrl: null, model: null, hosts: [] };
    }),
    tryModel: vi.fn(async () => ({ ok: false, message: 'sorter: The model does not answer.' })),
    names: vi.fn(async () => ['sorter', 'writer']),
  };
  TestBed.configureTestingModule({
    providers: [
      { provide: GuestAiRepository, useValue: repo },
      { provide: PORTAL_CONFIG, useValue: { crudUrl: '/crud', messagesUrl: '/messages' } },
      { provide: AssistService, useValue: { configured: false } },
    ],
  });
  return repo;
}

async function open(
  choice: Partial<GuestAiChoice> = {},
  model: Partial<GuestAiModel> = {},
  kind: GuestText = 'reviews',
  read?: () => Promise<GuestAiModel>,
) {
  const repo = provide(choice, model);
  if (read) repo.model.mockImplementation(read);
  const fixture = TestBed.createComponent(GuestAiSettings);
  fixture.componentRef.setInput('kind', kind);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const press = async (label: string) => {
    [...el.querySelectorAll('button')].find((b) => b.textContent!.trim() === label)!.click();
    await fixture.whenStable();
  };
  const field = (label: string) =>
    [...el.querySelectorAll('.field')]
      .find((f) => f.querySelector('.label')!.textContent === label)!
      .querySelector<HTMLInputElement>('input, select')!;
  const type = async (label: string, value: string) => {
    field(label).value = value;
    field(label).dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  const chosen = () => el.querySelector('[aria-checked=true]')!.textContent!.trim();
  return { el, repo, press, field, type, chosen };
}

afterEach(() => vi.restoreAllMocks());

describe('the AI for guests’ texts', () => {
  it('says where the texts go, and asks before they go there', async () => {
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
    const { el, repo, press, chosen } = await open({ mode: 'off' });
    expect(el.textContent).toContain('Reviews would go to models.example.');
    await press('On');
    expect(ask.mock.calls[0]![0]).toContain('sent to models.example');
    expect(repo.switchTo).not.toHaveBeenCalled();
    ask.mockReturnValue(true);
    await press('On');
    expect(repo.switchTo.mock.calls).toEqual([['reviews', 'on', ['models.example']]]);
    expect(chosen()).toBe('On');
    expect(el.textContent).toContain('Changed by boss');
    await press('On');
    expect(repo.switchTo).toHaveBeenCalledTimes(1);
  });

  it('can be switched off, and not on, while nobody can tell where the texts would go', async () => {
    const away = async () => {
      throw new HttpErrorResponse({ status: 503 });
    };
    const { el, repo, press, chosen } = await open({ mode: 'on' }, {}, 'reviews', away);
    expect(el.textContent).toContain('cannot be read right now');
    await press('Off');
    expect(chosen()).toBe('Off');
    await press('On');
    expect(chosen()).toBe('Off');
    expect(repo.switchTo.mock.calls).toEqual([['reviews', 'off', []]]);
  });

  it('asks nothing for servers of the installation', async () => {
    const ask = vi.spyOn(window, 'confirm');
    const { el, press, chosen } = await open(
      { mode: 'off' },
      { saved: false, hosts: ['own-models'], ownServers: true },
    );
    expect(el.textContent).toContain('own servers (own-models)');
    await press('On');
    expect(ask).not.toHaveBeenCalled();
    expect(chosen()).toBe('On');
  });

  it('sends what was entered, and the key only when one was typed', async () => {
    const { repo, press, field, type } = await open();
    expect(field('API key').placeholder).toContain('…abcd');
    await type('Model', 'better');
    await press('Save');
    await type('API key', ' k ');
    await type('Questions at the same time', '');
    await press('Try it');
    const same = {
      baseUrl: 'https://models.example/v1',
      model: 'better',
      limitName: 'max_tokens',
      options: '{"temperature":0}',
      replyModel: 'writer',
      thinkingTokens: 0,
    };
    expect(repo.saveModel.mock.calls).toEqual([['reviews', { ...same, parallel: 8 }]]);
    expect(repo.tryModel.mock.calls).toEqual([['reviews', { ...same, apiKey: 'k' }]]);
  });

  it('shows that another server switched the AI off', async () => {
    const { el, press, type, chosen } = await open();
    await type('Address', 'https://elsewhere.example/v1');
    await press('Save');
    expect(chosen()).toBe('Off');
    expect(el.textContent).toContain('so the AI was switched off');
  });

  it('shows what is wrong next to its field, and keeps what was typed', async () => {
    const { el, repo, press, type, field } = await open({}, {}, 'messages');
    expect(el.textContent).not.toContain('Model for replies');
    await type('Extra tokens for thinking', 'many');
    await press('Save');
    expect(repo.saveModel).not.toHaveBeenCalled();
    expect(el.textContent).toContain('A whole number.');
    expect(el.querySelector('details')!.open).toBe(true);

    await type('Extra tokens for thinking', '5');
    repo.saveModel.mockRejectedValueOnce(
      new HttpErrorResponse({ status: 400, error: { errors: { apiKey: ['Enter it again.'] } } }),
    );
    await press('Save');
    expect(el.textContent).toContain('Enter it again.');
    expect(field('Extra tokens for thinking').value).toBe('5');
    await press('Try it');
    expect(el.textContent).toContain('The model does not answer.');
  });

  it('starts empty while the model comes from the installation’s settings', async () => {
    const { el, field } = await open({}, { saved: false });
    expect(field('Address').value).toBe('');
    expect(field('API key').placeholder).toBe('Paste the key');
    expect(el.textContent).not.toContain('Delete the saved model');
  });

  it('lists the models, and deletes the saved one after asking', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { el, press, chosen, field } = await open();
    await press('List models');
    expect(el.textContent).toContain('2 models');
    await press('Delete the saved model');
    expect(chosen()).toBe('Off');
    expect(field('Address').value).toBe('');
    expect(el.textContent).toContain('are deleted');
  });

  it('keeps the old choice when switching fails, and says so', async () => {
    const { el, repo, press, chosen } = await open();
    repo.switchTo.mockRejectedValueOnce(new Error('no'));
    await press('Off');
    expect(chosen()).toBe('On');
    expect(el.textContent).toContain('could not be saved');
  });
});

describe('the page of all AI models', () => {
  it('leaves one part usable when another service is away', async () => {
    const repo = provide({}, {});
    repo.choice.mockImplementation(async (kind) => {
      if (kind === 'reviews') throw new Error('away');
      return { mode: 'off', ready: true, updatedBy: null, updatedAt: null };
    });
    repo.model.mockImplementation(async (kind) => {
      if (kind === 'reviews') throw new HttpErrorResponse({ status: 503 });
      return SAVED;
    });
    const fixture = TestBed.createComponent(AiModelsSettings);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('app-ai-model-settings')).toBeNull();
    const [reviews, messages] = el.querySelectorAll('app-guest-ai-settings');
    expect(reviews!.textContent).toContain('cannot be read right now');
    expect(reviews!.querySelector('form')).toBeNull();
    expect(messages!.textContent).toContain('no answer is drafted');
    expect(messages!.querySelector('form')).not.toBeNull();
  });
});
