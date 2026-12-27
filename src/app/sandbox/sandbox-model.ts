// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { ConfigChange } from '../data/models/fleet';
import type { Row } from '../data/models/records';
import type {
  SandboxCondition,
  SandboxLine,
  SandboxRunResponse,
  SandboxTerminal,
} from '../data/models/sandbox';

/**
 * The sandbox page's logic, without Angular: reading the engine's result into
 * what the tabs show, checking the input, and preparing a save.
 */

/** The standard columns of a report row; everything else is an attribute. */
const STANDARD = new Set([
  'instance',
  'cycle_id',
  'backup_dir',
  'workflow',
  'workflow_revision',
  'config_hash',
  'run_id',
  'terminal',
  'archive',
  'file',
  'line',
  'raw',
  'event_ts',
  'event_date',
  'event_time',
  'inner_archive',
  'rule',
]);

function str(v: unknown): string {
  return typeof v === 'string'
    ? v
    : typeof v === 'number' || typeof v === 'boolean'
      ? String(v)
      : '';
}

/**
 * A row's time as ISO 8601: fbmdr's JSON reporter writes timestamps as ISO strings; nanoseconds since 1970
 * (a number or digits) are accepted too.
 */
export function rowTime(eventTs: unknown): string | null {
  if (typeof eventTs === 'string' && eventTs !== '' && !/^-?\d+$/.test(eventTs)) {
    const t = Date.parse(eventTs);
    return Number.isNaN(t) ? null : new Date(t).toISOString();
  }
  const ns =
    typeof eventTs === 'number' ? eventTs : typeof eventTs === 'string' ? Number(eventTs) : NaN;
  if (!Number.isFinite(ns) || eventTs === '') return null;
  return new Date(Math.floor(ns / 1e6)).toISOString();
}

/**
 * A report row (one NDJSON object, column name → value) as the rows table's Row. The id is the row's
 * place in the result, since nothing was stored.
 */
export function toRowDto(o: Record<string, unknown>, index: number, idPrefix = 'r'): Row {
  const attrs: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) {
    if (!STANDARD.has(k) && v !== null && v !== undefined) attrs[k] = v;
  }
  const ts = rowTime(o['event_ts']);
  return {
    id: `${idPrefix}${index}`,
    instance: str(o['instance']),
    cycleId: str(o['cycle_id']),
    backupDir: str(o['backup_dir']),
    workflow: str(o['workflow']),
    workflowRevision: str(o['workflow_revision']) || null,
    configHash: str(o['config_hash']),
    runId: str(o['run_id']),
    terminal: str(o['terminal']),
    archive: str(o['archive']),
    innerArchive: str(o['inner_archive']),
    file: str(o['file']),
    line: str(o['line']) || 0,
    raw: str(o['raw']),
    eventTs: ts ? Date.parse(ts) : null,
    eventDate: str(o['event_date']) || null,
    eventTime: str(o['event_time']) || null,
    ts,
    rule: str(o['rule']),
    receivedAt: '',
    attrs: attrs as Row['attrs'],
    masked: [],
  };
}

/** The result's rows, and its rule rows, as RowDtos. */
export function resultRows(r: SandboxRunResponse): { rows: Row[]; ruleRows: Row[] } {
  return {
    rows: (r.rows ?? []).map((o, i) => toRowDto(o as Record<string, unknown>, i, 'r')),
    ruleRows: (r.ruleRows ?? []).map((o, i) => toRowDto(o as Record<string, unknown>, i, 'f')),
  };
}

const SOURCE_TEXT: Record<string, string> = {
  archiveName: 'from the archive name',
  archiveFile: 'from a file in the archive',
  machineName: 'from the machine name you entered',
  none: 'the config has no terminal section',
};

/** One line of the Terminal header: what the terminal is and where it came from, or why there is none. */
export interface TerminalLine {
  archive: string;
  terminal: string | null;
  how: string;
  error: string | null;
}

