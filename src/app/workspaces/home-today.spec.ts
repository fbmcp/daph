// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// Home's "Today": the user's houses first, and no "No spikes" where spikes are not the news.

import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { AssistService } from '../ai/assist';
import { AskPanel } from '../ai/ask-panel';
import { DataClock } from '../core/data-clock';
import { DetectionSettings } from '../core/detection-settings';
import { Me } from '../core/me';
import { AgentsRepository } from '../data/agents.repository';
import { AnalyticsRepository } from '../data/analytics.repository';
import { HousesRepository } from '../data/houses.repository';
import type { SummaryTotal } from '../data/models/analytics';
import type { PortfolioSummary, UpcomingItem } from '../data/models/houses';
import { RunsRepository } from '../data/runs.repository';
import { OverviewNumbers, WorkflowCard } from '../overview/overview-numbers';
import { WorkspaceStore } from './shared/workspace-store';
import { WorkspaceHub } from './workspace-hub';

const task: UpcomingItem = {
  date: '2026-03-15',
  kind: 'maintenance',
  houseId: 'h1',
  houseName: 'Seaside flat',
  itemId: 't1',
  title: 'Smoke alarms',
  overdue: false,
};

async function open(
  preset: string,
  upcoming: UpcomingItem[] | null,
  opts: { cards?: WorkflowCard[]; totals?: SummaryTotal[]; workflowIds?: string[] } = {},
) {
  const workflowIds = opts.workflowIds ?? [];
  const workspaces = [
    {
      slug: 'w',
      title: preset === 'hotels' ? 'Grand Hotels' : 'Sales',
      preset,
      workflows: workflowIds.map((id) => ({ dto: { id }, dataset: {} })),
      ruleSets: [],
    },
  ];
  const summary = {
    asOf: '2026-03-15',
    houseCount: 1,
    upcoming: upcoming ?? [],
    months: [],
  } as unknown as PortfolioSummary;
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      {
        provide: WorkspaceStore,
        useValue: {
          list: { error: () => undefined, hasValue: () => true },
          workspaces: () => workspaces,
          refresh: () => undefined,
        },
      },
      {
        provide: HousesRepository,
        useValue: { available: upcoming !== null, summary: async () => summary },
      },
      { provide: OverviewNumbers, useValue: { load: async () => opts.cards ?? [] } },
      { provide: AnalyticsRepository, useValue: { totals: async () => opts.totals ?? [] } },
      { provide: RunsRepository, useValue: { work: async () => [] } },
      { provide: AgentsRepository, useValue: { agents: async () => [] } },
      { provide: DataClock, useValue: { at: () => 0 } },
      {
        provide: DetectionSettings,
        useValue: { values: () => ({ overviewMaxItems: 5 }) },
      },
      { provide: Me, useValue: { userName: () => null, canChangeWorkflows: () => false } },
      { provide: AssistService, useValue: { available: () => false } },
      { provide: AskPanel, useValue: {} },
    ],
  });
  const fixture = TestBed.createComponent(WorkspaceHub);
  for (let i = 0; i < 4; i++) {
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r, 0));
  }
  fixture.detectChanges();
  return fixture.nativeElement as HTMLElement;
}

describe('Home, Today', () => {
  it('lists what the houses need today', async () => {
    const el = await open('real-estate', [task]);
    expect(el.textContent).toContain('Smoke alarms is due');
    expect(el.textContent).toContain('1 thing needs a look today.');
    expect(el.textContent).not.toContain('No spikes');
    expect(el.querySelector('ul.look')).toBeNull();
  });

  it('says so when the houses need nothing', async () => {
    const el = await open('real-estate', []);
    expect(el.querySelector('.quiet')!.textContent).toContain('Nothing needs you today.');
  });

  it('is left out for property sales without houses', async () => {
    const el = await open('real-estate', null);
    expect(el.querySelector('#look-title')).toBeNull();
    expect(el.textContent).toContain('01 · Workspaces');
    expect(el.textContent).not.toContain('No spikes');
  });

  it('does not show "No spikes" or 0 / 0.0× for a hotels workspace with stored data', async () => {
    const el = await open('hotels', null, {
      workflowIds: ['bookings'],
      cards: [
        {
          id: 'bookings',
          days: [400, 400],
          last24h: 0,
          timed: true,
          rules: [],
          terminals24h: [],
          terminalBaseline: {},
        } as unknown as WorkflowCard,
      ],
      totals: [
        {
          workflow: 'bookings',
          matched: 12400,
          firstTs: '2024-01-01T00:00:00Z',
          lastTs: '2025-12-31T00:00:00Z',
          day: null,
          terminal: null,
          runs: 2,
        },
      ],
    });
    expect(el.querySelector('#look-title')).toBeNull();
    expect(el.textContent).not.toContain('No spikes');
    expect(el.textContent).not.toContain('0.0×');
    expect(el.textContent).toContain('Up to date');
    expect(el.textContent).toContain('12.4k');
    expect(el.textContent).toContain('records · Jan 2024 – Dec 2025');
  });

  it('keeps reporting spikes for monitoring workspaces', async () => {
    const el = await open('monitoring', null);
    expect(el.querySelector('.quiet')!.textContent).toContain('No spikes.');
    expect(el.textContent).toContain('02 · Workspaces');
  });
});
