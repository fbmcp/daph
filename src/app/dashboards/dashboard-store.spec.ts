// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { Api } from '../api/generated/api';
import { createDashboard } from '../api/generated/functions';
import { DashboardDto, DashboardTile } from '../api/generated/models';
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
