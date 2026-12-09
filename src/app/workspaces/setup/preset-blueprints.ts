// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { DashboardPreset, DashboardSeverity } from '../../core/dataset';

export interface RoleOption {
  id: string;
  label: string;
  hint: string;
  defaultShape: 'events' | 'records' | 'measurements';
  defaultMode: 'append' | 'snapshot';
  defaultSeverity?: DashboardSeverity;
}

export const PRESET_ROLES: Record<DashboardPreset, readonly RoleOption[]> = {
  monitoring: [
    {
      id: 'errors',
      label: 'Errors',
      hint: 'Application or system errors over time.',
      defaultShape: 'events',
      defaultMode: 'append',
      defaultSeverity: 'high',
    },
    {
      id: 'crashes',
      label: 'Crashes / Unhandled Exceptions',
      hint: 'Critical process crashes with stacktraces.',
      defaultShape: 'events',
      defaultMode: 'append',
      defaultSeverity: 'critical',
    },
    {
      id: 'device-faults',
      label: 'Device / Hardware Faults',
      hint: 'Peripheral or XFS hardware errors.',
      defaultShape: 'events',
      defaultMode: 'append',
      defaultSeverity: 'high',
    },
    {
      id: 'reboots',
      label: 'Reboots / Restarts',
      hint: 'Machine or service restarts and recovery times.',
      defaultShape: 'events',
      defaultMode: 'append',
      defaultSeverity: 'medium',
    },
    {
      id: 'warnings',
      label: 'Warnings',
      hint: 'Non-fatal warnings and degraded conditions.',
      defaultShape: 'events',
      defaultMode: 'append',
      defaultSeverity: 'low',
    },
  ],
  schools: [
    {
      id: 'directory',
      label: 'Student Directory (KYC / Roster)',
      hint: 'One row per student, with optional PII fields masked for viewers.',
      defaultShape: 'records',
      defaultMode: 'snapshot',
    },
    {
      id: 'assessments',
      label: 'Assessments / Grades',
      hint: 'Grades, absences, and evaluations per student and period.',
      defaultShape: 'measurements',
      defaultMode: 'snapshot',
    },
    {
      id: 'survey',
      label: 'Wellbeing Survey',
      hint: 'Self-reported health and wellbeing scores per student.',
      defaultShape: 'measurements',
      defaultMode: 'snapshot',
    },
    {
      id: 'incidents',
      label: 'Incidents / Safety Log',
      hint: 'Dated health, behaviour, welfare, or safety incidents.',
      defaultShape: 'events',
      defaultMode: 'snapshot',
    },
  ],
  hotels: [
    {
      id: 'pnl',
      label: 'Monthly USALI P&L Statement',
      hint: 'Structured revenue, departmental & undistributed costs, GOP, EBITDA, NOI.',
      defaultShape: 'measurements',
      defaultMode: 'snapshot',
    },
    {
      id: 'operations',
      label: 'Daily Operations',
      hint: 'Daily capacity, occupancy, arrivals/departures, ADR, RevPAR.',
      defaultShape: 'measurements',
      defaultMode: 'snapshot',
    },
    {
      id: 'transactions',
      label: 'Bookings Ledger',
      hint: 'Individual reservation rows with channel, segment, and revenue.',
      defaultShape: 'events',
      defaultMode: 'snapshot',
    },
  ],
  financial: [
    {
      id: 'ohlcv',
      label: 'OHLCV Market Candles',
      hint: 'Open, High, Low, Close, Volume bars per symbol/ticker.',
      defaultShape: 'measurements',
      defaultMode: 'snapshot',
    },
  ],
  'real-estate': [
    {
      id: 'sales',
      label: 'Property Sales Registry',
      hint: 'Completed property transactions with price, type, tenure, and geographic hierarchy.',
      defaultShape: 'events',
      defaultMode: 'snapshot',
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
    { key: 'facets', label: 'Technical drill facets', hint: 'e.g. module, component, function', multi: true },
    { key: 'message', label: 'Raw detail / message', hint: 'e.g. detail' },
  ],
  schools: [
    { key: 'hierarchy', label: 'School / classroom hierarchy', hint: 'e.g. school, classroom', multi: true },
    { key: 'primaryMeasure', label: 'Primary grade / score', hint: 'e.g. grade' },
    { key: 'cohortFactors', label: 'Cohort comparison factors', hint: 'e.g. study_time, extra_curricular', multi: true },
    { key: 'surveyMeasures', label: 'Wellbeing / survey measures', hint: 'e.g. health, family_relationship', multi: true },
  ],
  hotels: [
    { key: 'entity', label: 'Property identifier', hint: 'e.g. property_id', required: true },
    { key: 'totalRevenue', label: 'Total revenue measure', hint: 'e.g. total_revenue' },
    { key: 'profit', label: 'Profit measures (GOP, EBITDA, NOI)', hint: 'e.g. gop, ebitda, net_operating_income', multi: true },
    { key: 'unitEconomics', label: 'Unit economics (Occ, ADR, RevPAR)', hint: 'e.g. occupancy, adr, revpar', multi: true },
    { key: 'segments', label: 'Commercial segments', hint: 'e.g. market_segment, distribution_channel', multi: true },
  ],
  financial: [
    { key: 'symbol', label: 'Symbol / ticker dimension', hint: 'e.g. symbol', required: true },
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
    { key: 'propertyType', label: 'Property type', hint: 'e.g. property_type_name' },
    { key: 'tenure', label: 'Tenure (Freehold/Leasehold)', hint: 'e.g. tenure_name' },
    { key: 'newBuild', label: 'Build status (New/Existing)', hint: 'e.g. new_build_label' },
    { key: 'geography', label: 'Geographic hierarchy', hint: 'e.g. county, district, town, postcode', multi: true },
  ],
};

export interface IngestionDraft {
  workflowId: string;
  description: string;
  workspaceTitle: string;
  preset: DashboardPreset;
  role: string;
  shape: 'events' | 'records' | 'measurements';
  mode: 'append' | 'snapshot';
  severity?: DashboardSeverity;
  currency?: string;
  sourceLabel: string;
  subjectField?: string;
  subjectLabel?: string;
  extractKind: 'file' | 'xlsx' | 'zip' | 'cab' | 'cabWithCab';
  parser: 'csv' | 'pattern' | 'jsonl' | 'lines';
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
    const cf = pickAll(['study_time', 'school_support', 'family_support', 'extra_curricular', 'sex']);
    if (cf.length) out['cohortFactors'] = cf;
    const sm = pickAll(['health', 'family_relationship', 'free_time', 'going_out']);
    if (sm.length) out['surveyMeasures'] = sm;
  } else if (preset === 'hotels') {
    const ent = pick('property_id', 'branch_id', 'store_id', 'entity_id', 'unit');
    if (ent) out['entity'] = ent;
    const rev = pick('total_revenue', 'revenue', 'rev_rooms');
    if (rev) out['totalRevenue'] = rev;
    const prof = pickAll(['total_departmental_profit', 'gop', 'ebitda', 'net_operating_income']);
    if (prof.length) out['profit'] = prof;
    const ue = pickAll(['occupancy', 'adr', 'revpar', 'trevpar', 'goppar', 'gop_margin']);
    if (ue.length) out['unitEconomics'] = ue;
    const seg = pickAll(['market_segment', 'distribution_channel', 'country', 'meal', 'deposit_type']);
    if (seg.length) out['segments'] = seg;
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

/** Builds a valid schemaVersion 6 workflow JSON configuration from an ingestion wizard draft. */
export function buildWorkflowConfig(d: IngestionDraft): Record<string, unknown> {
  const personalSet = new Set(d.personalColumns);
  const measureSet = new Set(d.measureColumns);
  const fields: Record<string, unknown> = {};

  for (const col of d.columns) {
    if (!col.trim()) continue;
    if (personalSet.has(col)) {
      fields[col] = 'personal';
    } else if (d.subjectField && col === d.subjectField) {
      fields[col] = 'id';
    } else if (measureSet.has(col)) {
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

  const defaultRange =
    d.preset === 'monitoring'
      ? '30d'
      : d.preset === 'financial'
        ? '90d'
        : 'all';

  return {
    schemaVersion: 6,
    id: d.workflowId.trim(),
    description: d.description.trim() || `${d.workspaceTitle} (${d.preset} · ${d.role})`,
    extract: {
      kind: d.extractKind,
    },
    parse: {
      parser: d.parser,
      settings: {},
    },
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
    terminal: {
      source: 'archiveName',
      pattern: '^(?<terminal>[^/\\\\.]+)',
    },
    dataset: {
      group: d.workspaceTitle.trim() || d.workflowId.trim(),
      shape: d.shape,
      mode: d.mode,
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
