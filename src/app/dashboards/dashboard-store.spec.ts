// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { Api } from '../api/generated/api';
import { createDashboard, updateDashboard } from '../api/generated/functions';
import type { DashboardDto, DashboardTile } from '../data/dashboard-types';
import { canEdit, DashboardStore } from './dashboard-store';

describe('DashboardStore.addTile', () => {
  it('makes a first dashboard for the tile when the user has none', async () => {
    const calls: { fn: unknown; params: unknown }[] = [];
    const api = {
      invoke: async (fn: unknown, params: { body: { title: string; tiles: DashboardTile[] } }) => {
        calls.push({ fn, params });
        return { id: 'd1', access: 'owner', mine: true, ...params.body } as unknown as DashboardDto;
      },
    };
    TestBed.configureTestingModule({ providers: [{ provide: Api, useValue: api }] });
    const store = TestBed.inject(DashboardStore);
    const tile = { id: 't1' } as DashboardTile;

    expect(await store.addTile(tile)).toBe(true);
    expect(calls.map((c) => c.fn)).toEqual([createDashboard]);
    expect(store.current()?.tiles).toEqual([tile]);
  });
});

describe('DashboardStore.addTile together', () => {
  it('puts tiles kept at once into one new dashboard', async () => {
    let made = 0;
    const api = {
      invoke: async (fn: unknown, params: { body: Partial<DashboardDto> }) => {
        if (fn === createDashboard) made++;
        await Promise.resolve();
        return {
          id: 'd1',
          access: 'owner',
          mine: true,
          eTag: '"1"',
          ...params.body,
        } as unknown as DashboardDto;
      },
    };
    TestBed.configureTestingModule({ providers: [{ provide: Api, useValue: api }] });
    const store = TestBed.inject(DashboardStore);
    const tiles = ['a', 'b', 'c'].map((id) => ({ id }) as DashboardTile);

    await Promise.all(tiles.map((t) => store.addTile(t)));

    expect(made).toBe(1);
    expect(store.current()?.tiles.map((t) => t.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('canEdit', () => {
  it('lets the owner and people with edit access change a dashboard', () => {
    expect(canEdit({ access: 'owner' })).toBe(true);
    expect(canEdit({ access: 'edit' })).toBe(true);
  });

  it('keeps everyone else read-only', () => {
    expect(canEdit({ access: 'view' })).toBe(false);
    expect(canEdit({ access: 'something-new' })).toBe(false);
  });

  it('allows changes before any dashboard is open, so the first one can be made', () => {
    expect(canEdit(null)).toBe(true);
    expect(canEdit(undefined)).toBe(true);
  });
});

describe('DashboardStore.removeTile', () => {
  async function open(ids: string[]) {
    let version = 0;
    const api = {
      invoke: async (fn: unknown, params: { body: Partial<DashboardDto> }) => {
        if (fn === updateDashboard) version++;
        return {
          id: 'd1',
          access: 'owner',
          mine: true,
          eTag: `"${version}"`,
          ...params.body,
        } as unknown as DashboardDto;
      },
    };
    TestBed.configureTestingModule({ providers: [{ provide: Api, useValue: api }] });
    const store = TestBed.inject(DashboardStore);
    await store.create(
      'x',
      ids.map((id) => ({ id }) as DashboardTile),
    );
    return store;
  }

  it('removes every tile, one after the other', async () => {
    const store = await open(['a', 'b', 'c']);
    for (const id of ['a', 'b', 'c']) await store.removeTile(id);
    expect(store.current()?.tiles).toEqual([]);
  });

  it('removes every tile when the clicks come before the saves finish', async () => {
    const store = await open(['a', 'b', 'c']);
    await Promise.all(['a', 'b', 'c'].map((id) => store.removeTile(id)));
    expect(store.current()?.tiles).toEqual([]);
  });
});
