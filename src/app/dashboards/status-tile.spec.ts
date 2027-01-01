// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { DataClock } from '../core/data-clock';
import { DetectionSettings } from '../core/detection-settings';
import { AgentsRepository } from '../data/agents.repository';
import { RequestCache } from '../data/request-cache';
import { RunsRepository } from '../data/runs.repository';
import { OverviewNumbers } from '../overview/overview-numbers';
import { accessOf, Kind } from '../testing/access';
import type { TileSpec } from '../data/dashboard-types';
import { StatusTileBloc } from './status-tile.bloc';

async function lines(user: Kind, kind: TileSpec['kind']) {
  const asked: string[] = [];
  TestBed.configureTestingModule({
    providers: [
      StatusTileBloc,
      accessOf(user),
      {
        provide: AgentsRepository,
        useValue: {
          agents: async () => {
            asked.push('agents');
            return [
              { id: 'a1', displayName: 'Reader', online: true, disabled: false, workflows: [] },
            ];
          },
        },
      },
      {
        provide: RunsRepository,
        useValue: {
          work: async () => {
            asked.push('work');
            return [];
          },
        },
      },
      { provide: RequestCache, useValue: { version: signal(0) } },
      { provide: OverviewNumbers, useValue: { load: async () => [] } },
      { provide: DataClock, useValue: { at: () => 0 } },
      {
        provide: DetectionSettings,
        useValue: {
          values: () => ({ overviewMaxItems: 5, agentStaleMinutes: 2, terminalShare: 0.5 }),
        },
      },
    ],
  });
  const bloc = TestBed.inject(StatusTileBloc);
  bloc.add({ type: 'opened', spec: { kind } as TileSpec, config: {} });
  await vi.waitFor(() => {
    TestBed.tick();
    expect(bloc.view.hasValue()).toBe(true);
  });
  return { asked, text: bloc.view.value()!.map((l) => l.text) };
}

describe('status tiles', () => {
  it.each(['agents', 'runs', 'attention'] as const)(
    'asks for no runs and agents for a customer: %s',
    async (kind) => {
      const { asked, text } = await lines('customer', kind);
      expect(asked).toEqual([]);
      expect(text).toEqual(
        kind === 'attention' ? [] : ['Only those who run this installation see this.'],
      );
    },
  );

  it('lists the agents for those who may see them', async () => {
    const { asked, text } = await lines('viewer', 'agents');
    expect(asked).toEqual(['agents']);
    expect(text).toEqual(['Reader']);
  });
});
