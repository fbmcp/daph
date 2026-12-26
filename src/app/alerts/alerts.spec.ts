// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { AlertsListBloc } from './alerts-list.bloc';
import { AlertsRepository } from '../data/alerts.repository';
import { Me } from '../core/me';

describe('AlertsListBloc', () => {
  it('loads workspace alerts and updates filter state', async () => {
    const repo = {
      list: vi.fn().mockResolvedValue([
        {
          id: '01J00000000000000000000001',
          fingerprint: 'abc',
          workspace: 'ops',
          kind: 'events_spike',
          signalKey: 'events_spike',
          title: 'Spike on pos-errors',
          summary: '3x usual',
          severity: 'critical',
          state: 'firing',
          firstSeenAt: '2026-12-26T10:00:00Z',
          lastEvaluatedAt: '2026-12-26T10:05:00Z',
          updatedAt: '2026-12-26T10:05:00Z',
        },
      ]),
      summary: vi.fn().mockResolvedValue([
        {
          workspace: 'ops',
          firingCritical: 1,
          firingWarning: 0,
          firingInfo: 0,
          pending: 0,
          acknowledged: 0,
          silenced: 0,
        },
      ]),
      acknowledge: vi.fn().mockResolvedValue({}),
      resolve: vi.fn().mockResolvedValue({}),
      createSilence: vi.fn().mockResolvedValue({}),
    };

    TestBed.configureTestingModule({
      providers: [
        AlertsListBloc,
        { provide: AlertsRepository, useValue: repo },
        { provide: Me, useValue: { canChangeWorkflows: () => true } },
      ],
    });

    const bloc = TestBed.inject(AlertsListBloc);
    bloc.add({ type: 'opened', workspace: 'ops' });
    bloc.add({ type: 'severityFilterSet', severity: 'critical' });
    expect(bloc.state().workspace).toBe('ops');
    expect(bloc.state().severityFilter).toBe('critical');
    expect(bloc.canAct()).toBe(true);
  });
});
