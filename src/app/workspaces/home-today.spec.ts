// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// Home's "Today": no "No spikes" where spikes are not the news.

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
import type { SummaryTotal } from '../data/models/analytics';
import { RunsRepository } from '../data/runs.repository';
import { OverviewNumbers, WorkflowCard } from '../overview/overview-numbers';
import { WorkspaceStore } from './shared/workspace-store';
import { WorkspaceHub } from './workspace-hub';

async function open(
  preset: string,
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
  it('is left out for property sales', async () => {
    const el = await open('real-estate');
    expect(el.querySelector('#look-title')).toBeNull();
    expect(el.textContent).toContain('02 · Workspaces');
    expect(el.textContent).not.toContain('No spikes');
  });

  it('does not show "No spikes" or 0 / 0.0× for a hotels workspace with stored data', async () => {
    const el = await open('hotels', {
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
    const el = await open('monitoring');
    expect(el.querySelector('.quiet')!.textContent).toContain('No spikes.');
    expect(el.textContent).toContain('03 · Workspaces');
  });
});
