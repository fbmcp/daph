// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpErrorResponse, HttpEvent, HttpRequest, HttpResponse } from '@angular/common/http';
import { delay, Observable, of, throwError } from 'rxjs';
import * as work from './mock-work';
import { chartsFor } from '../ai/tile-data';
import type {
  DashboardDto,
  RowSeriesDto,
  SaveDashboardRequest,
  TileSpec,
  AgentDto,
  CategorySeriesDto,
  CategoryTotalDto,
  AgentLicenses,
  LicensesDto,
  ProductLicenseDto,
  CreateWorkRequest,
  ConfigChange,
  HistogramSeriesDto,
  MeDto,
  PageOfOfRowDto,
  PageOfOfWorkflowDto,
  RevisionDto,
  RowDto,
  RowHistogramDto,
  SummaryTotalDto,
} from '../api/generated/models';

/*
 * A stand-in for fbmcp-c's operator API, answering in the browser. Counts come from a rate model
 * (per workflow and terminal, with a daily rhythm and a few incidents), so every drill-down level
 * agrees with the one above it. Over a million matched rows a day across all workflows.
 */

const DAY = 86_400;
const WIDTHS = [
  1,
  2,
  5,
  10,
  15,
  30,
  60,
  120,
  300,
  600,
  900,
  1800,
  3600,
  7200,
  10800,
  21600,
  43200,
  86400,
  2 * 86400,
  7 * 86400,
];

const WORKFLOWS = [
  { id: 'atm-errors', description: 'Errors and faults reported by ATM terminals', rate: 9 },
  { id: 'printer-faults', description: 'Receipt and journal printer faults', rate: 4 },
  { id: 'network-timeouts', description: 'Host and network timeouts', rate: 12 },
];

const TERMINALS = Array.from({ length: 48 }, (_, i) => `T-${String(i + 1).padStart(3, '0')}`);

const MESSAGES: Record<string, string[]> = {
  'atm-errors': [
    'CDM dispense failure code 0x1F',
    'Card reader jam detected',
    'Cassette 2 low',
    'Shutter fault on close',
    'EPP key timeout',
  ],
  'printer-faults': [
    'Receipt paper out',
    'Journal printer head overheat',
    'Paper jam at cutter',
    'Printer offline',
  ],
  'network-timeouts': [
    'Host response timeout after 30s',
    'TLS handshake failed',
    'Socket reset by peer',
    'DNS lookup timeout',
    'Retry 3/3 failed',
  ],
};

/** The one category every mock workflow counts: its message, as is (`categories.entries[0]`). */
const CATEGORY = 'fault';

/** Each message's share of a workflow's matches, so a few faults dominate like in real logs. */
function messageShares(workflow: string): number[] {
  const msgs = MESSAGES[workflow] ?? [];
  const w = msgs.map((_, i) => 0.15 + hash('mw', workflow, i) ** 2);
  const sum = w.reduce((a, b) => a + b, 0);
  return w.map((x) => x / sum);
}

/** The message at position u in [0, 1) of a workflow's weighted messages. */
function pickMessage(workflow: string, u: number): string {
  const msgs = MESSAGES[workflow] ?? ['event'];
  const shares = messageShares(workflow);
  for (let i = 0; i < shares.length; i++) {
    if ((u -= shares[i]) < 0) return msgs[i];
  }
  return msgs[msgs.length - 1];
}