export function terminalLines(terminals: readonly SandboxTerminal[]): TerminalLine[] {
  return terminals.map((t) => {
    const from = SOURCE_TEXT[t.source] ?? `from ${t.source}`;
    const where = t.file
      ? ` (${t.holdingArchive && t.holdingArchive !== t.archive ? t.holdingArchive + ' › ' : ''}${t.file})`
      : t.source === 'archiveName'
        ? ` (${baseName(t.archive)})`
        : '';
    return {
      archive: t.archive,
      terminal: t.terminal ?? null,
      how: from + where,
      error: t.error ?? null,
    };
  });
}

/** A path's last part: the engine names archives by their place in the run folder (`input/wrapped/x.zip`). */
export function baseName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path;
}

/** The Lines tab's filter. */
export type VerdictFilter = 'all' | 'matched' | 'stepOnly' | 'notMatched' | 'malformed';

export const VERDICT_TEXT: Record<string, string> = {
  matched: 'matched',
  stepOnly: 'rule step only',
  notMatched: 'not matched',
  malformed: 'malformed',
};

export function filterLines(
  lines: readonly SandboxLine[],
  verdict: VerdictFilter,
  text: string,
): SandboxLine[] {
  const needle = text.trim().toLowerCase();
  return lines.filter(
    (l) =>
      (verdict === 'all' || l.verdict === verdict) &&
      (needle === '' || l.text.toLowerCase().includes(needle)),
  );
}

/**
 * Why a line was not kept: the first condition of `parse.filter` it failed, as the config writes it, with its
 * JSON pointer so the user can find it. Null for a kept line or an unknown condition.
 */
export function whyNot(
  line: SandboxLine,
  conditions: readonly SandboxCondition[],
): { text: string; path: string } | null {
  if (line.verdict === 'matched') return null;
  if (line.verdict === 'malformed')
    return { text: 'The parser could not read this line.', path: '' };
  if (line.failedCondition === null || line.failedCondition === undefined) {
    return line.verdict === 'stepOnly'
      ? { text: 'The filter did not keep it; a rule step used it.', path: '' }
      : null;
  }
  const c = conditions.find((x) => Number(x.index) === Number(line.failedCondition));
  return c ? { text: c.text, path: c.path } : null;
}

/** The input: a file, or pasted text with a name. Null when it may be sent, else what is wrong. */
export function inputProblem(
  input: { file: { size: number } | null; text: string },
  maxBytes: number,
): string | null {
  if (input.file) {
    if (input.file.size === 0) return 'The file is empty.';
    if (input.file.size > maxBytes) return `The file is larger than ${mb(maxBytes)}.`;
    return null;
  }
  if (input.text.trim() === '') return 'Paste some records or choose a file.';
  if (new TextEncoder().encode(input.text).length > maxBytes)
    return `The pasted text is larger than ${mb(maxBytes)}.`;
  return null;
}

function mb(bytes: number): string {
  return `${Math.round((bytes / (1024 * 1024)) * 10) / 10} MB`;
}

/** The config reads the terminal from the machine name: the sandbox asks for one, since it runs on the server. */
export function needsMachineName(config: unknown): boolean {
  const t = (config as { terminal?: { source?: unknown } } | null)?.terminal;
  return t?.source === 'machineName';
}

/** `4.0.0` for `4.0.0.0`: an agent reports its version with a fourth number, the sandbox without. */
const shortVersion = (version: string) => version.replace(/^(\d+\.\d+\.\d+)\.0$/, '$1');

/** A warning when the agents run another fbmcp-w than the sandbox, so results may differ. */
export function versionWarning(
  engine: string | null | undefined,
  agents: readonly string[],
): string | null {
  if (!engine) return null;
  const others = agents.filter((a) => shortVersion(a) !== shortVersion(engine));
  if (others.length === 0) return null;
  return `The sandbox runs fbmcp-w ${engine}; agents run ${others.join(', ')}. Results may differ.`;
}

