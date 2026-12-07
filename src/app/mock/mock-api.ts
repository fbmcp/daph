// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  HttpErrorResponse,
  HttpEvent,
  HttpParams,
  HttpRequest,
  HttpResponse,
} from '@angular/common/http';
import { delay, from, map, Observable, of, throwError } from 'rxjs';
import { cleanFolder } from '../dashboards/folders';
import * as admin from './mock-admin';
import * as work from './mock-work';
import * as sandbox from './mock-sandbox';
import { chartsFor } from '../dashboards/tile-data';
import { oneWorkflowOnly } from '../dashboards/spec';
import type {
  DashboardDto,
  WorkflowGroup,
  WorkflowGroupsDto,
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
  UsageActionStat,
  UsagePageStat,
  UsageReport,
  UsageSessionStat,
  UsageUserStat,
  PageOfOfRowDto,
  PageOfOfWorkflowDto,
  RevisionDto,
  RowDto,
  RowHistogramDto,
  RuleDto,
  RuleDurationsDto,
  RuleDurationSeriesDto,
  OverviewDto,
  OverviewRuleWindowDto,
  OverviewWorkflowDto,
  RuleTotalDto,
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
/**
 * An id every workflow's lines share on one source for ten minutes, like a session or transaction id in real logs:
 * the demo's key for linking workflows (Explore's related lines, docs/features/graphs.md).
 */
const SESSION = 'session';
const SESSION_SECONDS = 600;

function sessionOf(terminal: string, ts: number): string {
  return `S${terminal.slice(2)}-${Math.floor(ts / SESSION_SECONDS)}`;
}

/** The source and time span of a session id; undefined when it is not one. */
function parseSession(
  id: string | undefined,
): { terminal: string; from: number; to: number } | undefined {
  const m = id ? /^S(\d{3})-(\d+)$/.exec(id) : null;
  if (!m) return undefined;
  const from = Number(m[2]) * SESSION_SECONDS;
  return { terminal: `T-${m[1]}`, from, to: from + SESSION_SECONDS };
}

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

/**
 * Two ongoing incidents, so the Overview has something to show: they start a few hours before the
 * page loaded and last until it is closed. A printer on T-031 keeps faulting (printer-faults more
 * than doubles), and payments fail more often and card reads get slower on every terminal.
 */
const LOADED = Math.floor(Date.now() / 1000 / 3600) * 3600;
const INCIDENT = {
  printer: { workflow: 'printer-faults', terminal: 'T-031', from: LOADED - 10 * 3600, rate: 9 },
  rules: { from: LOADED - 8 * 3600, failed: 5, slower: 4 },
};

/** The share of [a, b) after `from`: 0 before an incident, 1 inside it. */
function within(from: number, a: number, b: number): number {
  if (b <= from) return 0;
  if (a >= from) return 1;
  return (b - from) / (b - a);
}

/**
 * Sources that sent nothing for a while, so Explore and Fleet show a dark source: T-009 was dark for three
 * days a week ago, and T-022 stopped three days ago and has not come back. Epoch seconds, from the start of today.
 */
const OUTAGES = (() => {
  const today = Math.floor(Math.floor(Date.now() / 1000) / DAY) * DAY;
  return [
    { terminal: 'T-009', from: today - 6 * DAY, to: today - 3 * DAY },
    { terminal: 'T-022', from: today - 3 * DAY, to: Infinity },
  ];
})();

function inOutage(terminal: string, a: number, b = a): boolean {
  return OUTAGES.some((o) => o.terminal === terminal && a >= o.from && b <= o.to);
}

/** Matches per second of one terminal, at time t (epoch seconds). */
function rate(workflow: string, terminal: string, t: number): number {
  const wf = WORKFLOWS.find((w) => w.id === workflow);
  if (!wf || inOutage(terminal, t)) return 0;
  const p = INCIDENT.printer;
  const incident = workflow === p.workflow && terminal === p.terminal && t >= p.from ? p.rate : 0;
  return incident + normalRate(wf, workflow, terminal, t);
}

function normalRate(
  wf: (typeof WORKFLOWS)[number],
  workflow: string,
  terminal: string,
  t: number,
): number {
  const ti = TERMINALS.indexOf(terminal);
  // A few terminals find nothing at all: "checked, nothing found".
  if (hash('quiet', workflow, terminal) < 0.08) return 0;
  const weight = 0.25 + 1.75 * hash('weight', workflow, terminal) ** 2;
  const hour = (((t % DAY) + DAY) % DAY) / 3600;
  const daily = 0.35 + 0.65 * Math.max(0, Math.sin(((hour - 6) / 24) * 2 * Math.PI)) + 0.15;
  // Incidents: a burst on one terminal for an hour or two, a few times a week. ATM errors follow network
  // timeouts on the same terminal ten minutes later, so Explore's "How they relate" has a link to find.
  const burst =
    inBurst(workflow, terminal, t) ||
    (workflow === 'atm-errors' && inBurst('network-timeouts', terminal, t - 600))
      ? 14
      : 1;
  return (wf.rate / TERMINALS.length) * weight * daily * burst * (ti >= 0 ? 1 : 0);
}

function inBurst(workflow: string, terminal: string, t: number): boolean {
  const day = Math.floor(t / DAY);
  for (let k = 0; k < 2; k++) {
    if (hash('burst', workflow, day, k) < 0.5) {
      const bt = TERMINALS[Math.floor(hash('bt', workflow, day, k) * TERMINALS.length)];
      const start = day * DAY + hash('bs', workflow, day, k) * (DAY - 7200);
      if (bt === terminal && t >= start && t < start + 3600 + hash('bl', day, k) * 3600)
        return true;
    }
  }
  return false;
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
  const w = q(req, 'Workflow')?.split(',');
  return w
    ? WORKFLOWS.filter((x) => w.includes(x.id)).map((x) => x.id)
    : WORKFLOWS.map((x) => x.id);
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
  const byWorkflow = by.includes('workflow');
  const groups = new Map<string, SummaryTotalDto>();
  const firstDay = Math.floor(from / DAY) * DAY;
  for (const w of workflowsFor(req)) {
    for (const t of terminalsFor(req)) {
      for (let d = firstDay; d < to; d += DAY) {
        const n = count(w, t, Math.max(d, from), Math.min(d + DAY, to));
        // A source that was up has a summary for the day even when it matched nothing; a dark one has none.
        const up = !inOutage(t, d, d + DAY);
        const day = up && byDay ? dayOf(d) : null;
        const terminal = byTerminal ? t : null;
        const workflow = byWorkflow ? w : null;
        const key = `${workflow}|${terminal}|${day}`;
        const g = groups.get(key) ?? {
          workflow,
          terminal,
          day,
          matched: 0,
          runs: 0,
          firstTs: null,
          lastTs: null,
        };
        g.matched = Number(g.matched) + n;
        g.runs = Number(g.runs) + (up ? 1 : 0);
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
      (a.workflow ?? '').localeCompare(b.workflow ?? '') ||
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
    rule: '',
    attrs: {
      level,
      msg,
      [CATEGORY]: msg,
      [SESSION]: sessionOf(terminal, ts),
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
  // A session id narrows to its source and its ten minutes, in every workflow.
  const session = parseSession(attrFilter(q(req, 'Attrs'), SESSION));
  const to = Math.min(seconds(q(req, 'To'), now), now, session?.to ?? Infinity);
  const from = Math.max(seconds(q(req, 'From'), to - 3600), session?.from ?? -Infinity);
  if (session && to <= from) return { items: [], page: 1, pageSize: 50, total: 0 };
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
      if (session && t !== session.terminal) continue;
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

// ---------- Rules ----------

/** The rules of the mock workflows, as they appear in the workflow config (fbmcp-w docs/features/rules.md). */
const RULE_CONFIGS: Record<string, Record<string, unknown>[]> = {
  'atm-errors': [
    {
      name: 'payment',
      kind: 'sequence',
      description: 'A card payment: start, authorization, end, with no error in between',
      by: ['terminal', 'attrs.txn'],
      within: '5m',
      steps: [
        { name: 'start', filter: { contains: 'PAYMENT START' } },
        {
          name: 'auth',
          filter: { attribute: 'msg', regex: 'AUTH (OK|DECLINED)' },
          mode: 'expected',
        },
        { name: 'error', filter: { attribute: 'level', equals: 'ERROR' }, mode: 'forbidden' },
        { name: 'end', filter: { contains: 'PAYMENT END' } },
      ],
      capture: [{ step: 'start', attr: 'amount' }],
    },
    {
      name: 'card-read',
      kind: 'duration',
      description: 'From card inserted to card read',
      within: '30s',
      steps: [
        { name: 'inserted', filter: { contains: 'CARD INSERTED' } },
        { name: 'read', filter: { contains: 'CARD READ' } },
      ],
    },
  ],
};

/** How each mock rule behaves: instances per match of its workflow, the typical duration, the outcome shares. */
const RULE_MODELS: Record<
  string,
  {
    workflow: string;
    perMatch: number;
    medianMs: number;
    failed: number;
    timeout: number;
    abandoned: number;
  }
> = {
  payment: {
    workflow: 'atm-errors',
    perMatch: 1.6,
    medianMs: 8200,
    failed: 0.05,
    timeout: 0.02,
    abandoned: 0.01,
  },
  'card-read': {
    workflow: 'atm-errors',
    perMatch: 2.4,
    medianMs: 1400,
    failed: 0,
    timeout: 0.015,
    abandoned: 0.005,
  },
};

type MockOutcome = 'completed' | 'failed' | 'timeout' | 'abandoned';
const MOCK_OUTCOMES: MockOutcome[] = ['completed', 'failed', 'timeout', 'abandoned'];

/** An incident on the terminal at time t: more lines than six hours before (like `duration`). */
function busy(workflow: string, terminal: string, t: number): boolean {
  return rate(workflow, terminal, t) > 5 * Math.max(1e-9, rate(workflow, terminal, t - 6 * 3600));
}

/** A rule's instances of one terminal in [a, b), per outcome. Incidents fail and time out more. */
function ruleCounts(
  name: string,
  terminal: string,
  a: number,
  b: number,
): Record<MockOutcome, number> {
  const m = RULE_MODELS[name];
  const n = Math.round(count(m.workflow, terminal, a, b) * m.perMatch);
  const k =
    (busy(m.workflow, terminal, (a + b) / 2) ? 5 : 1) *
    (1 + (INCIDENT.rules.failed - 1) * within(INCIDENT.rules.from, a, b));
  const failed = Math.round(n * Math.min(0.5, m.failed * k));
  const timeout = Math.round(n * Math.min(0.3, m.timeout * k));
  const abandoned = Math.round(n * m.abandoned);
  return { completed: Math.max(0, n - failed - timeout - abandoned), failed, timeout, abandoned };
}

/**
 * The typical duration of a rule's instances at time t: a daily rhythm, much slower during an incident.
 * With `span`, the card-read incident counts for the share of the span it covers.
 */
function ruleMedian(name: string, terminal: string, t: number, span?: [number, number]): number {
  const m = RULE_MODELS[name];
  const hour = (((t % DAY) + DAY) % DAY) / 3600;
  const rhythm = 0.85 + 0.3 * Math.max(0, Math.sin(((hour - 8) / 24) * 2 * Math.PI));
  const terminalSpeed = 0.75 + 0.6 * hash('speed', name, terminal);
  const share = span
    ? within(INCIDENT.rules.from, span[0], span[1])
    : t >= INCIDENT.rules.from
      ? 1
      : 0;
  const slower = name === 'card-read' ? 1 + (INCIDENT.rules.slower - 1) * share : 1;
  return m.medianMs * rhythm * terminalSpeed * slower * (busy(m.workflow, terminal, t) ? 2.6 : 1);
}

/** Adds up duration statistics over cells: weighted percentiles, the smallest minimum and the largest maximum. */
class DurationAcc {
  n = 0;
  p50 = 0;
  min = Infinity;
  max = -Infinity;

  add(timed: number, median: number): void {
    if (timed <= 0) return;
    this.n += timed;
    this.p50 += timed * median;
    this.min = Math.min(this.min, median * 0.35);
    this.max = Math.max(this.max, median * (timed > 50 ? 5.5 : 2.5));
  }

  dto(): RuleDurationsDto {
    if (this.n === 0)
      return { count: 0, min: null, avg: null, max: null, p50: null, p95: null, p99: null };
    const p50 = this.p50 / this.n;
    const clamp = (v: number) => Math.round(Math.min(this.max, Math.max(this.min, v)));
    return {
      count: this.n,
      min: Math.round(this.min),
      avg: Math.round(p50 * 1.22 * 100) / 100,
      max: Math.round(this.max),
      p50: clamp(p50),
      p95: clamp(p50 * 2.1),
      p99: clamp(p50 * 3.3),
    };
  }
}

/** The rule names a request asks about: one, or every rule of the asked workflow(s). */
function rulesFor(req: HttpRequest<unknown>): string[] {
  const wfs = workflowsFor(req);
  const rule = q(req, 'Rule');
  return Object.keys(RULE_MODELS).filter(
    (r) => wfs.includes(RULE_MODELS[r].workflow) && (!rule || rule === r),
  );
}

function outcomesFor(req: HttpRequest<unknown>): MockOutcome[] {
  const o = q(req, 'Outcome');
  return o ? MOCK_OUTCOMES.filter((x) => x === o) : MOCK_OUTCOMES;
}

/** GET /rules: the rules of each workflow's latest revision, like fbmcp-c. */
function ruleList(req: HttpRequest<unknown>): RuleDto[] {
  const wf = q(req, 'workflow');
  const out: RuleDto[] = [];
  for (const w of WORKFLOWS) {
    if (wf && wf !== w.id) continue;
    const config = revisions.get(w.id)!.at(-1)!.config as { rules?: { entries?: unknown[] } };
    for (const e of (config.rules?.entries ?? []) as Record<string, unknown>[]) {
      const name = String(e['name'] ?? '');
      const steps = Array.isArray(e['steps']) ? (e['steps'] as Record<string, unknown>[]) : [];
      out.push({
        workflow: w.id,
        name,
        kind: typeof e['kind'] === 'string' ? e['kind'] : 'sequence',
        description: typeof e['description'] === 'string' ? e['description'] : null,
        within: typeof e['within'] === 'string' ? e['within'] : null,
        steps: steps.map((s, i) => ({
          name: typeof s['name'] === 'string' ? s['name'] : `step${i + 1}`,
          mode: typeof s['mode'] === 'string' ? s['mode'] : 'required',
        })),
        inConfig: true,
        hasResults: RULE_MODELS[name]?.workflow === w.id,
      });
    }
  }
  return out;
}

/** GET /rules/totals: per rule, and per day, terminal and outcome when asked. */
function ruleTotals(req: HttpRequest<unknown>): RuleTotalDto[] {
  const now = Math.floor(Date.now() / 1000);
  const from = seconds(q(req, 'From'), now - 30 * DAY);
  const to = Math.min(seconds(q(req, 'To'), now), now);
  const by = (q(req, 'By') ?? '').split(',');
  const groups = new Map<string, RuleTotalDto & { acc: DurationAcc; runSet: Set<string> }>();
  for (const name of rulesFor(req)) {
    for (const t of terminalsFor(req)) {
      for (let d = Math.floor(from / DAY) * DAY; d < to; d += DAY) {
        const a = Math.max(d, from);
        const b = Math.min(d + DAY, to);
        if (b <= a) continue;
        const counts = ruleCounts(name, t, a, b);
        const median = ruleMedian(name, t, (a + b) / 2, [a, b]);
        for (const o of outcomesFor(req)) {
          const n = counts[o];
          if (n <= 0) continue;
          const day = by.includes('day') ? dayOf(d) : null;
          const terminal = by.includes('terminal') ? t : null;
          const outcome = by.includes('outcome') ? o : null;
          const workflow = by.includes('workflow') ? RULE_MODELS[name].workflow : null;
          const key = `${name}|${workflow}|${day}|${terminal}|${outcome}`;
          const g = groups.get(key) ?? {
            rule: name,
            workflow,
            day,
            terminal,
            outcome,
            count: 0,
            runs: 0,
            durations: {
              count: 0,
              min: null,
              avg: null,
              max: null,
              p50: null,
              p95: null,
              p99: null,
            },
            firstTs: iso(a + 30),
            lastTs: iso(b - 30),
            acc: new DurationAcc(),
            runSet: new Set<string>(),
          };
          g.count = Number(g.count) + n;
          g.runSet.add(`${t}|${d}`);
          if (o === 'completed' || o === 'failed') g.acc.add(n, median);
          if (iso(a + 30) < String(g.firstTs)) g.firstTs = iso(a + 30);
          if (iso(b - 30) > String(g.lastTs)) g.lastTs = iso(b - 30);
          groups.set(key, g);
        }
      }
    }
  }
  return [...groups.values()]
    .map(({ acc, runSet, ...g }) => ({ ...g, runs: runSet.size, durations: acc.dto() }))
    .sort(
      (a, b) =>
        (a.workflow ?? '').localeCompare(b.workflow ?? '') ||
        a.rule.localeCompare(b.rule) ||
        (a.day ?? '').localeCompare(b.day ?? '') ||
        (a.terminal ?? '').localeCompare(b.terminal ?? '') ||
        (a.outcome ?? '').localeCompare(b.outcome ?? ''),
    );
}

/** The bucket grid of the rule charts: fbmcp-c's ladder, at least a minute, edges taking whole minutes. */
function ruleGrid(
  req: HttpRequest<unknown>,
): { start: number; width: number; n: number; from: number; to: number } | null {
  const from = seconds(q(req, 'From'), NaN);
  const to = seconds(q(req, 'To'), NaN);
  if (Number.isNaN(from) || Number.isNaN(to) || to <= from) return null;
  const buckets = Number(q(req, 'Buckets') ?? 200);
  const range = to - from;
  const ladder =
    WIDTHS.find((w) => range / w <= buckets) ?? Math.ceil(range / buckets / (7 * DAY)) * 7 * DAY;
  const width = Math.max(60, ladder);
  const a = Math.floor(from / 60) * 60;
  const b = Math.ceil(to / 60) * 60;
  const start = Math.floor(a / width) * width;
  return { start, width, n: Math.max(1, Math.ceil((b - start) / width)), from: a, to: b };
}

/** GET /rules/histogram: instances per bucket of their first step, split by outcome or terminal. */
function ruleHistogram(req: HttpRequest<unknown>): RowHistogramDto | null {
  const g = ruleGrid(req);
  if (!g) return null;
  const by = q(req, 'By');
  const maxSeries = Number(q(req, 'MaxSeries') ?? 8);
  const now = Math.floor(Date.now() / 1000);
  const series = new Map<string, number[]>();
  for (const name of rulesFor(req)) {
    for (const t of terminalsFor(req)) {
      for (let i = 0; i < g.n; i++) {
        const a = Math.max(g.start + i * g.width, g.from);
        const b = Math.min(g.start + (i + 1) * g.width, g.to, now);
        if (b <= a) continue;
        const counts = ruleCounts(name, t, a, b);
        for (const o of outcomesFor(req)) {
          const key = by === 'outcome' ? o : by === 'terminal' ? t : '';
          const values = series.get(key) ?? new Array<number>(g.n).fill(0);
          values[i] += counts[o];
          series.set(key, values);
        }
      }
    }
  }
  let list: HistogramSeriesDto[] = [...series.entries()]
    .map(([key, counts]) => ({
      key: by ? key : null,
      counts,
      total: counts.reduce((x, c) => x + c, 0),
    }))
    .filter((x) => Number(x.total) > 0 || !by)
    .sort((a, b) => Number(b.total) - Number(a.total));
  if (list.length > maxSeries) {
    const counts = new Array<number>(g.n).fill(0);
    for (const x of list.slice(maxSeries)) x.counts.forEach((c, i) => (counts[i] += Number(c)));
    list = [
      ...list.slice(0, maxSeries),
      { key: null, counts, total: counts.reduce((x, c) => x + c, 0) },
    ];
  }
  return {
    start: iso(g.start),
    bucketSeconds: g.width,
    buckets: g.n,
    total: list.reduce((x, s) => x + Number(s.total), 0),
    series: list,
  };
}

/** GET /rules/durations: duration statistics per bucket of the instances' first step. */
function ruleDurations(req: HttpRequest<unknown>): RuleDurationSeriesDto | null {
  const g = ruleGrid(req);
  if (!g) return null;
  const now = Math.floor(Date.now() / 1000);
  const outcomes = outcomesFor(req).filter((o) => o === 'completed' || o === 'failed');
  const points: RuleDurationsDto[] = [];
  for (let i = 0; i < g.n; i++) {
    const acc = new DurationAcc();
    const a = Math.max(g.start + i * g.width, g.from);
    const b = Math.min(g.start + (i + 1) * g.width, g.to, now);
    if (b > a) {
      for (const name of rulesFor(req)) {
        for (const t of terminalsFor(req)) {
          const counts = ruleCounts(name, t, a, b);
          const timed = outcomes.reduce((x, o) => x + counts[o], 0);
          acc.add(timed, ruleMedian(name, t, (a + b) / 2, [a, b]));
        }
      }
    }
    points.push(acc.dto());
  }
  return { start: iso(g.start), bucketSeconds: g.width, buckets: g.n, points };
}

/** One rule row: the instance's first line, with the rule row columns as attributes. */
function makeRuleRow(
  id: number,
  name: string,
  terminal: string,
  ts: number,
  outcome: MockOutcome,
): RowDto {
  const m = RULE_MODELS[name];
  const base = makeRow(id, m.workflow, terminal, ts);
  const txn = String(100000 + Math.floor(hash('txn', id) * 900000));
  const median = ruleMedian(name, terminal, ts);
  const total = Math.round(median * (0.55 + hash('rd', id) * 1.1));
  const line0 = 1 + Math.floor(hash('line', id) * 90_000);
  const at = (ms: number) => new Date(ts * 1000 + ms).toISOString();
  const attrs: Record<string, string> = { outcome };
  const step = (s: string, ms: number, k: number, text: string) => {
    attrs[`${s}_ms`] = String(ms);
    attrs[`${s}_file`] = base.file;
    attrs[`${s}_line`] = String(line0 + k);
    attrs[`${s}_raw`] = `${at(ms)} [${s === 'error' ? 'ERROR' : 'INFO'}] ${terminal} atm: ${text}`;
  };
  let first: string;
  if (name === 'payment') {
    const amount = String(5 * (1 + Math.floor(hash('amt', id) * 40)));
    first = `PAYMENT START txn=${txn} amount=${amount}`;
    step('start', 0, 0, first);
    const failedByError = outcome === 'failed' && hash('why', id) < 0.6;
    if (outcome !== 'abandoned' && !(outcome === 'failed' && !failedByError)) {
      step('auth', Math.round(total * 0.45), 3, `AUTH OK txn=${txn}`);
    }
    if (failedByError) step('error', Math.round(total * 0.7), 5, `Printer jam during txn=${txn}`);
    if (outcome === 'completed' || outcome === 'failed') {
      step('end', total, 8, `PAYMENT END txn=${txn}`);
      attrs['end_ts'] = String(ts * 1000 + total) + '000000';
      attrs['duration_ms'] = String(total);
    }
    if (outcome === 'failed') attrs['failed_step'] = failedByError ? 'error' : 'auth';
    attrs['start_amount'] = amount;
  } else {
    first = 'CARD INSERTED';
    step('inserted', 0, 0, first);
    if (outcome === 'completed') {
      step('read', total, 2, 'CARD READ chip=EMV');
      attrs['end_ts'] = String(ts * 1000 + total) + '000000';
      attrs['duration_ms'] = String(total);
    }
  }
  return {
    ...base,
    line: line0,
    raw: `${iso(ts)} [INFO] ${terminal} atm: ${first}`,
    rule: name,
    attrs,
  };
}

/** GET /rows?Rule=…: a rule's rows (one per instance), newest first; `Attrs={"outcome":…}` narrows them. */
function ruleRows(req: HttpRequest<unknown>, name: string): PageOfOfRowDto {
  const now = Math.floor(Date.now() / 1000);
  const to = Math.min(seconds(q(req, 'To'), now), now);
  const from = seconds(q(req, 'From'), to - 3600);
  const page = Math.max(1, Number(q(req, 'Page') ?? 1));
  const pageSize = Math.min(500, Math.max(1, Number(q(req, 'PageSize') ?? 50)));
  const m = RULE_MODELS[name];
  const wf = q(req, 'Workflow');
  if (!m || (wf && wf !== m.workflow)) return { items: [], page, pageSize, total: 0 };
  const only = attrFilter(q(req, 'Attrs'), 'outcome');
  const sources: { t: string; o: MockOutcome; n: number }[] = [];
  for (const t of terminalsFor(req)) {
    // Per UTC day, like the totals, so the list's count matches the Rules tab.
    const counts = { completed: 0, failed: 0, timeout: 0, abandoned: 0 };
    for (let d = Math.floor(from / DAY) * DAY; d < to; d += DAY) {
      const a = Math.max(d, from);
      const b = Math.min(d + DAY, to);
      if (b <= a) continue;
      const c = ruleCounts(name, t, a, b);
      for (const o of MOCK_OUTCOMES) counts[o] += c[o];
    }
    for (const o of MOCK_OUTCOMES) {
      if ((!only || only === o) && counts[o] > 0) sources.push({ t, o, n: counts[o] });
    }
  }
  const total = sources.reduce((x, s) => x + s.n, 0);
  const items: RowDto[] = [];
  const span = Math.max(1, to - from);
  for (let i = (page - 1) * pageSize; i < Math.min(total, page * pageSize); i++) {
    const ts = to - 1 - Math.floor(((i + 0.5) / total) * (span - 1));
    let pick = hash('rpick', name, i, from) * total;
    const src = sources.find((x) => (pick -= x.n) < 0) ?? sources[0];
    const row = makeRuleRow(from * 1000 + 700_000_000 + i, name, src.t, ts, src.o);
    items.push(row);
    seen.set(Number(row.id), row);
  }
  return { items, page, pageSize, total };
}

// ---------- Settings ----------

/** Workflows with their own attention thresholds (gap 2), by workflow id. */
const thresholdOverrides = new Map<string, Record<string, number>>();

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
        // Rules came with revision 3 (schemaVersion 3), on the ATM workflow only.
        ...(rev === 3 && RULE_CONFIGS[w.id]
          ? { schemaVersion: 3, rules: { entries: RULE_CONFIGS[w.id] } }
          : {}),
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
    fbmdr: module('fbmdr'),
  };
}

/** fbmcp-c runs out in three weeks, so the demo shows the banner. */
const agents: AgentDto[] = Array.from({ length: 6 }, (_, i) => ({
  id: `agent-${i + 1}`,
  displayName: ['Athens DC', 'Thessaloniki', 'Patras', 'Heraklion', 'Larissa', 'Volos'][i],
  host: `fbm-w${String(i + 1).padStart(2, '0')}.corp.local`,
  fbmcpVersion: i === 4 ? '1.3.2' : '1.4.0',
  // What an agent reports about its archive store (free-form `native`).
  native:
    i === 5
      ? null
      : {
          retentionDays: i < 3 ? 90 : 30,
          storageBytes: (18 + i * 41) * 2 ** 30,
          archives: 900 + i * 410,
        },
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

/** Mock mode checks no daph license (LicenseService), so it starts with no token. */
let daphToken: string | null = null;

function daphLicense(): ProductLicenseDto {
  return {
    product: 'daph',
    state: 'Valid',
    usable: true,
    inGrace: false,
    expiringSoon: false,
    expiresAt: null,
    customer: 'Demo Bank',
    licenseId: 'lic_demo_daph',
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

// ---------- Workflow groups (fbmcp-c: /workflow-groups) ----------

/** The demo user's named workflow groups, replaced whole by each save. */
let workflowGroups: WorkflowGroupsDto = {
  groups: [{ name: 'Terminal faults', workflows: ['atm-errors', 'printer-faults'] }],
  eTag: '"g1"',
};

function copyGroups(): WorkflowGroupsDto {
  return {
    ...workflowGroups,
    groups: workflowGroups.groups.map((g) => ({ ...g, workflows: [...g.workflows] })),
  };
}

/** Checks like fbmcp-c's WorkflowGroupService.Check: 50 groups, 1-40 character unique names, 2-20 well-formed ids. */
function saveWorkflowGroups(req: HttpRequest<unknown>) {
  if (req.headers.has('If-Match') && req.headers.get('If-Match') !== workflowGroups.eTag)
    return fail(412, req.url);
  const list = ((req.body as { groups?: WorkflowGroup[] | null })?.groups ?? []) as WorkflowGroup[];
  if (list.length > 50) return fail(400, req.url, { errors: { groups: ['at most 50 groups'] } });
  const errors: Record<string, string[]> = {};
  const names = new Set<string>();
  const groups = list.map((g, i) => {
    const name = (g?.name ?? '').trim();
    const workflows = [...new Set(g?.workflows ?? [])];
    if (!name || name.length > 40) errors[`groups[${i}].name`] = ['1-40 characters'];
    else if (names.has(name.toLowerCase())) errors[`groups[${i}].name`] = ['used by another group'];
    names.add(name.toLowerCase());
    if (workflows.some((w) => !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(w)))
      errors[`groups[${i}].workflows`] = ["workflow ids: lowercase letters, digits, '_', '-'"];
    else if (workflows.length < 2 || workflows.length > 20)
      errors[`groups[${i}].workflows`] = ['2-20 workflows'];
    return { name, workflows };
  });
  if (Object.keys(errors).length) return fail(400, req.url, { errors });
  const version = Number(workflowGroups.eTag.replace(/\D/g, '')) + 1;
  workflowGroups = { groups, eTag: `"g${version}"` };
  return ok(copyGroups());
}

// ---------- AI dashboards (fbmcp-c: /dashboards, /tiles/check) ----------

const dashboards: DashboardDto[] = [
  {
    id: '0193f000-0000-7000-8000-000000000001',
    title: 'Operations',
    filters: null,
    visibility: 'private',
    mine: true,
    access: 'owner',
    sharedWith: 0,
    ownerName: 'ops.maria',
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
  // Another user's dashboard, shared with everyone: the demo user may read it, not change it.
  {
    id: '0193f000-0000-7000-8000-000000000002',
    title: 'Branch Nord',
    filters: { range: 'last_24h', workflow: null, terminal: null, from: null, to: null },
    visibility: 'everyone',
    mine: false,
    access: 'view',
    sharedWith: 0,
    ownerName: 'ops.nikos',
    eTag: '"d3"',
    createdAt: iso(now() - 9 * DAY),
    updatedAt: iso(now() - 2 * DAY),
    tiles: [
      {
        id: 'tseed000011',
        width: 8,
        spec: { kind: 'attention', title: 'Needs attention', limit: 8 },
      },
      { id: 'tseed000012', width: 4, spec: { kind: 'agents', title: 'Agents' } },
      {
        id: 'tseed000013',
        width: 8,
        spec: { kind: 'runs', title: 'Newest runs', limit: 8 },
      },
      {
        id: 'tseed000014',
        width: 4,
        spec: {
          kind: 'note',
          title: 'On call',
          note: 'Card reader faults: call Nikos (ext. 214).\nPrinter jams on T-031: open a ticket with the vendor first.',
        },
      },
    ],
  },
  // Shared by name with edit access: the demo user may change its tiles, not share or delete it.
  {
    id: '0193f000-0000-7000-8000-000000000003',
    title: 'Night shift',
    filters: null,
    visibility: 'private',
    mine: false,
    access: 'edit',
    sharedWith: 0,
    ownerName: 'ops.eleni',
    eTag: '"d1"',
    createdAt: iso(now() - 5 * DAY),
    updatedAt: iso(now() - 1 * DAY),
    tiles: [
      { id: 'tseed000021', width: 6, spec: { kind: 'agents', title: 'Agents' } },
      { id: 'tseed000022', width: 6, spec: { kind: 'runs', title: 'Newest runs', limit: 6 } },
    ],
  },
];

/** People who have signed in, for the share dialog (fbmcp-c: /users). */
const MOCK_USERS = [
  { userId: 'user-nikos', name: 'ops.nikos' },
  { userId: 'user-eleni', name: 'ops.eleni' },
  { userId: 'user-dimitra', name: 'ops.dimitra' },
  { userId: 'user-petros', name: 'ops.petros' },
];
/** Who each of the demo user's dashboards is shared with by name (fbmcp-c: /dashboards/{id}/shares). */
const shareRows = new Map<string, { userId: string; access: string }[]>();

/** A small part of fbmcp-c's tile rules: enough for the demo; fbmcp-c checks all of them. */
/** Why a set of workflows is refused, or null: 2-20 ids, each 1-128 characters, no repeats. */
function workflowSetError(list: readonly string[]): string | null {
  const ids = list.map((w) => w?.trim() ?? '');
  if (ids.length < 2 || ids.length > 20) return '2-20 workflow ids; use workflow for one';
  if (ids.some((w) => !w || w.length > 128)) return 'each id 1-128 characters';
  if (new Set(ids).size !== ids.length) return 'no repeated ids';
  return null;
}

function checkTileSpec(spec: TileSpec | null): {
  spec?: TileSpec;
  errors?: Record<string, string[]>;
} {
  const errors: Record<string, string[]> = {};
  if (!spec?.kind || !spec.title) return { errors: { '': ['kind and title are required'] } };
  // Status kinds (attention, runs, agents, note) take no range, terminal or chart, like fbmcp-c's TileSpecs.
  const status =
    spec.kind === 'attention' ||
    spec.kind === 'runs' ||
    spec.kind === 'agents' ||
    spec.kind === 'coverage' ||
    spec.kind === 'note';
  if (status && (spec.range || spec.from || spec.to))
    errors['range'] = [`${spec.kind} tiles have no range; leave it out`];
  if (status && spec.terminal) errors['terminal'] = [`${spec.kind} tiles have no terminal`];
  if ((spec.kind === 'agents' || spec.kind === 'note') && spec.workflow)
    errors['workflow'] = [`${spec.kind} tiles have no workflow`];
  if (spec.kind === 'workflows' && spec.workflow)
    errors['workflow'] = ['workflows tiles show every workflow, or a set in workflows'];
  // A set of workflows, like fbmcp-c's TileSpecs.WorkflowSetError and OneWorkflowOnly.
  if (spec.workflows) {
    const set = workflowSetError(spec.workflows);
    if (spec.workflow) errors['workflows'] = ['give workflow or workflows, not both'];
    else if (spec.kind === 'agents' || spec.kind === 'note')
      errors['workflows'] = [`${spec.kind} tiles have no workflow`];
    else if (oneWorkflowOnly(spec.kind))
      errors['workflows'] = [`${spec.kind} tiles take one workflow`];
    else if (set) errors['workflows'] = [set];
  }
  if (spec.kind === 'note' && !spec.note?.trim()) errors['note'] = ['required: the text'];
  if (!status && !spec.range && !(spec.from && spec.to))
    errors['range'] = ['give range, or from and to'];
  if ((spec.kind === 'categories' || spec.kind === 'categoryTrend') && !spec.category)
    errors['category'] = ['required for this kind'];
  if (spec.kind === 'attribute' && !spec.attr) errors['attr'] = ['required for this kind'];
  const ruleKind = spec.kind === 'ruleOutcomes' || spec.kind === 'ruleDurations';
  if (ruleKind && !spec.rule) errors['rule'] = ['required for this kind'];
  if (ruleKind && !spec.workflow) errors['workflow'] = ['required for rule tiles'];
  if (!ruleKind && spec.rule) errors['rule'] = ['only for ruleOutcomes and ruleDurations'];
  if (spec.chart && !chartsFor(spec.kind).includes(spec.chart))
    errors['chart'] = [`for ${spec.kind}: one of ${chartsFor(spec.kind).join(', ')}`];
  if (Object.keys(errors).length) return { errors };
  const limit =
    spec.limit ??
    (spec.kind === 'terminals' || spec.kind === 'categories' || spec.kind === 'workflows'
      ? 10
      : spec.kind === 'timeline' ||
          spec.kind === 'attention' ||
          spec.kind === 'runs' ||
          spec.kind === 'coverage'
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
  const visibility = body.visibility === 'everyone' ? 'everyone' : 'private';
  if (!title) return fail(400, req.url, { errors: { title: ['required'] } });
  const tiles = body.tiles ?? [];
  // Like fbmcp-c's DashboardService.CheckFilters: blank fields go, and a filter bar that sets nothing is null.
  const f = body.filters ?? {};
  if (f.range && !/^(today|yesterday|last_week|last_\d+[dh])$/.test(f.range))
    return fail(400, req.url, {
      errors: { 'filters.range': ['today, yesterday, last_week, last_Nd or last_Nh'] },
    });
  if (f.workflows?.length) {
    const set = f.workflow?.trim()
      ? 'give workflow or workflows, not both'
      : workflowSetError(f.workflows);
    if (set) return fail(400, req.url, { errors: { 'filters.workflows': [set] } });
  }
  const filters =
    f.range || f.from || f.workflow?.trim() || f.workflows?.length || f.terminal?.trim()
      ? {
          range: f.range || null,
          from: f.from || null,
          to: f.to || null,
          workflow: f.workflow?.trim() || null,
          workflows: f.workflows?.length ? f.workflows.map((w) => w.trim()) : null,
          terminal: f.terminal?.trim() || null,
        }
      : null;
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
    if (dashboards.filter((x) => x.mine).length >= 50) return fail(409, req.url);
    const id = `0193f000-0000-7000-8000-${String(Date.now()).slice(-12).padStart(12, '0')}`;
    const created: DashboardDto = {
      id,
      title,
      tiles,
      filters,
      visibility,
      mine: true,
      access: 'owner',
      sharedWith: 0,
      folder: cleanFolder(body.folder),
      ownerName: 'ops.maria',
      eTag: '"d1"',
      createdAt: at,
      updatedAt: at,
    };
    dashboards.push(created);
    return ok(created);
  }
  if (req.headers.has('If-Match') && req.headers.get('If-Match') !== d.eTag)
    return fail(412, req.url);
  const version = Number(d.eTag.replace(/\D/g, '')) + 1;
  // A user with edit access changes the title, tiles and filters; the visibility stays the owner's.
  Object.assign(d, {
    title,
    tiles,
    filters,
    visibility: d.mine ? visibility : d.visibility,
    folder: d.mine ? cleanFolder(body.folder) : d.folder,
    eTag: `"d${version}"`,
    updatedAt: at,
  });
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

// ---------- Overview ----------

/** A request to one of the mock handlers above, so the overview is built from the same numbers. */
function sub(params: Record<string, string | number>): HttpRequest<unknown> {
  return new HttpRequest('GET', '/mock', { params: new HttpParams({ fromObject: params }) });
}

/** GET /overview: every workflow's baseline days, last 24 hours, terminals and rules (docs/features/overview.md). */
function overview(req: HttpRequest<unknown>): OverviewDto {
  const at = seconds(q(req, 'At'), Math.floor(Date.now() / 1000));
  const only = q(req, 'Workflow');
  const today = Math.floor(at / DAY) * DAY;
  const baseFrom = today - 14 * DAY;
  const win = (from: number, to: number) => ({ From: iso(from), To: iso(to) });
  const rw = (w: RuleTotalDto[], by: RuleTotalDto[], name: string): OverviewRuleWindowDto => {
    const p = w.find((t) => t.rule === name);
    const of = (o: string) =>
      by.filter((t) => t.rule === name && t.outcome === o).reduce((a, t) => a + Number(t.count), 0);
    const p95 = p?.durations.p95;
    return {
      count: p ? Number(p.count) : 0,
      completed: of('completed'),
      failures: of('failed') + of('timeout'),
      failed: of('failed'),
      timed: p ? Number(p.durations.count) : 0,
      p95: p95 === null || p95 === undefined ? null : Number(p95),
    };
  };
  const workflows = WORKFLOWS.filter((w) => !only || w.id === only).map(
    (w): OverviewWorkflowDto => {
      const wf = { Workflow: w.id };
      const days = totals(sub({ ...wf, ...win(baseFrom, at), By: 'day' }));
      const base = totals(sub({ ...wf, ...win(baseFrom, today), By: 'terminal' }));
      const day = histogram(
        sub({ ...wf, ...win(at - DAY, at), Buckets: 1, By: 'terminal', MaxSeries: 20 }),
      );
      const configured = ruleList(sub({ workflow: w.id })).filter((r) => r.inConfig !== false);
      const names = new Set(configured.map((r) => r.name));
      const ruleWin = (from: number, to: number) => [
        ruleTotals(sub({ ...wf, ...win(from, to) })),
        ruleTotals(sub({ ...wf, ...win(from, to), By: 'outcome' })),
      ];
      const [dayP, dayO] = ruleWin(at - DAY, at);
      const [baseP, baseO] = ruleWin(baseFrom, today);
      const todayKey = dayOf(today);
      return {
        workflow: w.id,
        description: w.description,
        thresholds: thresholdOverrides.get(w.id) ?? null,
        days: days
          .filter((d) => d.day && d.day < todayKey)
          .map((d) => ({ day: d.day!, matched: Number(d.matched) })),
        lastTs: days.reduce<string | null>(
          (m, d) => (d.lastTs && (!m || d.lastTs > m) ? d.lastTs : m),
          null,
        ),
        last24h: day?.total ?? 0,
        terminals24h: (day?.series ?? [])
          .filter((x) => x.key)
          .map((x) => ({ terminal: x.key!, count: Number(x.total) })),
        terminalBaseline: base
          .filter((t) => t.terminal)
          .map((t) => ({ terminal: t.terminal!, count: Number(t.matched) })),
        rules: [...new Set([...dayP, ...baseP].map((t) => t.rule))]
          .filter((n) => names.has(n))
          .sort()
          .map((name) => ({
            rule: name,
            kind: configured.find((r) => r.name === name)?.kind ?? null,
            last24h: rw(dayP, dayO, name),
            baseline: rw(baseP, baseO, name),
          })),
      };
    },
  );
  return { at: iso(at), baselineDays: 14, workflows };
}

// ---------- Usage ----------

/** A repeatable 0..1 from a text, so the demo's usage does not change on every reload. */
function hash01(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return ((h >>> 0) % 10_000) / 10_000;
}

const USAGE_PAGES: { page: string; section: string; weight: number }[] = [
  { page: 'overview', section: '', weight: 3 },
  { page: 'explore', section: 'events', weight: 5 },
  { page: 'explore', section: 'flows', weight: 4 },
  { page: 'explore', section: 'events-categories', weight: 1 },
  { page: 'explore', section: 'events-lines', weight: 2 },
  { page: 'dashboards', section: '', weight: 3 },
  { page: 'runs', section: '', weight: 2 },
  { page: 'runs', section: 'detail', weight: 2 },
  { page: 'settings', section: 'workflows', weight: 1.2 },
  { page: 'settings', section: 'agents', weight: 0.5 },
];

const USAGE_ACTIONS: { name: string; target: string; weight: number }[] = [
  { name: 'explore.workflow', target: 'payments', weight: 9 },
  { name: 'explore.workflow', target: 'settlement', weight: 5 },
  { name: 'explore.range', target: '7d', weight: 6 },
  { name: 'explore.range', target: 'custom', weight: 4 },
  { name: 'explore.rule', target: 'payments:authorize', weight: 5 },
  { name: 'explore.search', target: '', weight: 7 },
  { name: 'run.opened', target: '', weight: 4 },
  { name: 'dashboard.opened', target: '', weight: 6 },
  { name: 'ai.asked', target: '', weight: 3 },
];

/** What admins see in Usage: demo users, each with their own habits (fbmcp-c: GET /usage). */
function usageReport(req: HttpRequest<unknown>): UsageReport {
  const to = Date.parse(q(req, 'To') ?? '') || Date.now();
  const from = Date.parse(q(req, 'From') ?? '') || to - 30 * 86_400_000;
  const only = q(req, 'UserId');
  const days = Math.max(1, Math.round((to - from) / 86_400_000));
  const people = [{ userId: 'mock-user', name: 'ops.maria' }, ...MOCK_USERS].filter(
    (u) => !only || u.userId === only,
  );

  const users: UsageUserStat[] = [];
  const pageSeconds = new Map<string, UsagePageStat & { who: Set<string> }>();
  const actionCounts = new Map<string, UsageActionStat & { who: Set<string> }>();
  const daySeconds = new Map<string, { seconds: number; who: Set<string> }>();
  let total = 0;
  let sessions = 0;

  for (const u of people) {
    const habit = 0.4 + hash01(u.userId) * 1.2;
    let seconds = 0;
    let userSessions = 0;
    let actions = 0;
    const byPage = new Map<string, number>();
    for (let d = 0; d < days; d++) {
      const day = new Date(to - d * 86_400_000);
      const dow = day.getUTCDay();
      const key = day.toISOString().slice(0, 10);
      // Weekends are quiet, and nobody comes every day.
      if (dow === 0 || dow === 6 || hash01(u.userId + key) < 0.25) continue;
      const active = Math.round((900 + hash01(key + u.userId) * 5400) * habit);
      userSessions += 1 + Math.floor(hash01(u.userId + key + 's') * 3);
      seconds += active;
      const entry = daySeconds.get(key) ?? { seconds: 0, who: new Set<string>() };
      entry.seconds += active;
      entry.who.add(u.userId);
      daySeconds.set(key, entry);
      const wsum = USAGE_PAGES.reduce(
        (a, p) => a + p.weight * (0.5 + hash01(u.userId + p.section + p.page)),
        0,
      );
      for (const p of USAGE_PAGES) {
        const share = (p.weight * (0.5 + hash01(u.userId + p.section + p.page))) / wsum;
        const s = Math.round(active * share);
        const k = p.page + '|' + p.section;
        const row = pageSeconds.get(k) ?? {
          ...p,
          seconds: 0,
          views: 0,
          users: 0,
          who: new Set<string>(),
        };
        row.seconds = Number(row.seconds) + s;
        row.views = Number(row.views) + 1 + Math.floor(s / 240);
        row.who.add(u.userId);
        pageSeconds.set(k, row);
        byPage.set(p.page, (byPage.get(p.page) ?? 0) + s);
      }
      for (const a of USAGE_ACTIONS) {
        const n = Math.round(a.weight * hash01(u.userId + key + a.name + a.target) * habit);
        if (!n) continue;
        const k = a.name + '|' + a.target;
        const row = actionCounts.get(k) ?? {
          name: a.name,
          target: a.target,
          count: 0,
          users: 0,
          who: new Set<string>(),
        };
        row.count = Number(row.count) + n;
        row.who.add(u.userId);
        actionCounts.set(k, row);
        actions += n;
      }
    }
    total += seconds;
    sessions += userSessions;
    users.push({
      userId: u.userId,
      userName: u.name,
      seconds,
      sessions: userSessions,
      actions,
      lastSeen: iso(Date.now() / 1000 - hash01(u.userId) * 86_400 * 2),
      topPage: [...byPage.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
    });
  }
  const recent: UsageSessionStat[] = only
    ? Array.from({ length: 8 }, (_, i) => {
        const start = to - (i * 26 + 3 + hash01(only + i) * 10) * 3_600_000;
        const seconds = Math.round(300 + hash01(only + 'x' + i) * 3600);
        return {
          sessionId: `s-${only}-${i}`,
          start: new Date(start).toISOString(),
          end: new Date(start + seconds * 1300).toISOString(),
          seconds,
          pages: 2 + Math.floor(hash01(only + 'p' + i) * 5),
          actions: Math.floor(hash01(only + 'a' + i) * 14),
        };
      })
    : [];
  return {
    from: new Date(from).toISOString(),
    to: new Date(to).toISOString(),
    totalSeconds: total,
    sessions,
    activeUsers: users.filter((u) => Number(u.seconds) > 0).length,
    users: users.sort((a, b) => Number(b.seconds) - Number(a.seconds)),
    pages: [...pageSeconds.values()]
      .map(({ who, ...p }) => ({ ...p, users: who.size }))
      .sort((a, b) => Number(b.seconds) - Number(a.seconds)),
    days: [...daySeconds.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([day, v]) => ({ day, seconds: v.seconds, users: v.who.size })),
    actions: [...actionCounts.values()]
      .map(({ who, ...a }) => ({ ...a, users: who.size }))
      .sort((a, b) => Number(b.count) - Number(a.count)),
    recentSessions: recent,
  };
}

/** Workflows made in the portal (the sandbox's "Save as workflow"): no generated data. */
const createdWorkflows: string[] = [];

function createWorkflow(id: string, req: HttpRequest<unknown>): Observable<HttpEvent<unknown>> {
  if (!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(id)) return fail(400, req.url);
  const config = (req.body as { config: RevisionDto['config'] }).config;
  if ((config as { id?: unknown }).id !== id)
    return fail(400, req.url, { errors: { config: [`id must be the string "${id}"`] } });
  const first: RevisionDto = {
    ...revisions.values().next().value!.at(-1)!,
    workflowId: id,
    revision: 1,
    eTag: '"1"',
    config,
    source: 'portal',
    agentId: null,
    updatedAt: new Date().toISOString(),
    updatedBy: 'ops.maria',
    hash: 'sha256:' + Math.floor(hash(JSON.stringify(config)) * 2 ** 48).toString(16),
    warnings: [],
  };
  revisions.set(id, [first]);
  createdWorkflows.push(id);
  return ok(first, 250);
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
  if (req.method === 'GET' && path === '/sandbox/status') return ok(sandbox.status());
  if (req.method === 'POST' && path === '/sandbox/run') {
    return from(sandbox.run(req.body as FormData)).pipe(
      map((body) => new HttpResponse({ status: 200, body })),
      delay(700),
    );
  }
  if (req.method === 'GET' && path === '/usage') return ok(usageReport(req));
  if (req.method === 'POST' && path === '/usage') return ok(null, 20);
  if (req.method === 'GET' && path === '/overview') return ok(overview(req));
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
  if (req.method === 'GET' && path === '/rows') {
    const rule = q(req, 'Rule');
    return ok(rule ? ruleRows(req, rule) : rows(req));
  }
  if (req.method === 'GET' && path === '/rules') return ok(ruleList(req));
  if (req.method === 'GET' && path === '/rules/totals') return ok(ruleTotals(req));
  if (req.method === 'GET' && path === '/rules/histogram') {
    const h = ruleHistogram(req);
    return h ? ok(h) : fail(400, req.url, { errors: { from: ['required'] } });
  }
  if (req.method === 'GET' && path === '/rules/durations') {
    const d = ruleDurations(req);
    return d ? ok(d) : fail(400, req.url, { errors: { from: ['required'] } });
  }
  if (req.method === 'GET' && (r = m(/^\/rows\/(\d+)$/))) {
    const row = seen.get(Number(r[1]));
    return row ? ok(row) : fail(404, req.url);
  }

  if (req.method === 'GET' && path === '/rows/attrs') {
    // The numeric attributes the demo's rows carry (fbmcp-c: /rows/attrs).
    return ok([
      { attr: 'duration_ms', count: 48210, min: 40, max: 9100 },
      { attr: 'latency', count: 48210, min: 16, max: 3640 },
    ]);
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
    // Read access is read-only, and only the owner deletes (fbmcp-c: 403).
    if (d.access === 'view') return fail(403, req.url);
    if (req.method === 'PUT') return saveDashboard(req, d);
    if (req.method === 'DELETE') {
      if (!d.mine) return fail(403, req.url);
      dashboards.splice(dashboards.indexOf(d), 1);
      shareRows.delete(d.id);
      return ok(null);
    }
  }
  if (path === '/workflow-groups') {
    if (req.method === 'GET') return ok(copyGroups());
    if (req.method === 'PUT') return saveWorkflowGroups(req);
  }
  if (req.method === 'GET' && path === '/users') {
    const needle = (q(req, 'q') ?? '').toLowerCase();
    return ok(MOCK_USERS.filter((u) => u.name.toLowerCase().includes(needle)).slice(0, 20));
  }
  if ((r = m(/^\/dashboards\/([0-9a-f-]+)\/shares$/))) {
    const d = dashboards.find((x) => x.id === r![1]);
    if (!d) return fail(404, req.url);
    if (!d.mine) return fail(403, req.url);
    if (req.method === 'GET')
      return ok(
        (shareRows.get(d.id) ?? []).map((x) => ({
          ...x,
          name: MOCK_USERS.find((u) => u.userId === x.userId)?.name ?? x.userId,
        })),
      );
    if (req.method === 'PUT') {
      const shares = (req.body as { shares?: { userId: string; access: string }[] }).shares ?? [];
      const bad = shares.find(
        (x) =>
          !MOCK_USERS.some((u) => u.userId === x.userId) || !['view', 'edit'].includes(x.access),
      );
      if (bad || new Set(shares.map((x) => x.userId)).size !== shares.length)
        return fail(400, req.url, {
          errors: { shares: ['every user must have signed in to the portal'] },
        });
      shareRows.set(
        d.id,
        shares.map((x) => ({ userId: x.userId, access: x.access })),
      );
      d.sharedWith = shares.length;
      return ok(
        shares.map((x) => ({
          ...x,
          name: MOCK_USERS.find((u) => u.userId === x.userId)?.name ?? x.userId,
        })),
      );
    }
  }

  if (req.method === 'GET' && path === '/workflows') {
    const all = [...WORKFLOWS, ...createdWorkflows.map((id) => ({ id, description: null }))];
    const items = all.map((w) => {
      const last = revisions.get(w.id)!.at(-1)!;
      return {
        id: w.id,
        description: w.description,
        latestRevision: last.revision,
        updatedAt: last.updatedAt,
        thresholds: thresholdOverrides.get(w.id) ?? null,
      };
    });
    return ok<PageOfOfWorkflowDto>({ items, page: 1, pageSize: 50, total: items.length });
  }
  if (req.method === 'PUT' && (r = m(/^\/workflows\/([^/]+)\/thresholds$/))) {
    const id = decodeURIComponent(r[1]);
    if (!revisions.has(id)) return fail(404, req.url);
    const t = (req.body as { thresholds?: Record<string, number> }).thresholds ?? {};
    if (Object.keys(t).length) thresholdOverrides.set(id, t);
    else thresholdOverrides.delete(id);
    return ok({ id, thresholds: t });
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
    const id = decodeURIComponent(r[1]);
    const list = revisions.get(id);
    if (!list && req.headers.get('If-None-Match') === '*') return createWorkflow(id, req);
    if (list && req.headers.get('If-None-Match') === '*') return fail(412, req.url);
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
    return run ? ok({ run, result: work.resultOf(decodeURIComponent(r[1])) }) : fail(404, req.url);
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

  if (req.method === 'POST' && path === '/agents') {
    const body = req.body as { id?: string; displayName?: string | null };
    const id = (body?.id ?? '').trim();
    if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(id))
      return fail(400, req.url, { errors: { id: ['lowercase letters, digits and dashes'] } });
    if (agents.some((x) => x.id === id)) return fail(409, req.url);
    const t = iso(now());
    const created: AgentDto = {
      id,
      displayName: body.displayName || null,
      host: null,
      fbmcpVersion: null,
      native: null,
      online: false,
      disabled: false,
      lastSeenAt: null,
      registeredAt: null,
      createdAt: t,
      maxConcurrentRuns: 2,
      workflows: [],
      licenses: null,
    };
    agents.push(created);
    return ok(created, 150);
  }
  if (req.method === 'GET' && (r = m(/^\/agents\/([^/]+)$/))) {
    const a = agents.find((x) => x.id === decodeURIComponent(r![1]));
    return a ? ok(a) : fail(404, req.url);
  }
  if ((r = m(/^\/agents\/([^/]+)\/credentials$/))) {
    const id = decodeURIComponent(r[1]);
    if (!agents.some((x) => x.id === id)) return fail(404, req.url);
    if (req.method === 'GET') return ok(admin.listCredentials(id));
    if (req.method === 'POST') {
      const body = req.body as { name?: string; expiresAt?: string | null };
      if (!body?.name?.trim()) return fail(400, req.url, { errors: { name: ['required'] } });
      return ok(admin.createCredential(id, body.name.trim(), body.expiresAt ?? null), 150);
    }
  }
  if (req.method === 'POST' && (r = m(/^\/credentials\/([^/]+)\/revoke$/))) {
    return admin.revokeCredential(decodeURIComponent(r[1])) ? ok(null, 150) : fail(404, req.url);
  }
  if (req.method === 'GET' && path === '/activity') {
    return ok(
      admin.listActivity(
        q(req, 'TargetType'),
        q(req, 'TargetId'),
        Number(q(req, 'Page') ?? 1),
        Number(q(req, 'PageSize') ?? 25),
      ),
    );
  }
  if (req.method === 'GET' && path === '/audit/chains') return ok(admin.listChains());
  if (req.method === 'GET' && (r = m(/^\/audit\/([^/]+)\/entries$/))) {
    const page = admin.listEntries(
      decodeURIComponent(r[1]),
      q(req, 'Type'),
      Number(q(req, 'Page') ?? 1),
      Number(q(req, 'PageSize') ?? 25),
    );
    return page ? ok(page) : fail(404, req.url);
  }
  if (req.method === 'POST' && (r = m(/^\/audit\/([^/]+)\/resolve$/))) {
    return admin.resolveChain(decodeURIComponent(r[1])) ? ok(null, 150) : fail(404, req.url);
  }
  if (req.method === 'GET' && path === '/runs') {
    const all = work.listRuns(q(req, 'WorkflowId'), q(req, 'AgentId'));
    return ok(admin.paged(all, Number(q(req, 'Page') ?? 1), Number(q(req, 'PageSize') ?? 25)));
  }

  return fail(404, req.url);
}