/** A stable pseudo-random number in [0, 1) for a key. */
function hash(...parts: (string | number)[]): number {
  let h = 2166136261;
  for (const p of parts) {
    const s = String(p);
    for (let i = 0; i < s.length; i++) {
      h ^= s.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    h ^= 0x9e3779b9;
  }
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}

/** Matches per second of one terminal, at time t (epoch seconds). */
function rate(workflow: string, terminal: string, t: number): number {
  const wf = WORKFLOWS.find((w) => w.id === workflow);
  if (!wf) return 0;
  const ti = TERMINALS.indexOf(terminal);
  // A few terminals find nothing at all: "checked, nothing found".
  if (hash('quiet', workflow, terminal) < 0.08) return 0;
  const weight = 0.25 + 1.75 * hash('weight', workflow, terminal) ** 2;
  const hour = (((t % DAY) + DAY) % DAY) / 3600;
  const daily = 0.35 + 0.65 * Math.max(0, Math.sin(((hour - 6) / 24) * 2 * Math.PI)) + 0.15;
  // Incidents: a burst on one terminal for an hour or two, a few times a week.
  const day = Math.floor(t / DAY);
  let burst = 1;
  for (let k = 0; k < 2; k++) {
    if (hash('burst', workflow, day, k) < 0.5) {
      const bt = TERMINALS[Math.floor(hash('bt', workflow, day, k) * TERMINALS.length)];
      const start = day * DAY + hash('bs', workflow, day, k) * (DAY - 7200);
      if (bt === terminal && t >= start && t < start + 3600 + hash('bl', day, k) * 3600) burst = 14;
    }
  }
  return (wf.rate / TERMINALS.length) * weight * daily * burst * (ti >= 0 ? 1 : 0);
}

/** The expected matches of one terminal in [a, b), with stable noise. */
function count(workflow: string, terminal: string, a: number, b: number): number {
  const width = b - a;
  const steps = Math.min(24, Math.max(1, Math.ceil(width / 3600)));
  let sum = 0;
  for (let i = 0; i < steps; i++) {
    const mid = a + ((i + 0.5) * width) / steps;
    sum += rate(workflow, terminal, mid) * (width / steps);
  }
  const noise = 0.85 + 0.3 * hash('n', workflow, terminal, a, width);
  return Math.round(sum * noise);
}

function q(req: HttpRequest<unknown>, name: string): string | undefined {
  const lower = name.toLowerCase();
  for (const key of req.params.keys()) {
    if (key.toLowerCase() === lower) {
      const v = req.params.get(key);
      return v === null || v === '' ? undefined : v;
    }
  }
  return undefined;
}

function seconds(iso: string | undefined, fallback: number): number {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(t) ? fallback : Math.floor(t / 1000);
}

function workflowsFor(req: HttpRequest<unknown>): string[] {
  const w = q(req, 'Workflow');
  return w ? WORKFLOWS.filter((x) => x.id === w).map((x) => x.id) : WORKFLOWS.map((x) => x.id);
}

function terminalsFor(req: HttpRequest<unknown>): string[] {
  const t = q(req, 'Terminal');
  return t ? TERMINALS.filter((x) => x === t) : TERMINALS;
}

function ok<T>(body: T, ms = 60 + Math.random() * 120): Observable<HttpEvent<T>> {
  return of(new HttpResponse<T>({ status: 200, body })).pipe(delay(ms));
}

function fail(status: number, url: string, error: unknown = null): Observable<never> {
  return throwError(() => new HttpErrorResponse({ status, url, error })).pipe(delay(80));
}

const iso = (s: number) => new Date(s * 1000).toISOString();
const dayOf = (s: number) => iso(s).slice(0, 10);

/** A typical duration (ms) at time t: a daily rhythm, slower during a terminal's incident. */
function duration(workflow: string, terminal: string, t: number): number {
  const hour = (((t % DAY) + DAY) % DAY) / 3600;
  const base = 60 + 90 * hash('dur', workflow) + 25 * Math.sin(((hour - 9) / 24) * 2 * Math.PI);
  const busy =
    rate(workflow, terminal, t) / Math.max(1e-9, rate(workflow, terminal, t - 6 * 3600) || 1e-9);
  return base * (busy > 5 ? 3.5 : 1);
}

// ---------- Summaries ----------

function totals(req: HttpRequest<unknown>): SummaryTotalDto[] {
  const now = Math.floor(Date.now() / 1000);
  const from = seconds(q(req, 'From'), now - 30 * DAY);
  const to = Math.min(seconds(q(req, 'To'), now), now);
  const by = q(req, 'By') ?? 'terminal';
  const byDay = by.includes('day');
  const byTerminal = by.includes('terminal');
  const groups = new Map<string, SummaryTotalDto>();
  const firstDay = Math.floor(from / DAY) * DAY;
  for (const w of workflowsFor(req)) {
    for (const t of terminalsFor(req)) {
      for (let d = firstDay; d < to; d += DAY) {
        const n = count(w, t, Math.max(d, from), Math.min(d + DAY, to));
        const day = n > 0 && byDay ? dayOf(d) : null;
        const terminal = byTerminal ? t : null;
        const key = `${terminal}|${day}`;
        const g = groups.get(key) ?? {
          terminal,
          day,
          matched: 0,
          runs: 0,
          firstTs: null,
          lastTs: null,
        };
        g.matched = Number(g.matched) + n;
        g.runs = Number(g.runs) + 1;
        if (n > 0) {
          g.firstTs = g.firstTs && g.firstTs < iso(d) ? g.firstTs : iso(Math.max(d, from) + 60);
          g.lastTs = g.lastTs && g.lastTs > iso(d) ? g.lastTs : iso(Math.min(d + DAY, to) - 60);
        }
        groups.set(key, g);
      }
    }
  }
  return [...groups.values()].sort(
    (a, b) =>
      (a.day ?? '').localeCompare(b.day ?? '') ||
      (a.terminal ?? '').localeCompare(b.terminal ?? ''),
  );
}

// ---------- Histogram ----------

function histogram(req: HttpRequest<unknown>): RowHistogramDto | null {
  const from = seconds(q(req, 'From'), NaN);
  const to = seconds(q(req, 'To'), NaN);
  if (Number.isNaN(from) || Number.isNaN(to) || to <= from) return null;
  const buckets = Number(q(req, 'Buckets') ?? 200);
  const maxSeries = Number(q(req, 'MaxSeries') ?? 8);
  const by = q(req, 'By');
  const range = to - from;
  const width =
    WIDTHS.find((w) => range / w <= buckets) ?? Math.ceil(range / buckets / (7 * DAY)) * 7 * DAY;
  const start = Math.floor(from / width) * width;
  const n = Math.max(1, Math.ceil((to - start) / width));
  const now = Math.floor(Date.now() / 1000);

  const series = new Map<string, number[]>();
  for (const w of workflowsFor(req)) {
    for (const t of terminalsFor(req)) {
      const key = by === 'terminal' ? t : by === 'workflow' ? w : '';
      const values = series.get(key) ?? new Array<number>(n).fill(0);
      for (let i = 0; i < n; i++) {
        const a = Math.max(start + i * width, from);
        const b = Math.min(start + (i + 1) * width, to, now);
        if (b > a) values[i] += count(w, t, a, b);
      }
      series.set(key, values);
    }
  }
  let list: HistogramSeriesDto[] = [...series.entries()]
    .map(([key, counts]) => ({
      key: by ? key : null,
      counts,
      total: counts.reduce((s, c) => s + c, 0),
    }))
    .filter((s) => s.total > 0 || !by)
    .sort((a, b) => Number(b.total) - Number(a.total));
  if (list.length > maxSeries) {
    const rest = list.slice(maxSeries - 1);
    const counts = new Array<number>(n).fill(0);
    for (const s of rest) s.counts.forEach((c, i) => (counts[i] += Number(c)));
    list = [
      ...list.slice(0, maxSeries - 1),
      { key: null, counts, total: counts.reduce((s, c) => s + c, 0) },
    ];
  }
  return {
    start: iso(start),
    bucketSeconds: width,
    buckets: n,
    total: list.reduce((s, x) => s + Number(x.total), 0),
    series: list,
  };
}

// ---------- Rows ----------

function makeRow(
  id: number,
  workflow: string,
  terminal: string,
  ts: number,
  fault?: string,
): RowDto {
  const msg = fault ?? pickMessage(workflow, hash('m', id));
  const level = hash('l', id) < 0.7 ? 'ERROR' : 'WARN';
  const date = iso(ts);
  const runDay = dayOf(ts).replaceAll('-', '');
  const sig = Array.from({ length: 8 }, (_, i) =>
    Math.floor(hash('h', workflow, msg, i) * 2 ** 32)
      .toString(16)
      .padStart(8, '0'),
  ).join('');
  return {
    id,
    receivedAt: iso(ts + 600),
    runId: `01JD${runDay}${terminal.replace('-', '')}`.padEnd(26, '0').slice(0, 26),
    instance: `agent-${(TERMINALS.indexOf(terminal) % 6) + 1}`,
    cycleId: `C${runDay}`,
    backupDir: '/backups',
    workflow,
    workflowRevision: 3,
    configHash: 'sha256:' + sig.slice(0, 16),
    terminal,
    archive: `/data/in/${terminal}_${runDay}.zip`,
    innerArchive: '',
    file: `logs/${workflow.split('-')[0]}.log`,
    line: 1 + Math.floor(hash('line', id) * 90_000),
    raw: `${date} [${level}] ${terminal} ${workflow.split('-')[0]}: ${msg}`,
    ts: date,
    eventTs: String(ts) + '000000000',
    eventDate: date.slice(0, 10),
    eventTime: date.slice(11, 23),
    attrs: {
      level,
      msg,
      [CATEGORY]: msg,
      latency: String(Math.round(duration(workflow, terminal, ts) * 0.4)),
      duration_ms: String(
        Math.round(duration(workflow, terminal, ts) * (0.6 + hash('d', id) * 0.8)),
      ),
    },
  };
}

/** Rows already listed, so a row can be opened by its id. */
const seen = new Map<number, RowDto>();

function rows(req: HttpRequest<unknown>): PageOfOfRowDto {
  const now = Math.floor(Date.now() / 1000);
  const to = Math.min(seconds(q(req, 'To'), now), now);
  const from = seconds(q(req, 'From'), to - 3600);
  const page = Math.max(1, Number(q(req, 'Page') ?? 1));
  const pageSize = Math.min(500, Math.max(1, Number(q(req, 'PageSize') ?? 50)));
  const text = q(req, 'Text')?.toLowerCase();
  // An Attrs filter on the category keeps the workflows that have that message, at its share.
  const fault = attrFilter(q(req, 'Attrs'), CATEGORY);

  const sources: { w: string; t: string; n: number }[] = [];
  for (const w of workflowsFor(req)) {
    const share = fault === undefined ? 1 : shareOf(w, fault);
    if (share === 0) continue;
    for (const t of terminalsFor(req)) {
      const n = Math.round(count(w, t, from, to) * share);
      if (n > 0) sources.push({ w, t, n });
    }
  }
  let total = sources.reduce((s, x) => s + x.n, 0);
  if (text) total = Math.round(total * 0.2);
  const items: RowDto[] = [];
  const span = Math.max(1, to - from);
  for (let i = (page - 1) * pageSize; i < Math.min(total, page * pageSize); i++) {
    // Newest first, spread over the range; the source is picked by its share of the matches.
    const ts = to - 1 - Math.floor(((i + 0.5) / total) * (span - 1));
    let pick = hash('pick', i, from) * sources.reduce((s, x) => s + x.n, 0);
    const src = sources.find((x) => (pick -= x.n) < 0) ?? sources[0];
    const row = makeRow(from * 1000 + i, src.w, src.t, ts, fault);
    if (text && !row.raw.toLowerCase().includes(text)) row.raw += ` (${text})`;
    items.push(row);
    seen.set(Number(row.id), row);
  }
  return { items, page, pageSize, total };
}

// ---------- Categories ----------

/** The value a JSON `Attrs` filter asks of one attribute; undefined when it does not filter it. */
function attrFilter(attrs: string | undefined, name: string): string | undefined {
  if (!attrs) return undefined;
  try {
    const v = (JSON.parse(attrs) as Record<string, unknown>)[name];
    return typeof v === 'string' ? v : undefined;
  } catch {
    return undefined;
  }
}

/** A message's share of a workflow's matches; 0 when the workflow never logs it. */
function shareOf(workflow: string, msg: string): number {
  const i = (MESSAGES[workflow] ?? []).indexOf(msg);
  return i < 0 ? 0 : messageShares(workflow)[i];
}

/**
 * Category rows like fbmcp-c's `run_categories`, added up per value and UTC day: every terminal's
 * matches of the day, split by the messages' shares. Categories have no terminal filter, like the server.
 */
function categoryDays(req: HttpRequest<unknown>) {
  const now = Math.floor(Date.now() / 1000);
  const from = seconds(q(req, 'From'), now - 30 * DAY);
  const to = Math.min(seconds(q(req, 'To'), now), now);
  const name = q(req, 'Name');
  const out: { day: string; value: string; matched: number; runs: number; a: number; b: number }[] =
    [];
  if (name && name !== CATEGORY) return out;
  // A category row covers its whole UTC day: a range touching a day counts all of it.
  for (let d = Math.floor(from / DAY) * DAY; d < to; d += DAY) {
    const end = Math.min(d + DAY, now);
    if (end <= d) continue;
    for (const w of workflowsFor(req)) {
      let n = 0;
      let runs = 0;
      for (const t of TERMINALS) {
        const k = count(w, t, d, end);
        n += k;
        if (k > 0) runs++;
      }
      const shares = messageShares(w);
      (MESSAGES[w] ?? []).forEach((value, i) => {
        const matched = Math.round(n * shares[i]);
        if (matched > 0) out.push({ day: dayOf(d), value, matched, runs, a: d, b: end });
      });
    }
  }
  return out;
}

function categoryTop(req: HttpRequest<unknown>): CategoryTotalDto[] | null {
  const max = Number(q(req, 'Max') ?? 20);
  if (!(max >= 1 && max <= 100)) return null;
  const found = new Map<string, CategoryTotalDto>();
  for (const r of categoryDays(req)) {
    const c = found.get(r.value) ?? {
      name: CATEGORY,
      value: r.value,
      matched: 0,
      runs: 0,
      firstTs: iso(r.a + 60),
      lastTs: null,
    };
    c.matched = Number(c.matched) + r.matched;
    c.runs = Number(c.runs) + r.runs;
    c.lastTs = iso(r.b - 60);
    found.set(r.value, c);
  }
  return [...found.values()]
    .sort((a, b) => Number(b.matched) - Number(a.matched) || a.value.localeCompare(b.value))
    .slice(0, max);
}

/** Per value (and day), the top `MaxSeries` values over the range and one null-value "other" row. */
function categoryTotals(req: HttpRequest<unknown>): CategorySeriesDto[] | null {
  const maxSeries = Number(q(req, 'MaxSeries') ?? 8);
  const by = q(req, 'By') ?? '';
  if (!(maxSeries >= 1 && maxSeries <= 20) || (by !== '' && by !== 'day')) return null;
  const rows = categoryDays(req);
  const totals = new Map<string, number>();
  for (const r of rows) totals.set(r.value, (totals.get(r.value) ?? 0) + r.matched);
  const top = new Set(
    [...totals.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, maxSeries)
      .map(([v]) => v),
  );
  const groups = new Map<string, CategorySeriesDto>();
  for (const r of rows) {
    const named = top.has(r.value);
    const day = by === 'day' ? r.day : null;
    const key = `${day}|${named ? r.value : ''}`;
    const g = groups.get(key) ?? {
      day,
      name: named ? CATEGORY : null,
      value: named ? r.value : null,
      matched: 0,
      runs: 0,
    };
    g.matched = Number(g.matched) + r.matched;
    g.runs = Math.max(Number(g.runs), r.runs);
    groups.set(key, g);
  }
  return [...groups.values()].sort(
    (a, b) =>
      (a.day ?? '').localeCompare(b.day ?? '') ||
      Number(a.value === null) - Number(b.value === null) ||
      (a.value ?? '').localeCompare(b.value ?? ''),
  );
}

// ---------- Settings ----------

const revisions = new Map<string, RevisionDto[]>(
  WORKFLOWS.map((w) => [
    w.id,
    [1, 2, 3].map((rev) => ({
      workflowId: w.id,
      revision: rev,
      eTag: `"${rev}"`,
      hash: 'sha256:' + Math.floor(hash(w.id, rev) * 2 ** 48).toString(16),
      source: rev === 1 ? 'agent' : 'portal',
      agentId: rev === 1 ? 'agent-1' : null,
      updatedAt: iso(Math.floor(Date.now() / 1000) - (4 - rev) * 9 * DAY),
      updatedBy: rev === 1 ? 'agent:agent-1/svc' : 'ops.maria',
      warnings: [],
      config: {
        $schema: 'https://fbmcp/schema/workflow.schema.json',
        id: w.id,
        description: w.description,
        extract: { strategy: 'stream', include: ['logs/**/*.log'] },
        parse: {
          parser: 'pattern',
          settings: { pattern: '%{ts:iso8601} [%{level}] %{terminal} %{logger}: %{msg}' },
          filter: { attribute: 'level', in: rev >= 2 ? ['ERROR', 'WARN'] : ['ERROR'] },
        },
        terminal: { source: 'archiveName', pattern: '^(T-\\d+)_' },
        summary: {
          groupBy: ['terminal', 'day'],
          reporters: [{ type: 'http', url: 'https://localhost:5443/ingest/summaries' }],
        },
        report: {
          attributes: ['level', 'msg', 'latency', 'duration_ms'],
          reporters: [{ type: 'http', url: 'https://localhost:5443/ingest/rows' }],
        },
        categories: {
          entries: [{ name: CATEGORY, attr: 'msg', fallback: 'unknown' }],
          reporters: [{ type: 'http', url: 'https://localhost:5443/ingest/categories' }],
        },
      },
    })),
  ]),
);

function diff(a: unknown, b: unknown, path = '$'): ConfigChange[] {
  if (JSON.stringify(a) === JSON.stringify(b)) return [];
  if (
    a &&
    b &&
    typeof a === 'object' &&
    typeof b === 'object' &&
    !Array.isArray(a) &&
    !Array.isArray(b)
  ) {
    const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
    return [...keys].flatMap((k) =>
      diff((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${path}.${k}`),
    );
  }
  return [
    { path, from: (a ?? null) as ConfigChange['from'], to: (b ?? null) as ConfigChange['to'] },
  ];
}

// ---------- Licenses ----------

/**
 * fbmcp-l's daph test vector "valid_perpetual", signed with daph's test key (accepted in mock mode).
 * The portal checks it in the browser like a real one.
 */
const DEMO_DAPH_TOKEN =
  'FBM1.eyJ2IjoxLCJraWQiOiJ0ZXN0LTAxIiwianRpIjoibGljX3ZhbGlkX3BlcnBldHVhbCIsInByb2R1Y3QiOiJkYXBoIiwiY3VzdG9tZXIiOiJHb2xkZW4gVGVzdCBDdXN0b21lciIsImlhdCI6MTc2OTAwMDEwMCwibmJmIjoxNzY5MDAwMTAwLCJleHAiOjAsIndhcm5fZGF5cyI6MzAsImdyYWNlX2RheXMiOjE0LCJtYXhfbWFqb3IiOjJ9.Zd2oy7CyTGBHxf6M3SGh3qi9pPZKbyVR1c6He3blJoTBKlsQnocYlXPO1R9qqGdhi7zC3tSvP4b9ozSdJWIUBQ';

const now = () => Math.floor(Date.now() / 1000);

/** Agents mostly valid; one expiring, one in grace, one not reporting (an older fbmcp-w). */
function agentLicenses(i: number): AgentLicenses | null {
  if (i === 4) return null;
  const module = (product: string, state = 'Valid', daysLeft = 300): AgentLicenses['fbme'] => ({
    product,
    state,
    usable: state !== 'Expired',
    inGrace: state === 'GracePeriod',
    expiringSoon: state === 'ExpiringSoon',
    expiresAt: now() + daysLeft * DAY,
    customer: 'Demo Bank',
    licenseId: `lic_demo_${product}_${i + 1}`,
  });
  return {
    fbmcpW: module('fbmcp-w', i === 2 ? 'ExpiringSoon' : 'Valid', i === 2 ? 12 : 300),
    fbme: module('fbme'),
    fbmp: module('fbmp', i === 3 ? 'GracePeriod' : 'Valid', i === 3 ? -4 : 300),
  };
}

/** fbmcp-c runs out in three weeks, so the demo shows the banner. */
const agents: AgentDto[] = Array.from({ length: 6 }, (_, i) => ({
  id: `agent-${i + 1}`,
  displayName: ['Athens DC', 'Thessaloniki', 'Patras', 'Heraklion', 'Larissa', 'Volos'][i],
  host: `fbm-w${String(i + 1).padStart(2, '0')}.corp.local`,
  fbmcpVersion: i === 4 ? '1.3.2' : '1.4.0',
  native: null,
  online: i !== 3,
  disabled: i === 5,
  lastSeenAt: iso(Math.floor(Date.now() / 1000) - (i === 3 ? 7200 : 20 + i * 7)),
  registeredAt: iso(Math.floor(Date.now() / 1000) - 40 * DAY),
  createdAt: iso(Math.floor(Date.now() / 1000) - 41 * DAY),
  maxConcurrentRuns: 2,
  workflows: WORKFLOWS.map((w) => w.id),
  licenses: agentLicenses(i),
}));

let serverLicense: ProductLicenseDto = {
  product: 'fbmcp-c',
  state: 'ExpiringSoon',
  usable: true,
  inGrace: false,
  expiringSoon: true,
  expiresAt: iso(now() + 21 * DAY),
  customer: 'Demo Bank',
  licenseId: 'lic_demo_fbmcp_c',
  reason: 'License expires in 21 day(s).',
  source: 'file',
  daysRemaining: 21,
  graceDaysRemaining: null,
};

let daphToken = DEMO_DAPH_TOKEN;

function daphLicense(): ProductLicenseDto {
  return {
    product: 'daph',
    state: 'Valid',
    usable: true,
    inGrace: false,
    expiringSoon: false,
    expiresAt: null,
    customer: 'Golden Test Customer',
    licenseId: 'lic_valid_perpetual',
    reason: 'Perpetual license is valid.',
    source: 'file',
    daysRemaining: null,
    graceDaysRemaining: null,
  };
}

function licenses(): LicensesDto {
  return {
    fbmcpC: serverLicense,
    daph: daphLicense(),
    agents: agents.map((a) => ({
      agentId: a.id,
      displayName: a.displayName,
      online: a.online,
      disabled: a.disabled,
      registeredAt: a.registeredAt,
      licenses: (a.licenses as AgentLicenses | null) ?? null,
    })),
  };
}

/** The mock cannot check fbmcp-c's signature; it checks the shape and the product, like a first look. */
function putLicense(product: string, token: string, url: string): Observable<HttpEvent<unknown>> {
  let payload: { product?: string; jti?: string; customer?: string; exp?: number } | null = null;
  try {
    const [prefix, body] = token.trim().split('.');
    if (prefix === 'FBM1') payload = JSON.parse(atob(body.replace(/-/g, '+').replace(/_/g, '/')));
  } catch {
    payload = null;
  }
  if (!payload) {
    return fail(400, url, {
      title: 'The license was refused: InvalidFormat.',
      state: 'InvalidFormat',
      errors: { token: ['License token must be formatted as FBM1.<payload>.<signature>.'] },
    });
  }
  if (payload.product !== product) {
    return fail(400, url, {
      title: 'The license was refused: WrongProduct.',
      state: 'WrongProduct',
      errors: { token: [`License is for product '${payload.product}', expected '${product}'.`] },
    });
  }
  const exp = payload.exp ?? 0;
  const dto: ProductLicenseDto = {
    ...(product === 'daph' ? daphLicense() : serverLicense),
    state: 'Valid',
    usable: true,
    expiringSoon: false,
    expiresAt: exp > 0 ? iso(exp) : null,
    customer: payload.customer ?? null,
    licenseId: payload.jti ?? null,
    reason: 'Stored (demo: the signature is not checked).',
    source: 'database',
    daysRemaining: exp > 0 ? Math.ceil((exp - now()) / DAY) : null,
  };
  if (product === 'daph') daphToken = token.trim();
  else serverLicense = dto;
  return ok(dto, 300);
}

// ---------- AI dashboards (fbmcp-c: /dashboards, /tiles/check) ----------

const dashboards: DashboardDto[] = [
  {
    id: '0193f000-0000-7000-8000-000000000001',
    title: 'Operations',
    eTag: '"d1"',
    createdAt: iso(now() - 3 * DAY),
    updatedAt: iso(now() - 3 * DAY),
    tiles: [
      {
        id: 'tseed000001',
        width: 4,
        spec: {
          kind: 'total',
          title: 'ATM errors',
          workflow: 'atm-errors',
          range: 'last_7d',
          compare: 'previousPeriod',
        },
      },
      {
        id: 'tseed000003',
        width: 8,
        spec: {
          kind: 'terminals',
          title: 'Terminals with most ATM errors',
          workflow: 'atm-errors',
          range: 'last_7d',
          compare: 'previousPeriod',
          limit: 6,
        },
      },
      {
        id: 'tseed000002',
        width: 6,
        spec: {
          kind: 'timeline',
          title: 'Matches per workflow',
          range: 'last_7d',
          by: 'workflow',
          limit: 8,
        },
      },
      {
        id: 'tseed000004',
        width: 6,
        spec: {
          kind: 'categoryTrend',
          title: 'Printer faults per day',
          workflow: 'printer-faults',
          category: CATEGORY,
          range: 'last_14d',
          limit: 5,
        },
      },
    ],
  },
];

/** A small part of fbmcp-c's tile rules: enough for the demo; fbmcp-c checks all of them. */
function checkTileSpec(spec: TileSpec | null): {
  spec?: TileSpec;
  errors?: Record<string, string[]>;
} {
  const errors: Record<string, string[]> = {};
  if (!spec?.kind || !spec.title) return { errors: { '': ['kind and title are required'] } };
  if (!spec.range && !(spec.from && spec.to)) errors['range'] = ['give range, or from and to'];
  if ((spec.kind === 'categories' || spec.kind === 'categoryTrend') && !spec.category)
    errors['category'] = ['required for this kind'];
  if (spec.kind === 'attribute' && !spec.attr) errors['attr'] = ['required for this kind'];
  if (spec.chart && !chartsFor(spec.kind).includes(spec.chart))
    errors['chart'] = [`for ${spec.kind}: one of ${chartsFor(spec.kind).join(', ')}`];
  if (Object.keys(errors).length) return { errors };
  const limit =
    spec.limit ??
    (spec.kind === 'terminals' || spec.kind === 'categories'
      ? 10
      : spec.kind === 'timeline'
        ? 8
        : null);
  const agg = spec.kind === 'attribute' ? (spec.agg ?? 'avg') : spec.agg;
  return { spec: { ...spec, range: spec.range?.toLowerCase() ?? null, limit, agg } };
}

function saveDashboard(
  req: HttpRequest<unknown>,
  d: DashboardDto | null,
): Observable<HttpEvent<unknown>> {
  const body = req.body as SaveDashboardRequest;
  const title = body.title?.trim();
  if (!title) return fail(400, req.url, { errors: { title: ['required'] } });
  const tiles = body.tiles ?? [];
  for (const [i, t] of tiles.entries()) {
    const c = checkTileSpec(t.spec);
    if (c.errors)
      return fail(400, req.url, { errors: { [`tiles[${i}].spec`]: Object.values(c.errors)[0] } });
    const w = Number(t.width);
    if (!(w >= 1 && w <= 12))
      return fail(400, req.url, {
        errors: { [`tiles[${i}].width`]: ['1-12 columns of a 12-column grid'] },
      });
    const h = t.height === null || t.height === undefined ? null : Number(t.height);
    if (h !== null && !(h >= 4 && h <= 24))
      return fail(400, req.url, {
        errors: { [`tiles[${i}].height`]: ['4-24 rows of 40 px, or null'] },
      });
  }
  const at = iso(now());
  if (!d) {
    if (dashboards.length >= 50) return fail(409, req.url);
    const id = `0193f000-0000-7000-8000-${String(Date.now()).slice(-12).padStart(12, '0')}`;
    const created: DashboardDto = { id, title, tiles, eTag: '"d1"', createdAt: at, updatedAt: at };
    dashboards.push(created);
    return ok(created);
  }
  if (req.headers.has('If-Match') && req.headers.get('If-Match') !== d.eTag)
    return fail(412, req.url);
  const version = Number(d.eTag.replace(/\D/g, '')) + 1;
  Object.assign(d, { title, tiles, eTag: `"d${version}"`, updatedAt: at });
  return ok({ ...d });
}

/** An attribute's values per bucket (fbmcp-c: /rows/series), from the demo's latency model. */
function rowSeries(req: HttpRequest<unknown>): RowSeriesDto | null {
  const from = seconds(q(req, 'From'), NaN);
  const to = Math.min(seconds(q(req, 'To'), NaN), now());
  const attr = q(req, 'Attr');
  if (Number.isNaN(from) || Number.isNaN(to) || to <= from || !attr) return null;
  const buckets = Number(q(req, 'Buckets') ?? 60);
  const width = WIDTHS.find((w) => (to - from) / w <= buckets) ?? DAY;
  const start = Math.floor(from / width) * width;
  const n = Math.max(1, Math.ceil((to - start) / width));
  const scale = attr === 'latency' ? 0.4 : 1;
  const avg: number[] = [];
  const counts: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = start + i * width + width / 2;
    let sum = 0;
    let c = 0;
    for (const w of workflowsFor(req)) {
      for (const term of terminalsFor(req).slice(0, 8)) {
        sum += duration(w, term, t) * scale;
        c++;
      }
    }
    avg.push(Math.round(sum / Math.max(1, c)));
    counts.push(c);
  }
  return {
    start: iso(start),
    bucketSeconds: width,
    buckets: n,
    total: counts.reduce((a, b) => a + b, 0),
    counts,
    avg,
    min: avg.map((v) => Math.round(v * 0.5)),
    max: avg.map((v) => Math.round(v * 2.5)),
    first: avg,
    last: avg,
  };
}

// ---------- Router ----------

export function handle(req: HttpRequest<unknown>): Observable<HttpEvent<unknown>> {
  const path = new URL(req.url, window.location.origin).pathname.replace(/^\/api\/v1/, '');
  const m = (re: RegExp) => path.match(re);
  let r: RegExpMatchArray | null;

  if (req.method === 'GET' && path === '/me') {
    return ok<MeDto>({
      id: 'mock-user',
      name: 'ops.maria',
      roles: ['viewer', 'operator', 'admin'],
    });
  }
  if (req.method === 'GET' && path === '/summaries/totals') return ok(totals(req));
  if (req.method === 'GET' && path === '/rows/histogram') {
    const h = histogram(req);
    return h ? ok(h) : fail(400, req.url, { errors: { from: ['required'] } });
  }
  if (req.method === 'GET' && path === '/categories') {
    const list = categoryTop(req);
    return list ? ok(list) : fail(400, req.url, { errors: { max: ['1-100'] } });
  }
  if (req.method === 'GET' && path === '/categories/totals') {
    const list = categoryTotals(req);
    return list ? ok(list) : fail(400, req.url, { errors: { maxSeries: ['1-20'] } });
  }
  if (req.method === 'GET' && path === '/rows') return ok(rows(req));
  if (req.method === 'GET' && (r = m(/^\/rows\/(\d+)$/))) {
    const row = seen.get(Number(r[1]));
    return row ? ok(row) : fail(404, req.url);
  }

  if (req.method === 'GET' && path === '/rows/series') {
    const series = rowSeries(req);
    return series ? ok(series) : fail(400, req.url, { errors: { attr: ['required'] } });
  }
  if (req.method === 'POST' && path === '/tiles/check') {
    const c = checkTileSpec(req.body as TileSpec);
    return c.spec ? ok(c.spec) : fail(400, req.url, { errors: c.errors });
  }
  if (req.method === 'GET' && path === '/dashboards') return ok(dashboards.map((d) => ({ ...d })));
  if (req.method === 'POST' && path === '/dashboards') return saveDashboard(req, null);
  if ((r = m(/^\/dashboards\/([0-9a-f-]+)$/))) {
    const d = dashboards.find((x) => x.id === r![1]);
    if (!d) return fail(404, req.url);
    if (req.method === 'GET') return ok({ ...d });
    if (req.method === 'PUT') return saveDashboard(req, d);
    if (req.method === 'DELETE') {
      dashboards.splice(dashboards.indexOf(d), 1);
      return ok(null);
    }
  }

  if (req.method === 'GET' && path === '/workflows') {
    const items = WORKFLOWS.map((w) => {
      const last = revisions.get(w.id)!.at(-1)!;
      return {
        id: w.id,
        description: w.description,
        latestRevision: last.revision,
        updatedAt: last.updatedAt,
      };
    });
    return ok<PageOfOfWorkflowDto>({ items, page: 1, pageSize: 50, total: items.length });
  }
  if (req.method === 'GET' && (r = m(/^\/workflows\/([^/]+)$/))) {
    const list = revisions.get(decodeURIComponent(r[1]));
    return list ? ok(list.at(-1)!) : fail(404, req.url);
  }
  if (req.method === 'GET' && (r = m(/^\/workflows\/([^/]+)\/revisions$/))) {
    const list = revisions.get(decodeURIComponent(r[1]));
    return list ? ok([...list].reverse()) : fail(404, req.url);
  }
  if (req.method === 'GET' && (r = m(/^\/workflows\/([^/]+)\/diff$/))) {
    const list = revisions.get(decodeURIComponent(r[1]));
    if (!list) return fail(404, req.url);
    const a = list.find((x) => String(x.revision) === q(req, 'from'))?.config;
    const b = list.find((x) => String(x.revision) === q(req, 'to'))?.config;
    return ok(diff(a, b));
  }
  if (req.method === 'PUT' && (r = m(/^\/workflows\/([^/]+)\/config$/))) {
    const list = revisions.get(decodeURIComponent(r[1]));
    if (!list) return fail(404, req.url);
    const last = list.at(-1)!;
    if (req.headers.get('If-Match') !== last.eTag) return fail(412, req.url);
    const config = (req.body as { config: RevisionDto['config'] }).config;
    const rev = Number(last.revision) + 1;
    const next: RevisionDto = {
      ...last,
      revision: rev,
      eTag: `"${rev}"`,
      config,
      source: 'portal',
      agentId: null,
      updatedAt: new Date().toISOString(),
      updatedBy: 'ops.maria',
      hash: 'sha256:' + Math.floor(hash(JSON.stringify(config)) * 2 ** 48).toString(16),
      warnings: JSON.stringify(config).includes('/ingest/rows')
        ? []
        : ['report.reporters: no http reporter sends rows to fbmcp-c'],
    };
    list.push(next);
    return ok(next, 250);
  }

  // Work and runs (simulated over time in mock-work.ts).
  if (req.method === 'GET' && path === '/work') {
    const all = work.listWork(q(req, 'Status'), q(req, 'WorkflowId'));
    const page = Math.max(1, Number(q(req, 'Page') ?? 1));
    const size = Math.min(500, Number(q(req, 'PageSize') ?? 50));
    return ok({
      items: all.slice((page - 1) * size, page * size),
      page,
      pageSize: size,
      total: all.length,
    });
  }
  if (req.method === 'POST' && path === '/work') {
    const body = req.body as CreateWorkRequest;
    if (!body?.workflowId || !body.archives?.length) {
      return fail(400, req.url, { errors: { archives: ['at least one archive'] } });
    }
    return ok(work.createWork(body), 200);
  }
  if (req.method === 'GET' && (r = m(/^\/work\/([^/]+)$/))) {
    const w = work.getWork(decodeURIComponent(r[1]));
    return w ? ok(w) : fail(404, req.url);
  }
  if (req.method === 'POST' && (r = m(/^\/work\/([^/]+)\/cancel$/))) {
    const w = work.cancelWork(decodeURIComponent(r[1]));
    return w ? ok(w, 150) : fail(404, req.url);
  }
  if (req.method === 'POST' && (r = m(/^\/work\/([^/]+)\/retry$/))) {
    const w = work.retryWork(decodeURIComponent(r[1]));
    return w ? ok(w, 150) : fail(409, req.url);
  }
  if (req.method === 'GET' && (r = m(/^\/runs\/([^/]+)$/))) {
    const run = work.getRun(decodeURIComponent(r[1]));
    return run ? ok({ run, result: null }) : fail(404, req.url);
  }
  if (req.method === 'GET' && (r = m(/^\/runs\/([^/]+)\/events$/))) {
    const ev = work.eventsOf(decodeURIComponent(r[1]), Number(q(req, 'afterSeq') ?? 0));
    return ev ? ok(ev) : fail(404, req.url);
  }

  if (req.method === 'GET' && path === '/licenses') return ok(licenses());
  if (req.method === 'GET' && path === '/licenses/daph/token') return ok({ token: daphToken });
  if (req.method === 'PUT' && (r = m(/^\/licenses\/([^/]+)$/))) {
    const product = decodeURIComponent(r[1]);
    if (product !== 'fbmcp-c' && product !== 'daph') return fail(404, req.url);
    return putLicense(product, (req.body as { token?: string })?.token ?? '', req.url);
  }

  if (req.method === 'GET' && path === '/agents') return ok(agents);
  if (req.method === 'POST' && (r = m(/^\/agents\/([^/]+)\/(enable|disable)$/))) {
    const a = agents.find((x) => x.id === decodeURIComponent(r![1]));
    if (!a) return fail(404, req.url);
    a.disabled = r[2] === 'disable';
    return ok(null, 150);
  }

  return fail(404, req.url);
}
