// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type {
  SandboxConditionDto,
  SandboxLineDto,
  SandboxRunResponse,
  SandboxStatusDto,
} from '../api/generated/models';

/**
 * The sandbox in mock mode. It does not run fbmcp-w: a line matches when it has an ERROR or WARN level, and
 * the rows come back in the engine's NDJSON shape (snake_case report columns), so the page's mapping is used.
 */
export function status(): SandboxStatusDto {
  return {
    available: true,
    reason: null,
    engineVersion: '2.1.0',
    agentVersions: ['2.0.4', '2.1.0'],
    maxUploadBytes: 5 * 1024 * 1024,
    timeoutSeconds: 10,
    maxDetail: 5000,
    maxRecords: 50000,
  };
}

const SAMPLE = [
  '2026-12-01 10:00:01.120 INFO  [io] card inserted id=4411',
  '2026-12-01 10:00:02.480 WARN  [db] slow query 812ms',
  '2026-12-01 10:00:03.010 INFO  [io] pin ok',
  '2026-12-01 10:00:05.900 ERROR [disp] dispense failed code=E31',
  '2026-12-01 10:00:06.200 INFO  [io] card ejected',
  'garbage \u0001 line',
];

const LINE = /^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2}\.\d{3}) (\w+)\s+\[(\w+)\] (.*)$/;

export async function run(form: FormData): Promise<SandboxRunResponse> {
  const started = performance.now();
  const configText = String(form.get('config') ?? '{}');
  let config: Record<string, unknown>;
  try {
    config = JSON.parse(configText) as Record<string, unknown>;
  } catch {
    try {
      // Like the server, accept line comments (outside strings, roughly) and trailing commas.
      config = JSON.parse(
        configText.replace(/^\s*\/\/.*$/gm, '').replace(/,(\s*[}\]])/g, '$1'),
      ) as Record<string, unknown>;
    } catch {
      return {
        status: 'invalid',
        issues: [{ severity: 'error', path: '', message: 'the config is not JSON' }],
      };
    }
  }
  const file = form.get('file');
  const name = file instanceof File ? file.name : String(form.get('fileName') ?? 'paste.log');
  const text =
    file instanceof File
      ? name.endsWith('.zip')
        ? SAMPLE.join('\n')
        : await file.text()
      : String(form.get('text') ?? '');
  const machine = form.get('machineName');
  const source = (config['terminal'] as { source?: string } | undefined)?.source ?? 'archiveName';
  const terminal =
    source === 'machineName'
      ? String(machine ?? '')
      : (name.match(/^([A-Za-z]+-?\d+)/)?.[1] ?? null);
  const workflow = typeof config['id'] === 'string' ? config['id'] : 'sandbox';

  const conditions: SandboxConditionDto[] = [
    { index: 0, path: '/parse/filter', text: 'any of', probe: -1 },
    { index: 1, path: '/parse/filter/or/0', text: 'level = "ERROR"', probe: 0 },
    { index: 2, path: '/parse/filter/or/1', text: 'level = "WARN"', probe: 1 },
  ];
  const lines: SandboxLineDto[] = [];
  const rows: Record<string, unknown>[] = [];
  text.split(/\r?\n/).forEach((t, i) => {
    if (t === '') return;
    const m = t.match(LINE);
    const base = {
      file: name,
      innerArchive: null,
      line: i + 1,
      text: t,
      textTruncated: false,
      ruleSteps: [] as string[],
    };
    if (!m) {
      lines.push({ ...base, verdict: 'malformed', failedCondition: null });
      return;
    }
    const [, date, time, level, logger, msg] = m;
    const steps = /card inserted/.test(msg)
      ? ['card › insert']
      : /card ejected/.test(msg)
        ? ['card › eject']
        : [];
    if (level === 'ERROR' || level === 'WARN') {
      lines.push({ ...base, verdict: 'matched', failedCondition: null, ruleSteps: steps });
      rows.push({
        instance: 'sandbox',
        workflow,
        terminal: terminal ?? '',
        archive: name,
        inner_archive: '',
        file: name,
        line: i + 1,
        raw: t,
        event_ts: Date.parse(`${date}T${time}Z`) * 1e6,
        event_date: date,
        event_time: time,
        level,
        logger,
        msg,
      });
    } else {
      lines.push({
        ...base,
        verdict: steps.length ? 'stepOnly' : 'notMatched',
        failedCondition: 0,
        ruleSteps: steps,
      });
    }
  });
  const count = (v: string) => lines.filter((l) => l.verdict === v).length;
  const day = rows.length ? String(rows[0]['event_date']) : '2026-12-01';
  const ruleRows = lines.some((l) => l.ruleSteps.length)
    ? [
        {
          rule: 'card',
          workflow,
          terminal: terminal ?? '',
          archive: name,
          file: name,
          line: 1,
          raw: SAMPLE[0],
          event_ts: Date.parse('2026-12-01T10:00:01.120Z') * 1e6,
          outcome: 'completed',
          duration_ms: 5080,
          insert_ms: 0,
          insert_line: 1,
          eject_ms: 5080,
          eject_line: 5,
        },
      ]
    : [];
  return {
    status: 'ok',
    configHash: 'sha256:mock',
    durationMs: Math.round(performance.now() - started) + 640,
    run: {
      status: terminal === null && source !== 'machineName' ? 'failed' : 'ok',
      warnings: [],
      archives: [{ path: name, size: text.length, status: 'ok', files: 1, terminal }],
      files: [
        {
          innerArchive: '',
          path: name,
          size: text.length,
          extractStatus: 'ok',
          parseStatus: 'ok',
          recordsSeen: lines.length,
          recordsMatched: rows.length,
          recordsMalformed: count('malformed'),
          error: null,
        },
      ],
      terminals: [
        {
          archive: name,
          terminal,
          source,
          holdingArchive: null,
          file: null,
          error: terminal === null ? 'the archive name does not match terminal.pattern' : null,
        },
      ],
      summary: terminal
        ? [{ group: { terminal, day }, matched: rows.length, firstTs: null, lastTs: null }]
        : [],
      categories: [],
      rules: ruleRows.length
        ? {
            rules: [
              {
                name: 'card',
                kind: 'sequence',
                hits: 2,
                instances: 1,
                dropped: 0,
                untimed: 0,
                unkeyed: 0,
                truncated: 0,
              },
            ],
            summary: [
              {
                rule: 'card',
                outcome: 'completed',
                terminal: terminal ?? '',
                day,
                count: 1,
                durSumMs: 5080,
                durMinMs: 5080,
                durMaxMs: 5080,
                durP50Ms: 5080,
                durP95Ms: 5080,
              },
            ],
          }
        : { rules: [], summary: [] },
    },
    lines: {
      total: lines.length,
      matched: rows.length,
      stepOnly: count('stepOnly'),
      notMatched: count('notMatched'),
      malformed: count('malformed'),
      truncated: false,
      limited: false,
      maxRecords: 50000,
      conditions,
      lines,
    },
    rows,
    rowsTotal: rows.length,
    ruleRows,
    ruleRowsTotal: ruleRows.length,
    events: [],
  };
}
