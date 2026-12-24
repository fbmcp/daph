// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { DashboardPreset, DashboardSeverity } from '../../core/dataset';

export interface RoleOption {
  id: string;
  label: string;
  hint: string;
  defaultShape: 'events' | 'records' | 'measurements';
  /** Exports read again: store each row once (`dataset.dedupe`). */
  defaultDedupe: boolean;
  defaultSeverity?: DashboardSeverity;
}

export const PRESET_ROLES: Record<DashboardPreset, readonly RoleOption[]> = {
  monitoring: [
    {
      id: 'errors',
      label: 'Errors',
      hint: 'Application or system errors over time.',
      defaultShape: 'events',
      defaultDedupe: false,
      defaultSeverity: 'high',
    },
    {
      id: 'crashes',
      label: 'Crashes / Unhandled Exceptions',
      hint: 'Critical process crashes with stacktraces.',
      defaultShape: 'events',
      defaultDedupe: false,
      defaultSeverity: 'critical',
    },
    {
      id: 'device-faults',
      label: 'Device / Hardware Faults',
      hint: 'Peripheral or hardware errors.',
      defaultShape: 'events',
      defaultDedupe: false,
      defaultSeverity: 'high',
    },
    {
      id: 'reboots',
      label: 'Reboots / Restarts',
      hint: 'Machine or service restarts and recovery times.',
      defaultShape: 'events',
      defaultDedupe: false,
      defaultSeverity: 'medium',
    },
    {
      id: 'warnings',
      label: 'Warnings',
      hint: 'Non-fatal warnings and degraded conditions.',
      defaultShape: 'events',
      defaultDedupe: false,
      defaultSeverity: 'low',
    },
  ],
  schools: [
    {
      id: 'directory',
      label: 'Subject Directory (Roster)',
      hint: 'One row per subject, with optional PII fields masked for viewers.',
      defaultShape: 'records',
      defaultDedupe: true,
    },
    {
      id: 'assessments',
      label: 'Assessments / Scores',
      hint: 'Scores, absences, and evaluations per subject and period.',
      defaultShape: 'measurements',
      defaultDedupe: true,
    },
    {
      id: 'survey',
      label: 'Wellbeing Survey',
      hint: 'Self-reported health and wellbeing scores per subject.',
      defaultShape: 'measurements',
      defaultDedupe: true,
    },
    {
      id: 'incidents',
      label: 'Incidents / Safety Log',
      hint: 'Dated health, behaviour, welfare, or safety incidents.',
      defaultShape: 'events',
      defaultDedupe: true,
    },
  ],
  hotels: [
    {
      id: 'pnl',
      label: 'Monthly Statement',
      hint: 'Structured revenue, costs, and profit measures.',
      defaultShape: 'measurements',
      defaultDedupe: true,
    },
    {
      id: 'operations',
      label: 'Daily Operations',
      hint: 'Daily capacity, utilisation, and unit economics.',
      defaultShape: 'measurements',
      defaultDedupe: true,
    },
    {
      id: 'transactions',
      label: 'Records Ledger',
      hint: 'Individual rows with channel, segment, and revenue.',
      defaultShape: 'events',
      defaultDedupe: true,
    },
  ],
  financial: [
    {
      id: 'ohlcv',
      label: 'Time-Series Measurements',
      hint: 'Open, High, Low, Close, Volume bars per series.',
      defaultShape: 'measurements',
      defaultDedupe: true,
    },
  ],
  'real-estate': [
    {
      id: 'sales',
      label: 'Transactions Registry',
      hint: 'Completed transactions with price, type, status, and geographic hierarchy.',
      defaultShape: 'events',
      defaultDedupe: true,
    },
  ],
};

export interface SlotFieldDef {
  key: string;
  label: string;
  hint: string;
  multi?: boolean;
  required?: boolean;
}

