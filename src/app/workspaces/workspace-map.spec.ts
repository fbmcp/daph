// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The map inside the real workspace shell, reached by the app's own route: when its tab shows, and that the address
// keeps what is picked.

import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { describe, expect, it, vi } from 'vitest';
import { Api } from '../api/generated/api';
import * as fn from '../api/generated/functions';
import { routes } from '../app.routes';
import { AuthApi } from '../auth-api/auth-api';
import { AuthState } from '../core/auth';
import { parseConfig, PORTAL_CONFIG } from '../core/config';
import { accessOf } from '../testing/access';

vi.hoisted(() => {
  window.matchMedia ??= () =>
    ({
      matches: false,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
    }) as never;
});

const sales = (slots: object, role = 'sales') => ({
  id: 'dubai-sales',
  latestRevision: 1,
  updatedAt: '2026-01-01T00:00:00Z',
  dataset: {
    shape: 'events',
    fields: { area_name: 'dimension', price: 'measure' },
    dashboard: {
      title: 'Real estate',
      preset: 'real-estate',
      role,
      currency: 'AED',
      slots,
    },
  },
  thresholds: null,
});
const area = { placeId: 'dubai/marina', name: 'Marina', homes: 90, median: 1, rate: 2, change: 0 };
const city = {
  id: 'dubai',
  name: 'Dubai',
  currency: 'AED',
  credit: 'Credit',
  asking: false,
  kinds: ['sale', 'rent'],
  outline: [],
  places: [{ id: 'dubai/marina', name: 'Marina', also: [], lat: 25, lon: 55 }],
};

const total = {
  value: 'Marina',
  homes: 30,
  priced: 30,
  p25: 1,
  median: 2_000_000,
  p75: 3,
  medianRate: 20,
};

async function open(url: string, slots: object, role?: string, crudUrl = '') {
  const invoke = async (f: unknown) => {
    if (f === fn.listWorkflows) return { items: [sales(slots, role)] };
    if (f === fn.listHomePlaces) return [city];
    if (f === fn.getHomes) return [{ market: 'AED', homes: 40 }];
    if (f === fn.getHomeTotals) return { items: [total], all: { ...total, value: '' } };
    if (f === fn.getHomeAreas)
      return { city: 'dubai', currency: 'AED', from: null, to: null, areas: [area] };
    throw new HttpErrorResponse({ status: 404 });
  };
  // The app's own route, without its guards: who may enter is not what this tests.
  const real = routes.find((r) => r.path === 'w/:workspace/map')!;
  const other = routes.find((r) => r.path === 'w/:workspace')!;
  const bare = [real, other].map(({ path, data, loadComponent }) => ({
    path,
    data,
    loadComponent,
  }));
  TestBed.configureTestingModule({
    providers: [
      provideRouter(bare, withComponentInputBinding()),
      { provide: Api, useValue: { invoke, rootUrl: '' } },
      { provide: AuthApi, useValue: { invoke } },
      accessOf('viewer'),
      { provide: PORTAL_CONFIG, useValue: parseConfig({ crudUrl }) },
      {
        provide: AuthState,
        useValue: { signedIn: signal(true), name: signal(''), admin: signal(false) },
      },
    ],
  });
  const harness = await RouterTestingHarness.create(url);
  const settle = async () => {
    for (let i = 0; i < 6; i++) {
      harness.detectChanges();
      await new Promise((r) => setTimeout(r, 0));
    }
  };
  await settle();
  return { el: harness.routeNativeElement!, settle };
}

describe('the map in the workspace', () => {
  it('has a tab, and keeps the picked area and the other choices in the address', async () => {
    const { el, settle } = await open('/w/real-estate/map?show=rent&beds=2', {
      homes: { city: 'dubai' },
    });
    expect(el.querySelector('.sectors a.on')!.textContent).toContain('Map');
    expect(el.querySelector('app-area-map circle')).not.toBeNull();
    el.querySelector('app-area-map circle')!.dispatchEvent(new Event('click'));
    await settle();
    expect(TestBed.inject(Router).url).toBe(
      '/w/real-estate/map?show=rent&beds=2&area=dubai%2Fmarina',
    );
    expect(el.querySelector('.picked h3')!.textContent).toContain('Marina');
  });

  it('has a tab for a workspace with adverts alone', async () => {
    const { el } = await open('/w/real-estate/map', {}, 'listings');
    expect(el.querySelector('app-area-map')).not.toBeNull();
  });

  it('is not offered when no workflow has homes by area', async () => {
    const { el } = await open('/w/real-estate/map', {});
    expect(el.querySelector('app-area-map')).toBeNull();
    expect(el.textContent).toContain('The map is not available here');
    expect(el.querySelector('.sectors')).toBeNull();
  });

  it('is one market of adverts for people who own houses: no sales, no technical words', async () => {
    const { el } = await open(
      '/w/real-estate',
      { city: 'dubai', region: 'Dubai' },
      'listings',
      '/gateway/houses',
    );
    expect(el.querySelector('app-market-homes')).not.toBeNull();
    expect(el.querySelector('app-real-estate-dashboard')).toBeNull();
    expect([...el.querySelectorAll('.sectors a')].map((a) => a.textContent!.trim())).toEqual([
      'Asking prices',
      'Map',
    ]);
    expect(el.textContent).toContain('30 homes for sale in Dubai');
    expect(el.textContent).not.toMatch(/sold|workspace|workflow|median/i);
  });
});
