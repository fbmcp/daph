// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import type { SandboxLineDto } from '../api/generated/models';
import { summarizeRuleRow } from '../graphs/rules';
import {
  configDiff,
  filterLines,
  headline,
  inputProblem,
  isWorkflowId,
  limitNote,
  needsMachineName,
  resultRows,
  rowTime,
  terminalLines,
  toRowDto,
  truncatedNote,
  versionWarning,
  whyNot,
  withId,
  suggestedDecimal,
  withDecimal,
} from './sandbox-model';

const line = (over: Partial<SandboxLineDto>): SandboxLineDto => ({
  file: 'app.log',
  innerArchive: null,
  line: 1,
  text: 'x',
  textTruncated: false,
  verdict: 'matched',
  failedCondition: null,
  ruleSteps: [],
  ...over,
});

describe('toRowDto', () => {
  it('maps the standard columns and keeps the rest as attributes', () => {
    const r = toRowDto(
      {
        instance: 'sandbox',
        workflow: 'monitoring',
        terminal: 'T-1',
        archive: 'T-1.zip',
        inner_archive: '',
        file: 'logs/app.log',
        line: 7,
        raw: 'ERROR boom',
        event_ts: '2026-11-29T10:00:01.000Z',
        event_date: '2026-11-29',
        event_time: '10:00:01.000',
        level: 'ERROR',
        msg: 'boom',
        empty: null,
      },
      3,
    );
    expect(r.id).toBe('r3');
    expect(r.terminal).toBe('T-1');
    expect(r.file).toBe('logs/app.log');
    expect(r.line).toBe('7');
    expect(r.ts).toBe('2026-11-29T10:00:01.000Z');
    expect(r.attrs).toEqual({ level: 'ERROR', msg: 'boom' });
  });

  it('reads a row as fbmcp-w writes it (fbmcp-c tests/TestData/sandbox/result.json)', () => {
    const r = toRowDto(
      JSON.parse(
        '{"instance":"sandbox","cycle_id":"","backup_dir":"","workflow":"wf","workflow_revision":null,' +
          '"config_hash":"8fbf","run_id":"01M97QBE7P7JPX2BKNKGB7D794","terminal":"","archive":"input/T-7_logs.zip",' +
          '"file":"logs/app.log","line":4,"raw":"{\\"level\\":\\"ERROR\\"}","event_ts":1795946404000000000,' +
          '"event_date":"2026-11-29","event_time":"10:00:04.000","inner_archive":"","level":"ERROR","msg":"disk full","txn":null}',
      ),
      0,
    );
    expect(r.ts).toBe('2026-11-29T10:00:04.000Z');
    expect(r.line).toBe('4');
    expect(r.workflowRevision).toBeNull();
    expect(r.attrs).toEqual({ level: 'ERROR', msg: 'disk full' });
  });

  it('reads rule rows so the Flows helpers see outcome and steps', () => {
    const { ruleRows } = resultRows({
      ruleRows: [
        {
          rule: 'card',
          terminal: 'T',
          outcome: 'failed',
          failed_step: 'eject',
          duration_ms: 1500,
          insert_ms: 0,
        },
      ],
    });
    expect(ruleRows[0].id).toBe('f0');
    expect(ruleRows[0].rule).toBe('card');
    const s = summarizeRuleRow(ruleRows[0]);
    expect(s.outcome).toBe('failed');
    expect(s.failedStep).toBe('eject');
  });

  it('accepts times as ISO text or nanoseconds, and none', () => {
    expect(rowTime(1795946401000000000)).toBe('2026-11-29T10:00:01.000Z');
    expect(rowTime('1795946401000000000')).toBe('2026-11-29T10:00:01.000Z');
    expect(rowTime(null)).toBeNull();
    expect(rowTime('')).toBeNull();
    expect(rowTime('nonsense')).toBeNull();
  });
});

describe('terminalLines', () => {
  it('says where each terminal came from', () => {
    const [a, b, c] = terminalLines([
      {
        archive: 'input/wrapped/T-0412_logs.zip',
        terminal: 'T-0412',
        source: 'archiveName',
        file: null,
        holdingArchive: null,
        error: null,
      },
      {
        archive: 'b.zip',
        terminal: '77',
        source: 'archiveFile',
        file: 'cfg/id.txt',
        holdingArchive: 'b.zip',
        error: null,
      },
      {
        archive: 'c.zip',
        terminal: null,
        source: 'archiveName',
        file: null,
        holdingArchive: null,
        error: 'no match',
      },
    ]);
    expect(a.how).toBe('from the archive name (T-0412_logs.zip)');
    expect(b.how).toBe('from a file in the archive (cfg/id.txt)');
    expect(c.terminal).toBeNull();
    expect(c.error).toBe('no match');
  });
});