export const PRESET_SLOT_DEFS: Record<DashboardPreset, readonly SlotFieldDef[]> = {
  monitoring: [
    { key: 'subsystem', label: 'Subsystem field', hint: 'e.g. area' },
    { key: 'symptom', label: 'Symptom / fault class', hint: 'e.g. fault_class' },
    {
      key: 'facets',
      label: 'Technical drill facets',
      hint: 'e.g. module, component, function',
      multi: true,
    },
    { key: 'message', label: 'Raw detail / message', hint: 'e.g. detail' },
  ],
  schools: [
    { key: 'hierarchy', label: 'Site / group hierarchy', hint: 'e.g. site, group', multi: true },
    { key: 'primaryMeasure', label: 'Primary score', hint: 'e.g. score' },
    {
      key: 'cohortFactors',
      label: 'Cohort comparison factors',
      hint: 'e.g. hours, support',
      multi: true,
    },
    {
      key: 'surveyMeasures',
      label: 'Wellbeing / survey measures',
      hint: 'e.g. wellbeing, support',
      multi: true,
    },
  ],
  hotels: [
    {
      key: 'entity',
      label: 'Entity / property identifier',
      hint: 'e.g. property_id',
      required: true,
    },
    { key: 'totalRevenue', label: 'Total revenue measure', hint: 'e.g. total_revenue' },
    { key: 'roomsAvailable', label: 'Rooms available', hint: 'e.g. rooms_available' },
    { key: 'roomsSold', label: 'Rooms sold / occupied', hint: 'e.g. rooms_sold' },
    { key: 'roomRevenue', label: 'Room revenue', hint: 'e.g. rev_rooms or room_revenue' },
    { key: 'canceledFlag', label: 'Cancellation flag (0/1)', hint: 'e.g. is_canceled' },
    {
      key: 'profit',
      label: 'Profit measures',
      hint: 'e.g. total_departmental_profit, gop, ebitda, net_operating_income',
      multi: true,
    },
    {
      key: 'unitEconomics',
      label: 'Unit economics',
      hint: 'e.g. occupancy, adr, revpar',
      multi: true,
    },
    {
      key: 'segments',
      label: 'Commercial segments',
      hint: 'e.g. market_segment, distribution_channel, country',
      multi: true,
    },
    {
      key: 'flows',
      label: 'Daily operational flows',
      hint: 'e.g. arrivals, departures, new_bookings, cancellations, no_shows',
      multi: true,
    },
  ],
  financial: [
    { key: 'symbol', label: 'Series dimension', hint: 'e.g. series', required: true },
    { key: 'open', label: 'Open price', hint: 'e.g. open', required: true },
    { key: 'high', label: 'High price', hint: 'e.g. high', required: true },
    { key: 'low', label: 'Low price', hint: 'e.g. low', required: true },
    { key: 'close', label: 'Close price', hint: 'e.g. close', required: true },
    { key: 'volume', label: 'Volume', hint: 'e.g. volume' },
    { key: 'quoteVolume', label: 'Quote volume / turnover', hint: 'e.g. quote_volume' },
    { key: 'returnPct', label: 'Return %', hint: 'e.g. return_pct' },
  ],
  'real-estate': [
    { key: 'price', label: 'Sale price measure', hint: 'e.g. price', required: true },
    { key: 'priceBand', label: 'Price band dimension', hint: 'e.g. price_band' },
    { key: 'propertyType', label: 'Type', hint: 'e.g. type' },
    { key: 'tenure', label: 'Status', hint: 'e.g. status' },
    { key: 'newBuild', label: 'Build status', hint: 'e.g. build_status' },
    {
      key: 'geography',
      label: 'Geographic hierarchy',
      hint: 'e.g. county, district, town, postcode',
      multi: true,
    },
  ],
};

export type IngestionSourceKind = 'files' | 'db' | 'api';
export type DbDriverKind = 'postgres' | 'mysql' | 'sqlserver' | 'sqlite' | 'duckdb';
export type ApiPagingKind =
  'none' | 'pageNumber' | 'offset' | 'nextToken' | 'nextUrl' | 'linkHeader';

