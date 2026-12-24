// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import workflowSchema from '../../settings/workflow.schema.json';
import { buildWorkflowConfig, inferSlotsFromColumns, SCHEMA_VERSION } from './preset-blueprints';

describe('preset-blueprints', () => {
  it('auto-matches Series columns', () => {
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

  it('auto-matches Entities columns', () => {
    const slots = inferSlotsFromColumns('hotels', [
      'entity_id',
      'month',
      'occupancy',
      'adr',
      'revpar',
      'total_revenue',
      'gop',
      'ebitda',
      'net_operating_income',
    ]);
    expect(slots['entity']).toBe('entity_id');
    expect(slots['totalRevenue']).toBe('total_revenue');
    expect(slots['profit']).toEqual(['gop', 'ebitda', 'net_operating_income']);
    expect(slots['unitEconomics']).toEqual(['occupancy', 'adr', 'revpar']);
  });

  it('builds a valid config with dataset.dashboard, dedupe and PII masking', () => {
    const cfg = buildWorkflowConfig({
      workflowId: 'subject-directory',
      description: 'Subject roster',
      workspaceTitle: 'Subjects',
      preset: 'schools',
      role: 'directory',
      shape: 'records',
      dedupe: true,
      key: ['subject_id', 'not_a_column'],
      sourceLabel: 'Workbook',
      subjectField: 'subject_id',
      subjectLabel: 'Subject',
      extractKind: 'xlsx',
      parser: 'csv',
      columns: ['subject_id', 'first_name', 'site', 'classroom', 'age'],
      personalColumns: ['first_name'],
      measureColumns: ['age'],
      slots: { hierarchy: ['site', 'classroom'] },
    });

    expect(cfg['schemaVersion']).toBe(SCHEMA_VERSION);
    const ds = cfg['dataset'] as Record<string, unknown>;
    expect(ds['dedupe']).toBe(true);
    expect(ds['key']).toBe('subject_id');
    const multi = buildWorkflowConfig({
      workflowId: 'bookings',
      description: '',
      workspaceTitle: 'Hotels',
      preset: 'hotels',
      role: 'transactions',
      shape: 'events',
      dedupe: true,
      key: ['booking_id', 'first_name', 'nights'],
      sourceLabel: 'Property',
      extractKind: 'file',
      parser: 'csv',
      columns: ['booking_id', 'first_name', 'nights'],
      personalColumns: ['first_name'],
      measureColumns: ['nights'],
      slots: {},
    })['dataset'] as Record<string, unknown>;
    expect(multi['key']).toEqual(['booking_id', 'nights']);
    expect((multi['fields'] as Record<string, unknown>)['nights']).toEqual({ role: 'dimension' });
    expect(ds['mode']).toBeUndefined();
    expect(ds['group']).toBe('Subjects');
    expect((ds['fields'] as Record<string, unknown>)['first_name']).toBe('personal');
    expect((ds['fields'] as Record<string, unknown>)['subject_id']).toBe('id');
    const dash = ds['dashboard'] as Record<string, unknown>;
    expect(dash['preset']).toBe('schools');
    expect(dash['role']).toBe('directory');
    expect(dash['title']).toBe('Subjects');
    expect(dash['slots']).toEqual({ hierarchy: ['site', 'classroom'] });
  });

  it('builds database (fbmq) and web API (fbma) workflow configs without extract', () => {
    const dbCfg = buildWorkflowConfig({
      workflowId: 'hotel-bookings-db',
      description: 'PMS reservations',
      workspaceTitle: 'Hotel Management',
      preset: 'hotels',
      role: 'transactions',
      shape: 'events',
      dedupe: true,
      key: ['booking_id'],
      sourceLabel: 'PMS DB',
      sourceKind: 'db',
      sourceTerminal: 'pms-main',
      scheduleIntervalSec: 3600,
      dbDriver: 'postgres',
      dbConnection: 'host=db.local dbname=pms user=reader password=${env:PMS_PW}',
      dbTable: 'public.reservations',
      dbTimeColumn: 'arrival_date',
      dbCursorColumn: 'updated_at',
      extractKind: 'file',
      parser: 'csv',
      columns: ['booking_id', 'guest_name', 'room_revenue'],
      personalColumns: ['guest_name'],
      measureColumns: ['room_revenue'],
      slots: { totalRevenue: 'room_revenue' },
    });
    expect(dbCfg['extract']).toBeUndefined();
    expect(dbCfg['source']).toEqual({
      kind: 'db',
      terminal: 'pms-main',
      schedule: { intervalSec: 3600 },
      db: {
        driver: 'postgres',
        connection: 'host=db.local dbname=pms user=reader password=${env:PMS_PW}',
        table: 'public.reservations',
        columns: ['booking_id', 'guest_name', 'room_revenue'],
        timeColumn: 'arrival_date',
        cursorColumn: 'updated_at',
      },
    });
    const ds = dbCfg['dataset'] as Record<string, unknown>;
    expect((ds['dashboard'] as Record<string, unknown>)['title']).toBe('Hotel Management');
    expect((ds['fields'] as Record<string, unknown>)['guest_name']).toBe('personal');

    const apiCfg = buildWorkflowConfig({
      workflowId: 'hotel-bookings-api',
      description: 'Cloud PMS API',
      workspaceTitle: 'Hotel Management',
      preset: 'hotels',
      role: 'transactions',
      shape: 'events',
      dedupe: true,
      key: ['booking_id'],
      sourceLabel: 'PMS API',
      sourceKind: 'api',
      sourceTerminal: 'mews',
      apiUrl: 'https://api.pms.example/v1/bookings',
      apiAuthEnv: 'PMS_TOKEN',
      apiRecords: '/data',
      apiPagingKind: 'nextToken',
      apiPagingParam: 'cursor',
      apiPagingTokenPointer: '/next',
      apiTimeField: '/arrival_date',
      apiCursorField: '/updated_at',
      extractKind: 'file',
      parser: 'csv',
      columns: ['booking_id', 'room_revenue'],
      personalColumns: [],
      measureColumns: ['room_revenue'],
      slots: {},
    });
    expect(apiCfg['extract']).toBeUndefined();
    expect(apiCfg['source']).toEqual({
      kind: 'api',
      terminal: 'mews',
      api: {
        url: 'https://api.pms.example/v1/bookings',
        headers: { Authorization: 'Bearer ${env:PMS_TOKEN}' },
        records: '/data',
        paging: { kind: 'nextToken', param: 'cursor', tokenPointer: '/next' },
        timeField: '/arrival_date',
        cursorField: '/updated_at',
      },
    });
  });

  it('emits CSV column rename mapping in parse.settings.columns', () => {
    const cfg = buildWorkflowConfig({
      workflowId: 'hotel-pnl',
      description: '',
      workspaceTitle: 'Hotels',
      preset: 'hotels',
      role: 'pnl',
      shape: 'measurements',
      dedupe: true,
      key: [],
      sourceLabel: 'File',
      extractKind: 'file',
      parser: 'csv',
      columnMap: { rooms_available: 'AvailableRooms', gop: 'GrossOperatingProfit' },
      columns: ['rooms_available', 'gop'],
      personalColumns: [],
      measureColumns: ['rooms_available', 'gop'],
      slots: {},
    });
    expect((cfg['parse'] as { settings: Record<string, unknown> }).settings['columns']).toBe(
      'rooms_available=AvailableRooms,gop=GrossOperatingProfit',
    );
  });

  it('writes the format version that the workflow schema asks for', () => {
    expect(workflowSchema.properties.schemaVersion.description).toContain(
      `Must be ${SCHEMA_VERSION}.`,
    );
  });

  it('writes the line pattern only for the pattern parser', () => {
    const settings = (parser: 'pattern' | 'csv') =>
      (
        buildWorkflowConfig({
          workflowId: 'atm-errors',
          description: '',
          workspaceTitle: 'Monitoring',
          preset: 'monitoring',
          role: 'errors',
          shape: 'events',
          dedupe: false,
          key: [],
          sourceLabel: 'Terminal',
          extractKind: 'cabWithCab',
          parser,
          linePattern: ' %{ts} [%{level}] %{detail} ',
          columns: ['level', 'detail'],
          personalColumns: [],
          measureColumns: [],
          slots: {},
        })['parse'] as { settings: Record<string, unknown> }
      ).settings;

    expect(settings('pattern')).toEqual({ pattern: '%{ts} [%{level}] %{detail}' });
    expect(settings('csv')).toEqual({});
  });

  it('writes parse.decimal only for a decimal comma', () => {
    const draft = {
      workflowId: 'bookings',
      description: '',
      workspaceTitle: 'Hotels',
      preset: 'hotels',
      role: 'transactions',
      shape: 'events',
      dedupe: false,
      sourceLabel: 'Property',
      extractKind: 'xlsx',
      parser: 'csv',
      columns: ['booking_id', 'nights'],
      personalColumns: [],
      measureColumns: ['nights'],
      slots: {},
    } as const;
    const parse = (decimal: '.' | ',') =>
      (buildWorkflowConfig({ ...draft, decimal } as never) as { parse: { decimal?: string } })
        .parse;

    expect(parse(',').decimal).toBe(',');
    expect(parse('.').decimal).toBeUndefined();
  });
});
