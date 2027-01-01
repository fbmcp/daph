// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it } from 'vitest';
import { DataClock } from '../core/data-clock';
import { DetectionSettings } from '../core/detection-settings';
import { accessOf } from '../testing/access';
import { AgentsRepository } from '../data/agents.repository';
import { AnalyticsRepository } from '../data/analytics.repository';
import { ReportDocumentsRepository } from '../data/report-documents.repository';
import { RunsRepository } from '../data/runs.repository';
import { OverviewNumbers } from '../overview/overview-numbers';
import { WorkspaceStore } from './shared/workspace-store';
import { WorkspaceHub } from './workspace-hub';

async function renderHome() {
  const workspaces = [
    {
      slug: 'hotels',
      title: 'Grand Hotels',
      preset: 'hotels',
      defaultRange: 'all',
      workflows: [{ dto: { id: 'hotels-wf' }, dataset: {} }],
      ruleSets: [],
    },
    {
      slug: 'atm',
      title: 'ATM Fleet',
      preset: 'monitoring',
      defaultRange: '30d',
      workflows: [{ dto: { id: 'atm-wf' }, dataset: {} }],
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
      { provide: OverviewNumbers, useValue: { load: async () => [] } },
      {
        provide: AnalyticsRepository,
        useValue: {
          totals: async () => [
            { workflow: 'hotels-wf', matched: 4200, firstTs: '2025-01-01', lastTs: '2025-12-31' },
          ],
        },
      },
      {
        provide: RunsRepository,
        useValue: {
          work: async () => [
            { status: 'finished', resultStatus: 'succeeded', cancelRequested: false },
          ],
        },
      },
      {
        provide: AgentsRepository,
        useValue: { agents: async () => [{ id: 'a1', online: true, disabled: false }] },
      },
      {
        provide: ReportDocumentsRepository,
        useValue: {
          list: async () => [
            {
              id: 'rep-weekly',
              title: 'Weekly Executive Digest',
              from: '2026-03-01',
              to: '2026-03-07',
              updatedAt: '2026-03-08',
              automatic: { workspace: 'Grand Hotels', cadence: 'weekly', noData: false },
            },
          ],
        },
      },
      { provide: DataClock, useValue: { at: () => Math.floor(Date.now() / 1000) - 120 } },
      {
        provide: DetectionSettings,
        useValue: {
          values: () => ({ overviewMaxItems: 5, terminalShare: 0.5, agentStaleMinutes: 5 }),
        },
      },
      accessOf('viewer', null),
    ],
  });

  const fixture = TestBed.createComponent(WorkspaceHub);
  for (let i = 0; i < 5; i++) {
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r, 0));
  }
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement };
}

describe('the overview on Home', () => {
  it('shows the figures and the quick answers, and no box to ask the assistant', async () => {
    const { el } = await renderHome();
    expect(el.textContent).toContain('Executive overview');
    expect(el.textContent).toContain('Workspace health');
    expect(el.textContent).toContain('Weekly Executive Digest');
    expect(el.querySelector('.qa-grid')).not.toBeNull();
    expect(el.querySelector('input')).toBeNull();
  });
});