export interface IngestionDraft {
  workflowId: string;
  description: string;
  workspaceTitle: string;
  preset: DashboardPreset;
  role: string;
  shape: 'events' | 'records' | 'measurements';
  /** Store a row read again once (`dataset.dedupe`). */
  dedupe: boolean;
  /** With dedupe: the fields that name one thing, so a newer version replaces the old one (`dataset.key`). */
  key: string[];
  severity?: DashboardSeverity;
  currency?: string;
  sourceLabel: string;
  subjectField?: string;
  subjectLabel?: string;
  /** Where rows come from: files/archives (default), database (fbmq), or web API (fbma). */
  sourceKind?: IngestionSourceKind;
  /** Terminal name for DB/API sources (`source.terminal`). */
  sourceTerminal?: string;
  /** Polling interval in seconds for DB/API sources (`source.schedule.intervalSec`). */
  scheduleIntervalSec?: number;
  /** Database source (`fbmq`) settings when `sourceKind === 'db'`. */
  dbDriver?: DbDriverKind;
  dbConnection?: string;
  dbTable?: string;
  dbQuery?: string;
  dbTimeColumn?: string;
  dbCursorColumn?: string;
  /** Web API source (`fbma`) settings when `sourceKind === 'api'`. */
  apiUrl?: string;
  apiRecords?: string;
  apiAuthEnv?: string;
  apiPagingKind?: ApiPagingKind;
  apiPagingParam?: string;
  apiPagingTokenPointer?: string;
  apiTimeField?: string;
  apiCursorField?: string;
  apiIdField?: string;
  extractKind: 'file' | 'xlsx' | 'zip' | 'cab' | 'cabWithCab';
  parser: 'csv' | 'pattern' | 'jsonl' | 'lines';
  /** Parser `pattern`: how one line is written (`parse.settings.pattern`), e.g. `%{ts} [%{level}] %{detail}`. */
  linePattern?: string;
  /** How the files write decimals; a comma also reads 1.234,50 and 1 234,50. */
  decimal?: '.' | ',';
  /** Optional CSV column rename mapping (`canonicalName -> rawHeaderOrIndex`). */
  columnMap?: Record<string, string>;
  columns: string[];
  personalColumns: string[];
  measureColumns: string[];
  slots: Record<string, string | string[]>;
}

/** Auto-infers likely slot bindings from a set of detected column/attribute names. */
export function inferSlotsFromColumns(
  preset: DashboardPreset,
  columns: readonly string[],
): Record<string, string | string[]> {
  const lowerMap = new Map(columns.map((c) => [c.toLowerCase(), c]));
  const pick = (...names: string[]) => {
    for (const n of names) {
      const hit = lowerMap.get(n.toLowerCase());
      if (hit) return hit;
    }
    return undefined;
  };
  const pickAll = (names: readonly string[]) =>
    names.map((n) => lowerMap.get(n.toLowerCase())).filter((v): v is string => !!v);

  const out: Record<string, string | string[]> = {};
  if (preset === 'monitoring') {
    const sub = pick('area', 'subsystem', 'service');
    if (sub) out['subsystem'] = sub;
    const sym = pick('fault_class', 'symptom', 'error_class', 'severity');
    if (sym) out['symptom'] = sym;
    const facets = pickAll([
      'area',
      'fault_class',
      'module',
      'component',
      'function',
      'error_class',
      'device',
      'vendor_error',
      'stacktrace',
      'owner',
    ]);
    if (facets.length) out['facets'] = facets;
    const msg = pick('detail', 'message', 'msg');
    if (msg) out['message'] = msg;
  } else if (preset === 'schools') {
    const hier = pickAll(['school', 'classroom', 'department', 'branch', 'team']);
    if (hier.length) out['hierarchy'] = hier;
    const pm = pick('grade', 'score', 'rating');
    if (pm) out['primaryMeasure'] = pm;
    const cf = pickAll([
      'study_time',
      'school_support',
      'family_support',
      'extra_curricular',
      'sex',
    ]);
    if (cf.length) out['cohortFactors'] = cf;
    const sm = pickAll(['health', 'family_relationship', 'free_time', 'going_out']);
    if (sm.length) out['surveyMeasures'] = sm;
  } else if (preset === 'hotels') {
    const ent = pick('property_id', 'hotel_id', 'branch_id', 'store_id', 'entity_id', 'unit');
    if (ent) out['entity'] = ent;
    const rev = pick('total_revenue', 'revenue', 'rev_rooms');
    if (rev) out['totalRevenue'] = rev;
    const ra = pick('rooms_available', 'available_rooms', 'capacity');
    if (ra) out['roomsAvailable'] = ra;
    const rs = pick('rooms_sold', 'occupied_rooms', 'sold_rooms');
    if (rs) out['roomsSold'] = rs;
    const rr = pick('rev_rooms', 'room_revenue');
    if (rr) out['roomRevenue'] = rr;
    const cf = pick('is_canceled', 'canceled', 'cancelled');
    if (cf) out['canceledFlag'] = cf;
    const prof = pickAll(['total_departmental_profit', 'gop', 'ebitda', 'net_operating_income']);
    if (prof.length) out['profit'] = prof;
    const ue = pickAll(['occupancy', 'adr', 'revpar', 'trevpar', 'goppar', 'gop_margin']);
    if (ue.length) out['unitEconomics'] = ue;
    const seg = pickAll([
      'market_segment',
      'distribution_channel',
      'country',
      'meal',
      'deposit_type',
    ]);
    if (seg.length) out['segments'] = seg;
    const flows = pickAll(['arrivals', 'departures', 'new_bookings', 'cancellations', 'no_shows']);
    if (flows.length) out['flows'] = flows;
  } else if (preset === 'real-estate') {
    const pr = pick('price', 'sale_price', 'amount');
    if (pr) out['price'] = pr;
    const pb = pick('price_band', 'price_bracket');
    if (pb) out['priceBand'] = pb;
    const pt = pick('property_type_name', 'property_type');
    if (pt) out['propertyType'] = pt;
    const tn = pick('tenure_name', 'tenure');
    if (tn) out['tenure'] = tn;
    const nb = pick('new_build_label', 'new_build');
    if (nb) out['newBuild'] = nb;
    const geo = pickAll(['county', 'district', 'town', 'city', 'postcode', 'borough']);
    if (geo.length) out['geography'] = geo;
  } else if (preset === 'financial') {
    const sym = pick('symbol', 'ticker', 'asset', 'pair');
    if (sym) out['symbol'] = sym;
    const o = pick('open');
    if (o) out['open'] = o;
    const h = pick('high');
    if (h) out['high'] = h;
    const l = pick('low');
    if (l) out['low'] = l;
    const c = pick('close', 'adj_close');
    if (c) out['close'] = c;
    const v = pick('volume');
    if (v) out['volume'] = v;
    const qv = pick('quote_volume', 'turnover', 'dollar_volume');
    if (qv) out['quoteVolume'] = qv;
    const ret = pick('return_pct', 'change_pct');
    if (ret) out['returnPct'] = ret;
  }
  return out;
}

