// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { Component, DestroyRef, inject } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RunsRepository } from '../data/runs.repository';
import { ActiveRunsService } from './active-runs';

@Component({ template: '' })
class Page {
  constructor() {
    inject(ActiveRunsService).watch(inject(DestroyRef));
  }
}

afterEach(() => vi.useRealTimers());

describe('the runs that are ingesting now', () => {
  it('are asked for only while something shows them', async () => {
    vi.useFakeTimers();
    const active = vi.fn(async () => []);
    TestBed.configureTestingModule({
      providers: [{ provide: RunsRepository, useValue: { active } }],
    });
    TestBed.inject(ActiveRunsService);
    await vi.advanceTimersByTimeAsync(20_000);
    expect(active).not.toHaveBeenCalled();

    const first = TestBed.createComponent(Page);
    const second = TestBed.createComponent(Page);
    await vi.advanceTimersByTimeAsync(4_500);
    expect(active).toHaveBeenCalledTimes(2);

    first.destroy();
    await vi.advanceTimersByTimeAsync(4_000);
    expect(active).toHaveBeenCalledTimes(3);

    second.destroy();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(active).toHaveBeenCalledTimes(3);
  });
});
