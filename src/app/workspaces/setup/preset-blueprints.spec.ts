// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { buildWorkflowConfig, inferSlotsFromColumns } from './preset-blueprints';

describe('preset-blueprints', () => {
  it('auto-matches Financial OHLCV columns', () => {
    const slots = inferSlotsFromColumns('financial', [
      'symbol',
      'interval',
      'open',
      'high',
      'low',
      'close',
      'volume',
      'quote_volume',
      'return_pct',
    ]);
    expect(slots).toEqual({
      symbol: 'symbol',
      open: 'open',
      high: 'high',
      low: 'low',
      close: 'close',
      volume: 'volume',
      quoteVolume: 'quote_volume',
      returnPct: 'return_pct',
    });
  });

  it('auto-matches Hotels USALI columns', () => {
    const slots = inferSlotsFromColumns('hotels', [
      'property_id',
      'month',
      'occupancy',
      'adr',
      'revpar',
      'total_revenue',
      'gop',
      'ebitda',
      'net_operating_income',
    ]);
    expect(slots['entity']).toBe('property_id');
    expect(slots['totalRevenue']).toBe('total_revenue');
    expect(slots['profit']).toEqual(['gop', 'ebitda', 'net_operating_income']);
    expect(slots['unitEconomics']).toEqual(['occupancy', 'adr', 'revpar']);
  });

  it('builds a valid schemaVersion 6 config with dataset.dashboard and PII masking', () => {
    const cfg = buildWorkflowConfig({
      workflowId: 'school-students',
      description: 'Student roster',
      workspaceTitle: 'School 2025/26',
      preset: 'schools',
      role: 'directory',
      shape: 'records',
      mode: 'snapshot',
      sourceLabel: 'Workbook',
      subjectField: 'student_id',
      subjectLabel: 'Student',
      extractKind: 'xlsx',
      parser: 'csv',
      columns: ['student_id', 'first_name', 'school', 'classroom', 'age'],
      personalColumns: ['first_name'],
      measureColumns: ['age'],
      slots: { hierarchy: ['school', 'classroom'] },
    });

    expect(cfg['schemaVersion']).toBe(6);
    const ds = cfg['dataset'] as Record<string, unknown>;
    expect(ds['group']).toBe('School 2025/26');
    expect((ds['fields'] as Record<string, unknown>)['first_name']).toBe('personal');
    expect((ds['fields'] as Record<string, unknown>)['student_id']).toBe('id');
    const dash = ds['dashboard'] as Record<string, unknown>;
    expect(dash['preset']).toBe('schools');
    expect(dash['role']).toBe('directory');
    expect(dash['slots']).toEqual({ hierarchy: ['school', 'classroom'] });
  });
});
