// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { detectionStub } from '../testing/detection-stub';
import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { AssistService } from '../ai/assist';
import { parseConfig, PORTAL_CONFIG, PortalConfig } from '../core/config';
import { DataClock } from '../core/data-clock';
import { Kiosk } from '../core/kiosk';
import { accessOf } from '../testing/access';
import { WorkflowViews } from '../core/workflow-views';
import { AgentsRepository } from '../data/agents.repository';
import { AnalyticsRepository } from '../data/analytics.repository';
import type { DashboardDto } from '../data/dashboard-types';
import { DashboardsRepository } from '../data/dashboards.repository';
import { RecordsRepository } from '../data/records.repository';
import { RulesRepository } from '../data/rules.repository';
import { WorkflowGroupStore } from '../core/workflow-group-store';
import { WorkflowsRepository } from '../data/workflows.repository';
import { WorkspaceStore } from '../workspaces/shared/workspace-store';

// The charts read the colour scheme as they load, and tiles watch their size; jsdom has neither.
vi.hoisted(() => {
  window.matchMedia ??= () =>
    ({ matches: false, addEventListener() {}, removeEventListener() {} }) as never;
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});

@Component({ template: '' })
class Blank {}

const dashboard = {
  id: 'd1',
  title: 'Ops',
  access: 'owner',
  mine: true,
  visibility: 'private',
  sharedWith: 0,
  eTag: 'e1',
  filters: null,
  folder: null,
  tiles: [{ id: 't1', width: 6, spec: { kind: 'note', title: 'Read me', note: 'Hello' } }],
} as unknown as DashboardDto;

async function open(config: Partial<PortalConfig> = {}) {
  const update = vi.fn(async (_id: string, _etag: string, body: object) => ({
    ...dashboard,
    ...body,
  }));
  const checkTile = vi.fn(async (spec: object) => spec);
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', component: Blank }]),
      {
        provide: DashboardsRepository,
        useValue: { list: async () => [dashboard], update, checkTile },
      },
      { provide: WorkspaceStore, useValue: { workspaces: signal([]) } },
      { provide: PORTAL_CONFIG, useValue: parseConfig(config) },
      { provide: AssistService, useValue: { available: signal(false), check: async () => false } },
      { provide: Kiosk, useValue: { active: signal(false), rotate: signal(0) } },
      accessOf('viewer'),
      { provide: DataClock, useValue: { at: (now = 1_800_000_000) => now } },
      detectionStub,
      { provide: WorkflowViews, useValue: {} },
      {
        provide: WorkflowGroupStore,
        useValue: { groups: signal([]), error: signal(null), load: async () => {} },
      },
      { provide: WorkflowsRepository, useValue: { workflows: async () => [] } },
      {
        provide: AnalyticsRepository,
        useValue: { totals: async () => [], totalsOf: async () => [] },
      },
      { provide: RulesRepository, useValue: { rules: async () => [] } },
      { provide: RecordsRepository, useValue: {} },
      { provide: AgentsRepository, useValue: { agents: async () => [] } },
    ],
  });
  const { DashboardPage } = await import('./dashboard-page');
  const fixture = TestBed.createComponent(DashboardPage);
  await fixture.whenStable();
  const el = fixture.nativeElement as HTMLElement;
  const button = (label: string) =>
    [...el.querySelectorAll('button')].find((b) => b.textContent?.trim().endsWith(label))!;
  return { fixture, el, button, update, checkTile };
}