/** The only config format version the suite accepts. */
export const SCHEMA_VERSION = 10;

/** Builds a valid workflow JSON configuration from an ingestion wizard draft. */
export function buildWorkflowConfig(d: IngestionDraft): Record<string, unknown> {
  const personalSet = new Set(d.personalColumns);
  const measureSet = new Set(d.measureColumns);
  const fields: Record<string, unknown> = {};
  // The key names one thing: never a personal field or a measure. One key field is the id.
  const known = new Set(d.columns.map((c) => c.trim()));
  const key = d.dedupe
    ? [...new Set(d.key.map((k) => k.trim()))].filter((k) => known.has(k) && !personalSet.has(k))
    : [];
  const keySet = new Set(key);

  for (const col of d.columns) {
    if (!col.trim()) continue;
    if (personalSet.has(col)) {
      fields[col] = 'personal';
    } else if (
      (d.subjectField && col === d.subjectField) ||
      (key.length === 1 && keySet.has(col))
    ) {
      fields[col] = 'id';
    } else if (measureSet.has(col) && !keySet.has(col)) {
      const lower = col.toLowerCase();
      const format =
        lower.includes('pct') || lower.includes('margin') || lower.includes('occupancy')
          ? 'percent'
          : lower.includes('rev') ||
              lower.includes('exp') ||
              lower.includes('gop') ||
              lower.includes('ebitda') ||
              lower.includes('income') ||
              lower.includes('adr') ||
              ['open', 'high', 'low', 'close', 'spread'].includes(lower)
            ? 'currency'
            : lower.includes('volume')
              ? 'compact'
              : 'plain';
      fields[col] = {
        role: 'measure',
        format,
        ...(d.currency && format === 'currency' ? { unit: d.currency } : {}),
        defaultAgg:
          lower.includes('rev') || lower.includes('exp') || lower.includes('volume')
            ? 'sum'
            : 'avg',
      };
    } else {
      fields[col] = { role: 'dimension' };
    }
  }

  const cleanSlots: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(d.slots)) {
    if (Array.isArray(v) && v.length) cleanSlots[k] = v;
    else if (typeof v === 'string' && v.trim()) cleanSlots[k] = v.trim();
  }

  const defaultRange = d.preset === 'monitoring' ? '30d' : d.preset === 'financial' ? '90d' : 'all';
  const sourceKind = d.sourceKind ?? 'files';
  const wsTitle = d.workspaceTitle.trim() || d.workflowId.trim();

  const buildInputSection = (): Record<string, unknown> => {
    const terminalName = d.sourceTerminal?.trim() || d.workflowId.trim();
    const schedule =
      d.scheduleIntervalSec && d.scheduleIntervalSec > 0
        ? { intervalSec: Math.round(d.scheduleIntervalSec) }
        : undefined;

    if (sourceKind === 'db') {
      const db: Record<string, unknown> = {
        driver: d.dbDriver ?? 'postgres',
        connection: d.dbConnection?.trim() || '',
      };
      if (d.dbQuery?.trim()) db['query'] = d.dbQuery.trim();
      else if (d.dbTable?.trim()) db['table'] = d.dbTable.trim();
      if (!db['query'] && d.columns.length) {
        db['columns'] = d.columns.filter((c) => c.trim().length > 0);
      }
      if (d.dbTimeColumn?.trim()) db['timeColumn'] = d.dbTimeColumn.trim();
      if (d.dbCursorColumn?.trim()) db['cursorColumn'] = d.dbCursorColumn.trim();
      return {
        source: {
          kind: 'db',
          terminal: terminalName,
          ...(schedule ? { schedule } : {}),
          db,
        },
        parse: {},
      };
    }

    if (sourceKind === 'api') {
      const api: Record<string, unknown> = {
        url: d.apiUrl?.trim() || '',
      };
      if (d.apiAuthEnv?.trim()) {
        api['headers'] = { Authorization: `Bearer \${env:${d.apiAuthEnv.trim()}}` };
      }
      if (d.apiRecords?.trim()) api['records'] = d.apiRecords.trim();
      if (d.apiPagingKind && d.apiPagingKind !== 'none') {
        const paging: Record<string, unknown> = { kind: d.apiPagingKind };
        if (d.apiPagingParam?.trim()) paging['param'] = d.apiPagingParam.trim();
        if (d.apiPagingTokenPointer?.trim())
          paging['tokenPointer'] = d.apiPagingTokenPointer.trim();
        api['paging'] = paging;
      }
      if (d.apiTimeField?.trim()) api['timeField'] = d.apiTimeField.trim();
      if (d.apiCursorField?.trim()) api['cursorField'] = d.apiCursorField.trim();
      if (d.apiIdField?.trim()) api['idField'] = d.apiIdField.trim();
      return {
        source: {
          kind: 'api',
          terminal: terminalName,
          ...(schedule ? { schedule } : {}),
          api,
        },
        parse: {},
      };
    }

    const parseSettings: Record<string, unknown> = {};
    if (d.parser === 'pattern' && d.linePattern?.trim()) {
      parseSettings['pattern'] = d.linePattern.trim();
    }
    if (d.parser === 'csv' && d.columnMap) {
      const pairs = Object.entries(d.columnMap)
        .filter(([k, v]) => k.trim() && v.trim())
        .map(([k, v]) => `${k.trim()}=${v.trim()}`);
      if (pairs.length) parseSettings['columns'] = pairs.join(',');
    }

    return {
      extract: {
        kind: d.extractKind,
      },
      parse: {
        parser: d.parser,
        settings: parseSettings,
        ...(d.decimal === ',' ? { decimal: ',' } : {}),
      },
      terminal: {
        source: 'archiveName',
        pattern: '^(?<terminal>[^/\\\\.]+)',
      },
    };
  };

  return {
    schemaVersion: SCHEMA_VERSION,
    id: d.workflowId.trim(),
    description: d.description.trim() || `${d.workspaceTitle} (${d.preset} · ${d.role})`,
    ...buildInputSection(),
    report: {
      attributes: d.columns.filter((c) => c.trim().length > 0),
      runtime: { on_row_error: 'skip' },
      reporters: [
        {
          type: 'http',
          url: 'http://127.0.0.1:5080/ingest/rows',
          body: {
            mode: 'batch',
            format: 'template',
            template: '{"request":{{request_index}},"rows":{{rows}}}',
          },
        },
      ],
    },
    dataset: {
      group: wsTitle,
      shape: d.shape,
      ...(d.dedupe ? { dedupe: true } : {}),
      ...(key.length ? { key: key.length === 1 ? key[0] : key } : {}),
      ...(d.sourceLabel.trim() ? { source: { label: d.sourceLabel.trim() } } : {}),
      ...(d.subjectField?.trim()
        ? {
            subject: {
              field: d.subjectField.trim(),
              label: d.subjectLabel?.trim() || d.subjectField.trim(),
            },
          }
        : {}),
      fields,
      dashboard: {
        preset: d.preset,
        role: d.role,
        title: wsTitle,
        defaultRange,
        ...(d.severity ? { severity: d.severity } : {}),
        ...(d.currency?.trim() ? { currency: d.currency.trim() } : {}),
        slots: cleanSlots,
      },
    },
    summary: {
      groupBy: ['terminal', 'day'],
      reporters: [
        {
          type: 'http',
          url: 'http://127.0.0.1:5080/ingest/summaries',
          body: {
            mode: 'batch',
            format: 'template',
            template: '{"request":{{request_index}},"rows":{{rows}}}',
          },
        },
      ],
    },
  };
}