/** A workflow id fbmcp-c accepts (`Ids.IsWorkflowId`). */
export function isWorkflowId(id: string): boolean {
  return /^[a-z0-9][a-z0-9_-]{0,63}$/.test(id);
}

/** The config to save under `workflowId`: its `id` must be that workflow's. */
export function withId(
  config: Record<string, unknown>,
  workflowId: string,
): Record<string, unknown> {
  return { ...config, id: workflowId };
}

/** What changed from `a` to `b`, as JSON paths, like the server's revision diff. */
export function configDiff(a: unknown, b: unknown, path = '$'): ConfigChange[] {
  if (JSON.stringify(a) === JSON.stringify(b)) return [];
  if (isObject(a) && isObject(b)) {
    const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])];
    return keys.flatMap((k) => configDiff(a[k], b[k], `${path}.${k}`));
  }
  return [
    { path, from: (a ?? null) as ConfigChange['from'], to: (b ?? null) as ConfigChange['to'] },
  ];
}

function isObject(v: unknown): v is Record<string, unknown> {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

/** A note when the server returned only some of the rows it counted, or null when it returned all. */
export function truncatedNote(
  shown: number,
  total: number | string | undefined,
  noun: string,
): string | null {
  const t = Number(total ?? 0);
  if (t <= shown) return null;
  const fmt = (n: number) => new Intl.NumberFormat('en').format(n);
  return `Showing the first ${fmt(shown)} of ${fmt(t)} ${noun}; the counts cover all.`;
}

/** A note when the engine stopped at its line limit (`lines.limited`), or null when it read everything. */
export function limitNote(r: SandboxRunResponse): string | null {
  if (!r.lines?.limited) return null;
  const max = new Intl.NumberFormat('en').format(Number(r.lines.maxRecords ?? 0));
  return `The sandbox reads at most ${max} lines, so it stopped there: every count, record and case is about those lines.`;
}

/** The run's counts for the result head. */
export function headline(r: SandboxRunResponse): string {
  const files = r.run?.files?.length ?? 0;
  const total = Number(r.lines?.total ?? 0);
  const matched = Number(r.lines?.matched ?? 0);
  const flows = Number(r.ruleRowsTotal ?? 0);
  const fmt = (n: number) => new Intl.NumberFormat('en').format(n);
  const parts = [
    `${fmt(files)} ${files === 1 ? 'file' : 'files'} read`,
    `${fmt(total)} ${total === 1 ? 'line' : 'lines'}`,
    `${fmt(matched)} matched`,
  ];
  if (flows > 0) parts.push(`${fmt(flows)} ${flows === 1 ? 'rule case' : 'rule cases'}`);
  return parts.join(', ');
}

/** What the page says for a run that ended without a result. */
export function stoppedText(r: SandboxRunResponse): string | null {
  switch (r.status) {
    case 'timeout':
      return r.message ?? 'The run took too long and was stopped.';
    case 'memoryLimit':
      return r.message ?? 'The run used too much memory and was stopped.';
    case 'diskLimit':
      return r.message ?? 'The run wrote too much and was stopped.';
    case 'failed':
      return r.message ?? 'The run failed.';
    default:
      return null;
  }
}

/** The decimal mark a run warning asks for (`set parse.decimal to ","`), or null. */
export function suggestedDecimal(warning: string): '.' | ',' | null {
  const mark = /set parse\.decimal to "([.,])"/.exec(warning)?.[1];
  return mark === '.' || mark === ',' ? mark : null;
}

/** The config text with `parse.decimal` set. Unreadable JSON is returned as it is. */
export function withDecimal(text: string, mark: '.' | ','): string {
  try {
    const config = JSON.parse(text) as { parse?: Record<string, unknown> };
    config.parse = { ...config.parse, decimal: mark };
    return JSON.stringify(config, null, 2);
  } catch {
    return text;
  }
}
