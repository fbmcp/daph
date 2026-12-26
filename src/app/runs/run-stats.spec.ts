// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import type { RunDto, RunEventDto } from '../api/generated/models';
import {
  formatBytes,
  formatPct,
  num,
  readRunSource,
  readRunStats,
  rowsPerSecond,
  runDurationMs,
} from './run-stats';

describe('runDurationMs', () => {
  it('runs from the first event to the finish', () => {
    expect(
      runDurationMs({
        firstEventAt: '2026-12-01T10:00:00Z',
        lastEventAt: '2026-12-01T10:00:09Z',
        finishedAt: '2026-12-01T10:00:10Z',
      }),
    ).toBe(10_000);
  });
  it('uses the latest event while a run is going', () => {
    expect(
      runDurationMs({
        firstEventAt: '2026-12-01T10:00:00Z',
        lastEventAt: '2026-12-01T10:00:05Z',
        finishedAt: null,
      }),
    ).toBe(5_000);
  });
  it('is null without times', () => {
    expect(runDurationMs({ firstEventAt: null, lastEventAt: null, finishedAt: null })).toBeNull();
  });
});

describe('readRunSource', () => {
  const started = (source?: object) =>
    ({ seq: 1, time: '', type: 'run.started', data: { source } }) as RunEventDto;

  it('is null for a run over archives', () => {
    expect(readRunSource({ status: 'Succeeded' }, [started()])).toBeNull();
  });
  it('knows the name from the start and the rest from the result', () => {
    const events = [started({ kind: 'db', name: 'mysql://db:3306/shop' })];
    expect(readRunSource(null, events)).toMatchObject({ kind: 'db', recordsSeen: null });
    expect(
      readRunSource(
        { source: { name: 'mysql://db:3306/shop', recordsSeen: 4, resumed: true } },
        events,
      ),
    ).toMatchObject({ kind: 'db', name: 'mysql://db:3306/shop', recordsSeen: 4, resumed: true });
  });
  it('reads a plug run', () => {
    const events = [started({ kind: 'plug', name: 'plug:dubai-dld' })];
    expect(readRunSource(null, events)).toMatchObject({ kind: 'plug', name: 'plug:dubai-dld' });
  });
});

describe('rowsPerSecond', () => {
  it('divides rows by seconds', () => {
    expect(rowsPerSecond(5000, 10_000)).toBe(500);
  });
  it('is null when it cannot be measured', () => {
    expect(rowsPerSecond(null, 10_000)).toBeNull();
    expect(rowsPerSecond(10, 500)).toBeNull();
    expect(rowsPerSecond(0, 10_000)).toBeNull();
  });
});

const ev = (type: string, data: Record<string, unknown>, time = '2026-12-01T10:00:00Z') =>
  ({ seq: 1, type, time, data }) as unknown as RunEventDto;

const run = {
  rowCount: 100,
  firstEventAt: '2026-12-01T10:00:00Z',
  lastEventAt: '2026-12-01T10:00:10Z',
  finishedAt: '2026-12-01T10:00:10Z',
} as unknown as RunDto;

describe('readRunStats', () => {
  it('adds up what the events say', () => {
    const s = readRunStats(run, null, [
      ev('archive.checked', { size: 1000 }),
      ev('archive.checked', { size: 500 }),
      ev('file.finished', { recordsSeen: 200 }),
      ev('file.finished', { recordsSeen: 300 }),
      ev('stage.finished', { stage: 'report', rowsOut: 5000, rowsRejected: 2 }),
    ]);
    expect(s.files).toBe(2);
    expect(s.records).toBe(500);
    expect(s.bytes).toBe(1500);
    expect(s.rows).toBe(5000);
    expect(s.rejected).toBe(2);
    expect(s.durationMs).toBe(10_000);
    expect(s.rowsPerSec).toBe(500);
    expect(s.recordsPerSec).toBe(50);
  });

  it('prefers what the agent reports in result.stats', () => {
    const s = readRunStats(
      run,
      { stats: { files: 9, rows: 90, cpuPeakPct: 77, ramPeakBytes: '2048' } },
      [ev('file.finished', { recordsSeen: 1 })],
    );
    expect(s.files).toBe(9);
    expect(s.rows).toBe(90);
    expect(s.cpuPeakPct).toBe(77);
    expect(s.ramPeakBytes).toBe(2048);
  });

  it('reads cpu and ram from run.resources events', () => {
    const s = readRunStats(run, null, [
      ev('run.resources', { cpuPct: 20, ramBytes: 100 }),
      ev('run.resources', { cpuPct: 60, ramBytes: 300 }),
    ]);
    expect(s.cpuAvgPct).toBe(40);
    expect(s.cpuPeakPct).toBe(60);
    expect(s.ramPeakBytes).toBe(300);
    expect(s.samples).toHaveLength(2);
  });

  it('falls back to the run, and leaves unreported numbers null', () => {
    const s = readRunStats(run, null, []);
    expect(s.rows).toBe(100);
    expect(s.files).toBeNull();
    expect(s.bytes).toBeNull();
    expect(s.cpuAvgPct).toBeNull();
  });

  it('copes with no run at all', () => {
    const s = readRunStats(null, undefined, []);
    expect(s.rows).toBeNull();
    expect(s.durationMs).toBeNull();
  });
});

describe('formatting', () => {
  it('formats bytes, percentages and numbers', () => {
    expect(formatBytes(null)).toBe('—');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(18_400_000)).toBe('17.5 MB');
    expect(formatPct(4.25)).toBe('4.3%');
    expect(formatPct(61.4)).toBe('61%');
    expect(num('12')).toBe(12);
    expect(num('x')).toBeNull();
  });
});
