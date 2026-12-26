// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { Run, RunEvent } from '../data/models/runs';

/*
 * Statistics of one run, read from what the agent reports.
 * Nothing here is typed by the API: `run.result` and the events carry free-form JSON, so every number
 * is optional and shown as "not reported" when the agent does not send it. For each number the first
 * of these wins: `result.stats.<key>`, `result.<key>`, what the events add up to, the run itself.
 */

/** How long a run took in milliseconds: first event to finish, or to its latest event while running. */
export function runDurationMs(
  run: Pick<Run, 'firstEventAt' | 'lastEventAt' | 'finishedAt'>,
): number | null {
  const start = Date.parse(run.firstEventAt ?? '');
  const end = Date.parse(run.finishedAt ?? run.lastEventAt ?? '');
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) return null;
  return end - start;
}

/** Rows per second, or null when the run was too short or has no rows to measure. */
export function rowsPerSecond(rows: number | null, durationMs: number | null): number | null {
  if (rows === null || durationMs === null || durationMs < 1000 || rows <= 0) return null;
  return rows / (durationMs / 1000);
}

/** One reading of the agent's process: `run.resources` events carry these. */
export interface ResourceSample {
  /** Epoch ms. */
  time: number;
  cpuPct: number | null;
  ramBytes: number | null;
}

export interface RunStats {
  /** Files parsed. */
  files: number | null;
  /** Log records (lines) read. */
  records: number | null;
  /** Size of the logs read, bytes. */
  bytes: number | null;
  /** Rows the run produced. */
  rows: number | null;
  /** Rows refused by the workflow. */
  rejected: number | null;
  durationMs: number | null;
  rowsPerSec: number | null;
  recordsPerSec: number | null;
  cpuAvgPct: number | null;
  cpuPeakPct: number | null;
  ramPeakBytes: number | null;
  samples: ResourceSample[];
}

type Json = Record<string, unknown>;

function obj(v: unknown): Json {
  return v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {};
}

/** A finite number from a JSON value (numbers, or numeric strings as int64s arrive), else null. */
export function num(v: unknown): number | null {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function sum(values: (number | null)[]): number | null {
  const seen = values.filter((v): v is number => v !== null);
  return seen.length === 0 ? null : seen.reduce((a, b) => a + b, 0);
}

function first(...values: (number | null)[]): number | null {
  return values.find((v) => v !== null) ?? null;
}

export function readRunStats(
  run: Run | null,
  result: unknown,
  events: readonly RunEvent[],
): RunStats {
  const res = obj(result);
  const stats = obj(res['stats']);
  const reported = (key: string) => first(num(stats[key]), num(res[key]));
  const data = (e: RunEvent) => obj(e.data);

  const fileEvents = events.filter((e) => e.type === 'file.finished');
  const samples: ResourceSample[] = events
    .filter((e) => e.type === 'run.resources')
    .map((e) => ({
      time: Date.parse(e.time),
      cpuPct: num(data(e)['cpuPct']),
      ramBytes: num(data(e)['ramBytes']),
    }));

  const cpu = samples.map((s) => s.cpuPct).filter((v): v is number => v !== null);
  const ram = samples.map((s) => s.ramBytes).filter((v): v is number => v !== null);

  const reportStage = [...events].reverse().find((e) => {
    const d = data(e);
    return e.type === 'stage.finished' && d['rowsOut'] !== undefined;
  });

  const rows = first(
    reported('rows'),
    num(res['rowsOut']),
    reportStage ? num(data(reportStage)['rowsOut']) : null,
    run ? num(run.rowCount) : null,
  );
  const records = first(
    reported('records'),
    sum(fileEvents.map((e) => num(data(e)['recordsSeen']))),
  );
  const durationMs = first(reported('durationMs'), run ? runDurationMs(run) : null);

  return {
    files: first(reported('files'), fileEvents.length > 0 ? fileEvents.length : null),
    records,
    bytes: first(
      reported('bytes'),
      sum(events.filter((e) => e.type === 'archive.checked').map((e) => num(data(e)['size']))),
      num(obj(res['source'])['bytes']) || null,
    ),
    rows,
    rejected: first(reported('rejected'), sum(events.map((e) => num(data(e)['rowsRejected'])))),
    durationMs,
    rowsPerSec: first(reported('rowsPerSec'), rowsPerSecond(rows, durationMs)),
    recordsPerSec: rowsPerSecond(records, durationMs),
    cpuAvgPct: first(
      reported('cpuAvgPct'),
      cpu.length ? cpu.reduce((a, b) => a + b, 0) / cpu.length : null,
    ),
    cpuPeakPct: first(reported('cpuPeakPct'), cpu.length ? Math.max(...cpu) : null),
    ramPeakBytes: first(reported('ramPeakBytes'), ram.length ? Math.max(...ram) : null),
    samples,
  };
}

/** What a run read from an API, a database or a plug, from its result's `source` block. */
export interface RunSource {
  kind: string;
  /** Host and path, or database: never a query string or a password. */
  name: string;
  recordsSeen: number | null;
  /** Records the source sent again and the run dropped. */
  recordsOld: number | null;
  requests: number | null;
  badTimes: number | null;
  /** Started where the last run ended. */
  resumed: boolean;
  cursorSaved: boolean | null;
}

/** Null for a run over archives. Before the result, only the kind and name are known. */
export function readRunSource(result: unknown, events: readonly RunEvent[]): RunSource | null {
  const started = obj(obj(events.find((e) => e.type === 'run.started')?.data)['source']);
  const s = { ...started, ...obj(obj(result)['source']) } as Json;
  if (typeof s['name'] !== 'string') return null;
  return {
    kind: String(s['kind'] ?? ''),
    name: s['name'],
    recordsSeen: num(s['recordsSeen']),
    recordsOld: num(s['recordsOld']),
    requests: num(s['requests']),
    badTimes: num(s['badTimes']),
    resumed: s['resumed'] === true,
    cursorSaved: typeof s['cursorSaved'] === 'boolean' ? s['cursorSaved'] : null,
  };
}

/** 18400000 -> "17.5 MB". */
export function formatBytes(n: number | null): string {
  if (n === null) return '—';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let v = Math.abs(n);
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i++;
  }
  return `${i === 0 ? v : v.toFixed(v >= 100 ? 0 : 1)} ${units[i]}`;
}

/** 12.345 -> "12%"; one decimal below 10. */
export function formatPct(n: number | null): string {
  if (n === null) return '—';
  return `${n < 10 ? n.toFixed(1) : Math.round(n)}%`;
}

/** 1234567 -> "1,234,567"; null -> "—". */
export function formatCount(n: number | null): string {
  return n === null ? '—' : Math.round(n).toLocaleString('en-US');
}
