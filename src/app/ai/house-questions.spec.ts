// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { parseConfig, PORTAL_CONFIG } from '../core/config';
import { HousesRepository } from '../data/houses.repository';
import { AiChat } from './ai-chat';
import { AssistService } from './assist';
import { ChatBloc } from './chat.bloc';
import { HouseQuestions } from './house-questions';

const ID = '3f2b8c1e-5d4a-4e7b-9c2d-1a2b3c4d5e6f';

@Component({ template: '' })
class Blank {}

describe('questions about the houses', () => {
  it('know the house of the page, and are not asked on the market pages', async () => {
    const house = vi.fn(async (id: string) => ({ id, name: 'Sea view' }));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: '**', component: Blank }]),
        { provide: PORTAL_CONFIG, useValue: parseConfig({ crudUrl: 'https://houses.test' }) },
        { provide: AssistService, useValue: { houses: signal(true) } },
        { provide: HousesRepository, useValue: { house } },
      ],
    });
    const questions = TestBed.inject(HouseQuestions);
    const go = (url: string) => TestBed.inject(Router).navigateByUrl(url);

    await go(`/houses/${ID}?tab=bookings`);
    await vi.waitFor(() => expect(questions.houseName()).toBe('Sea view'));
    expect(questions.here()).toBe(true);
    expect(questions.scope()).toEqual({
      preset: 'real-estate',
      domain: 'own-houses',
      workspace: 'Your houses',
      entity: `Sea view (house id ${ID})`,
    });

    await go('/money');
    expect(questions.houseName()).toBeNull();
    expect(questions.scope().entity).toBeUndefined();

    await go('/w/dubai');
    expect(questions.here()).toBe(false);
    expect(house).toHaveBeenCalledOnce();
  });
});

describe('the chat about the houses', () => {
  const turn = {
    question: 'Which rents are unpaid?',
    steps: ['Looking up your houses', 'Checking tenants and rents'],
    text: '**One rent is late.**',
    tiles: [],
    error: null,
    done: true,
  };

  function draw(preset: string) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: ChatBloc,
          useValue: {
            add: () => {},
            info: {
              value: signal({ model: 'm', cloud: true, host: 'ai.test' }),
              error: signal(null),
            },
            turns: signal([turn]),
            busy: signal(false),
            saved: signal([]),
            starters: signal([]),
            reports: { hasValue: () => false, isLoading: signal(false) },
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(AiChat);
    fixture.componentRef.setInput('scope', { preset, workspace: 'Your houses' });
    return fixture;
  }

  it('says that guests and tenants are sent, and keeps answers out of ratings and reports', async () => {
    const fixture = draw('houses');
    await fixture.whenStable();
    const text = (fixture.nativeElement as HTMLElement).textContent!.replace(/\s+/g, ' ');
    expect(text).toContain('your houses, guests and tenants are sent to ai.test.');
    expect(text).toContain('Looked in 2 places');
    expect(text).toContain('Save question');
    expect(text).not.toMatch(/Add to report|👍|👎/);
  });

  it('keeps ratings and reports for the data chat', async () => {
    const fixture = draw('real-estate');
    await fixture.whenStable();
    const text = (fixture.nativeElement as HTMLElement).textContent!;
    expect(text).toMatch(/👍[\s\S]*Add to report/);
    expect(text).not.toContain('guests and tenants');
  });
});
