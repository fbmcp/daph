// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { AskPanel } from '../ai/ask-panel';
import { AssistEvent, AssistService } from '../ai/assist';
import { DataClock } from '../core/data-clock';
import { DetectionSettings } from '../core/detection-settings';
import { Me } from '../core/me';
import { AgentsRepository } from '../data/agents.repository';
import { AnalyticsRepository } from '../data/analytics.repository';
import { AssistRepository } from '../data/assist.repository';
import { HousesRepository } from '../data/houses.repository';
import { ReportDocumentsRepository } from '../data/report-documents.repository';
import { RunsRepository } from '../data/runs.repository';
import { OverviewNumbers } from '../overview/overview-numbers';
import { WorkspaceStore } from './shared/workspace-store';
import { WorkspaceHub } from './workspace-hub';

async function renderHome(opts: {
  aiEnabled: boolean;
  streamEvents?: AssistEvent[];
}) {
  const aiSig = signal(opts.aiEnabled);
  const askOnBoards = vi.fn(async () => undefined);
  const chat = vi.fn(async function* () {
    for (const ev of opts.streamEvents ?? []) {
      yield ev;
    }
  });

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
      { provide: HousesRepository, useValue: { available: false, summary: async () => null } },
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
      {
        provide: AssistRepository,
        useValue: {
          info: async () => ({
            enabled: opts.aiEnabled,
            provider: 'openai',
            model: 'gpt-4o-mini',
            cloud: false,
            maxToolRounds: 4,
          }),
          chat,
        },
      },
      { provide: DataClock, useValue: { at: () => Math.floor(Date.now() / 1000) - 120 } },
      {
        provide: DetectionSettings,
        useValue: { values: () => ({ overviewMaxItems: 5, terminalShare: 0.5, agentStaleMinutes: 5 }) },
      },
      { provide: Me, useValue: { userName: () => null, canChangeWorkflows: () => false } },
      { provide: AssistService, useValue: { available: aiSig.asReadonly() } },
      { provide: AskPanel, useValue: { askOnBoards, ask: vi.fn() } },
    ],
  });

  const fixture = TestBed.createComponent(WorkspaceHub);
  for (let i = 0; i < 5; i++) {
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise((r) => setTimeout(r, 0));
  }
  fixture.detectChanges();
  return { fixture, el: fixture.nativeElement as HTMLElement, chat, askOnBoards };
}

describe('ExecutiveOverview modes on Home', () => {
  it('renders deterministic mode (KPI ribbon + Quick Answers grid, no AI box) when LLMs are off', async () => {
    const { el } = await renderHome({ aiEnabled: false });
    expect(el.textContent).toContain('Executive overview');
    expect(el.textContent).toContain('Workspace health');
    expect(el.textContent).toContain('Weekly Executive Digest');
    expect(el.querySelector('.qa-grid')).not.toBeNull();
    expect(el.querySelector('.ask-box')).toBeNull();
  });

  it('renders AI-assisted mode and streams a compact inline answer card when LLMs are on', async () => {
    const { fixture, el, chat } = await renderHome({
      aiEnabled: true,
      streamEvents: [
        { type: 'step', text: 'Reading workspace totals' },
        {
          type: 'text',
          delta: '**All workspaces are steady.**\nFollow-up: Which hotel had the highest ADR?',
        },
        { type: 'done' },
      ],
    });

    expect(el.querySelector('.qa-grid')).toBeNull();
    expect(el.querySelector('.ask-box')).not.toBeNull();
    expect(el.querySelector('.takeaways')).toBeNull();
    expect(el.querySelector('.briefing-link')?.textContent).toContain('Weekly Executive Digest');
    expect(el.textContent).toContain('Local model');

    const chip = el.querySelector('.chips .chip') as HTMLButtonElement | null;
    expect(chip).not.toBeNull();
    chip!.click();

    for (let i = 0; i < 4; i++) {
      fixture.detectChanges();
      await fixture.whenStable();
      await new Promise((r) => setTimeout(r, 0));
    }
    fixture.detectChanges();

    expect(chat).toHaveBeenCalledTimes(1);
    const card = el.querySelector('.inline-answer');
    expect(card).not.toBeNull();
    expect(card!.textContent).toContain('All workspaces are steady.');
    expect(card!.textContent).toContain('Which hotel had the highest ADR?');
    expect(card!.textContent).toContain('Open in full chat');
  });
});