describe('DashboardPage', () => {
  it('draws the saved dashboard, expands a tile and opens the forms', async () => {
    const { fixture, el, button } = await open();

    expect(el.querySelector('h1')?.textContent).toContain('Ops');
    expect(el.querySelector('app-tile')?.textContent).toContain('Hello');
    expect(el.querySelector('app-filter-bar')).not.toBeNull();

    button('Add tile').click();
    await fixture.whenStable();
    expect(el.querySelector('app-tile-form')?.textContent).toContain('Add a tile');

    const select = el.querySelector<HTMLSelectElement>('app-tile-form select')!;
    select.value = 'note';
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(el.querySelector('app-tile-form textarea')).not.toBeNull();
  });

  it.each([
    [false, true],
    [true, false],
  ])('with separate users %s, sharing is there: %s', async (separateUsers, there) => {
    const { fixture, el } = await open({ separateUsers });
    el.querySelector<HTMLButtonElement>('[aria-label="Dashboard actions"]')!.click();
    await fixture.whenStable();
    const items = [...document.querySelectorAll('.menu-item')].map((i) => i.textContent!.trim());
    expect(items).toContain('Delete dashboard');
    expect(items.includes('Share…')).toBe(there);
  });

  it('saves a filter picked in the bar with the dashboard', async () => {
    const { fixture, el, update } = await open();

    const source = el.querySelector<HTMLInputElement>('app-filter-bar input.mono')!;
    source.value = 'T1';
    source.dispatchEvent(new Event('change'));
    await fixture.whenStable();

    expect(update).toHaveBeenCalledOnce();
    expect(update.mock.calls[0]![2]).toMatchObject({ filters: { terminal: 'T1' } });
    expect(el.querySelector<HTMLInputElement>('app-filter-bar input.mono')!.value).toBe('T1');
  });

  it('adds a checked tile, removes it and puts it back', async () => {
    const { fixture, el, button, update, checkTile } = await open();
    const tilesSaved = () => (update.mock.calls.at(-1)![2] as DashboardDto).tiles;

    button('Add tile').click();
    await fixture.whenStable();
    const kind = el.querySelector<HTMLSelectElement>('app-tile-form select')!;
    kind.value = 'note';
    kind.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    const text = el.querySelector<HTMLTextAreaElement>('app-tile-form textarea')!;
    text.value = 'Second';
    text.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    const add = [...el.querySelectorAll<HTMLButtonElement>('app-tile-form button')].find((b) =>
      /^Add/.test(b.textContent!.trim()),
    )!;
    add.click();
    await vi.waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    await fixture.whenStable();
    expect(checkTile).toHaveBeenCalledOnce();
    expect(tilesSaved().map((t) => t.spec.note)).toEqual(['Hello', 'Second']);
    expect(el.querySelector('app-tile-form')).toBeNull();

    // The tile menu lives in an overlay, which jsdom does not lay out: send what it sends.
    const { DashboardPageBloc } = await import('./dashboard-page.bloc');
    const bloc = fixture.debugElement.injector.get(DashboardPageBloc);
    bloc.add({ type: 'tileRemoved', tile: bloc.tiles()[0]!, index: 0 });
    await vi.waitFor(() => expect(tilesSaved().map((t) => t.spec.note)).toEqual(['Second']));
    await fixture.whenStable();
    button('Undo').click();
    await vi.waitFor(() =>
      expect(tilesSaved().map((t) => t.spec.note)).toEqual(['Hello', 'Second']),
    );
  });

  it('saves the thresholds typed for a tile', async () => {
    const { fixture, el, button, update } = await open();

    button('Add tile').click();
    await fixture.whenStable();
    const kind = el.querySelector<HTMLSelectElement>('app-tile-form select')!;
    kind.value = 'attention';
    kind.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    const ratio = el.querySelector<HTMLInputElement>('app-tile-form .thresholds input')!;
    ratio.value = '4';
    ratio.dispatchEvent(new Event('input'));
    await fixture.whenStable();
    [...el.querySelectorAll<HTMLButtonElement>('app-tile-form button')]
      .find((b) => /^Add/.test(b.textContent!.trim()))!
      .click();
    await vi.waitFor(() => expect(update).toHaveBeenCalledOnce());

    const saved = (update.mock.calls[0]![2] as DashboardDto).tiles[1]!;
    expect(saved.spec).toMatchObject({ kind: 'attention', thresholds: { eventsRatio: 4 } });
  });
});