describe('lines', () => {
  const lines = [
    line({ verdict: 'matched', text: 'ERROR one' }),
    line({ verdict: 'notMatched', text: 'INFO two', failedCondition: 1 }),
    line({ verdict: 'stepOnly', text: 'card inserted' }),
    line({ verdict: 'malformed', text: '\u0000' }),
  ];

  it('filters by verdict and text', () => {
    expect(filterLines(lines, 'all', '')).toHaveLength(4);
    expect(filterLines(lines, 'notMatched', '')).toHaveLength(1);
    expect(filterLines(lines, 'all', 'error')).toHaveLength(1);
  });

  it('names the condition a line failed first', () => {
    const conditions = [
      { index: 0, path: '/parse/filter', text: 'all of', probe: -1 },
      { index: 1, path: '/parse/filter/and/0', text: 'level = ERROR', probe: 0 },
    ];
    expect(whyNot(lines[0], conditions)).toBeNull();
    expect(whyNot(lines[1], conditions)).toEqual({
      text: 'level = ERROR',
      path: '/parse/filter/and/0',
    });
    expect(whyNot(lines[2], conditions)?.text).toContain('rule step');
    expect(whyNot(lines[3], conditions)?.text).toContain('parser');
    expect(whyNot(line({ verdict: 'notMatched', failedCondition: 9 }), conditions)).toBeNull();
  });
});

describe('input', () => {
  it('needs a file or text within the limit', () => {
    expect(inputProblem({ file: null, text: '  ' }, 100)).toContain('Paste');
    expect(inputProblem({ file: null, text: 'abc' }, 100)).toBeNull();
    expect(inputProblem({ file: null, text: 'é'.repeat(60) }, 100)).toContain('larger');
    expect(inputProblem({ file: { size: 0 }, text: '' }, 100)).toContain('empty');
    expect(inputProblem({ file: { size: 5 * 1024 * 1024 + 1 }, text: '' }, 5 * 1024 * 1024)).toBe(
      'The file is larger than 5 MB.',
    );
  });

  it('asks for a machine name only for machineName terminals', () => {
    expect(needsMachineName({ terminal: { source: 'machineName' } })).toBe(true);
    expect(needsMachineName({ terminal: { source: 'archiveName' } })).toBe(false);
    expect(needsMachineName({})).toBe(false);
  });
});

describe('saving', () => {
  it('checks workflow ids like fbmcp-c', () => {
    expect(isWorkflowId('monitoring-logs_2')).toBe(true);
    expect(isWorkflowId('MONITORING')).toBe(false);
    expect(isWorkflowId('-x')).toBe(false);
    expect(isWorkflowId('a'.repeat(65))).toBe(false);
  });

  it('sets the config id to the workflow saved', () => {
    expect(withId({ id: 'old', parse: {} }, 'new')).toEqual({ id: 'new', parse: {} });
  });

  it('diffs configs by JSON path', () => {
    expect(configDiff({ a: 1, b: { c: 2 } }, { a: 1, b: { c: 3 }, d: true })).toEqual([
      { path: '$.b.c', from: 2, to: 3 },
      { path: '$.d', from: null, to: true },
    ]);
    expect(configDiff({ x: [1] }, { x: [1] })).toEqual([]);
  });
});

describe('header text', () => {
  it('warns when agents run another fbmcp-w', () => {
    expect(versionWarning('2.1.0', ['2.1.0'])).toBeNull();
    expect(versionWarning('2.1.0', ['2.0.3', '2.1.0'])).toContain('2.0.3');
    expect(versionWarning(null, ['2.0.3'])).toBeNull();
    // The same version, written with a fourth number.
    expect(versionWarning('4.0.0', ['4.0.0.0'])).toBeNull();
    expect(versionWarning('4.0.0', ['4.0.0.1'])).toContain('4.0.0.1');
    expect(versionWarning('4.0.0', ['4.0.1.0'])).toContain('4.0.1.0');
  });

  it('says when only some rows came back', () => {
    expect(truncatedNote(5000, 40000, 'matched rows')).toBe(
      'Showing the first 5,000 of 40,000 matched rows; the counts cover all.',
    );
    expect(truncatedNote(3, 3, 'cases')).toBeNull();
  });

  it('says when the engine stopped at its line limit', () => {
    expect(limitNote({ lines: { limited: true, maxRecords: 50000 } })).toBe(
      'The sandbox reads at most 50,000 lines, so it stopped there: every count, record and case is about those lines.',
    );
    expect(limitNote({ lines: { limited: false, maxRecords: 50000 } })).toBeNull();
    expect(limitNote({})).toBeNull();
  });

  it('sums up the run', () => {
    expect(
      headline({
        run: { files: [{}, {}] } as never,
        lines: { total: 1204, matched: 37 },
        ruleRowsTotal: 12,
      }),
    ).toBe('2 files read, 1,204 lines, 37 matched, 12 rule cases');
  });
});

describe('the decimal mark a warning asks for', () => {
  const warning = 'amount: 3 values such as \'1,5\' are numbers only; set parse.decimal to ","';

  it('is read from the warning and written into the config', () => {
    expect(suggestedDecimal(warning)).toBe(',');
    expect(suggestedDecimal('something else')).toBeNull();
    expect(JSON.parse(withDecimal('{"parse":{"parser":"csv"}}', ','))).toEqual({
      parse: { parser: 'csv', decimal: ',' },
    });
    expect(withDecimal('not json', ',')).toBe('not json');
  });
});
