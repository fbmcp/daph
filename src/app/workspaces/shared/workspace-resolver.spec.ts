// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import type { WorkflowDto } from '../../api/generated/models';
import {
  resolveWorkspaces,
  slugifyWorkspace,
  stringSlot,
  workflowByRole,
} from './workspace-resolver';

function wf(id: string, dataset: Record<string, unknown>): WorkflowDto {
  return {
    id,
    description: null,
    latestRevision: 1,
    updatedAt: '2026-12-01T00:00:00Z',
    dataset,
  } as unknown as WorkflowDto;
}

describe('workspace-resolver', () => {
  it('slugifies workspace names cleanly', () => {
    expect(slugifyWorkspace('ATM Always-On')).toBe('atm-always-on');
    expect(slugifyWorkspace('School 2025/26')).toBe('school-2025-26');
    expect(slugifyWorkspace('  Hotel Management  ')).toBe('hotel-management');
  });

  it('groups workflows by dataset.group and preserves explicit presets', () => {
    const list = resolveWorkspaces([
      wf('always-on-warnings', {
        group: 'ATM Always-On',
        shape: 'events',
        mode: 'append',
        source: { label: 'ATM' },
        dashboard: { preset: 'monitoring', role: 'warnings', severity: 'low' },
      }),
      wf('always-on-ueh-exceptions', {
        group: 'ATM Always-On',
        shape: 'events',
        mode: 'append',
        source: { label: 'ATM' },
        dashboard: { preset: 'monitoring', role: 'crashes', severity: 'critical' },
      }),
      wf('hotel-pnl-monthly', {
        group: 'Hotel Management',
        shape: 'measurements',
        mode: 'snapshot',
        subject: { field: 'property_id', label: 'Property' },
        dashboard: {
          preset: 'hotels',
          role: 'pnl',
          currency: 'EUR',
          slots: { entity: 'property_id' },
        },
      }),
      wf('hotel-bookings', {
        group: 'Hotel Management',
        shape: 'events',
        mode: 'snapshot',
        subject: { field: 'property_id', label: 'Property' },
        dashboard: { preset: 'hotels', role: 'transactions', currency: 'EUR' },
      }),
      wf('financial-binance-klines', {
        group: 'Finance',
        shape: 'measurements',
        mode: 'snapshot',
        source: { label: 'Symbol' },
        dashboard: { preset: 'financial', role: 'ohlcv', currency: 'USDT' },
      }),
      wf('real-estate-uk-ppd', {
        group: 'Real Estate',
        shape: 'events',
        mode: 'snapshot',
        dashboard: { preset: 'real-estate', role: 'sales', currency: 'GBP' },
      }),
      wf('school-students', {
        group: 'School 2025/26',
        shape: 'records',
        mode: 'snapshot',
        subject: { field: 'student_id', label: 'Student' },
        dashboard: { preset: 'schools', role: 'directory' },
      }),
    ]);

    expect(list.map((w) => w.preset)).toEqual([
      'monitoring',
      'hotels',
      'financial',
      'real-estate',
      'schools',
    ]);

    const atm = list[0]!;
    expect(atm.slug).toBe('atm-always-on');
    expect(atm.inferred).toBe(false);
    // Critical crashes sorted ahead of low warnings
    expect(atm.workflows.map((w) => w.dto.id)).toEqual([
      'always-on-ueh-exceptions',
      'always-on-warnings',
    ]);

    const hotel = list[1]!;
    expect(hotel.currency).toBe('EUR');
    expect(hotel.entityLabel).toBe('Property');
    expect(workflowByRole(hotel, 'pnl')?.dto.id).toBe('hotel-pnl-monthly');
    expect(stringSlot(workflowByRole(hotel, 'pnl'), 'entity')).toBe('property_id');
  });

  it('infers sensible fallback presets for legacy workflows without dataset.dashboard', () => {
    const list = resolveWorkspaces([
      wf('legacy-klines', {
        shape: 'measurements',
        fields: { open: 'measure', high: 'measure', low: 'measure', close: 'measure' },
      }),
      wf('legacy-school', {
        shape: 'records',
        subject: { field: 'student_id', label: 'Student' },
      }),
    ]);

    expect(list.find((w) => w.workflows[0]!.dto.id === 'legacy-klines')?.preset).toBe('financial');
    expect(list.find((w) => w.workflows[0]!.dto.id === 'legacy-klines')?.inferred).toBe(true);
    expect(list.find((w) => w.workflows[0]!.dto.id === 'legacy-school')?.preset).toBe('schools');
  });
});
