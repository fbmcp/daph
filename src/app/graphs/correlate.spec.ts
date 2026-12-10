// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { RowDto } from '../api/generated/models';
import { aroundWindows, formatOffset, lastPages, linkableAttrs, mergeAround } from './correlate';

function row(id: number, ts: string | null, extra: Partial<RowDto> = {}): RowDto {
  return {
    id,
    ts,
    workflow: 'a',
    runId: `run-${id}`,
    file: 'f.log',
    line: id,
    raw: `line ${id}`,
    attrs: {},
    ...extra,
  } as unknown as RowDto;
}

describe('aroundWindows', () => {
  it('splits the window at the line, keeping milliseconds', () => {
    const w = aroundWindows(Date.parse('2026-12-01T10:00:00.250Z'), 60);
    expect(w.before).toEqual({ From: '2026-12-01T09:59:00.250Z', To: '2026-12-01T10:00:00.250Z' });
    expect(w.after).toEqual({ From: '2026-12-01T10:00:00.250Z', To: '2026-12-01T10:01:00.250Z' });
  });
});

describe('lastPages', () => {
  it('reads page 1 when everything fits', () => {
    expect(lastPages(0, 100)).toEqual([1]);
    expect(lastPages(100, 100)).toEqual([1]);
  });
  it('reads the last page alone when it is full', () => {
    expect(lastPages(300, 100)).toEqual([3]);
  });
  it('reads the page before a short last page too', () => {
    expect(lastPages(250, 100)).toEqual([2, 3]);
  });
});

describe('mergeAround', () => {
  const anchor = row(10, '2026-12-01T10:00:00Z');

  it('orders oldest first with offsets, and marks the line itself', () => {
    const before = [row(9, '2026-12-01T09:59:58Z'), row(8, '2026-12-01T09:59:00Z')];
    const after = [row(12, '2026-12-01T10:00:30Z'), row(11, '2026-12-01T10:00:01Z')];
    const out = mergeAround(anchor, before, after);
    expect(out.map((l) => l.row.id)).toEqual([8, 9, 10, 11, 12]);
    expect(out.map((l) => l.offsetMs)).toEqual([-60_000, -2000, 0, 1000, 30_000]);
    expect(out.filter((l) => l.anchor).map((l) => l.row.id)).toEqual([10]);
  });

  it('drops the line when it comes back in a list, and duplicates', () => {
    const same = row(99, '2026-12-01T10:00:00Z', { runId: 'run-10', line: 10 });
    const out = mergeAround(
      anchor,
      [],
      [same, row(11, '2026-12-01T10:00:01Z'), row(10, '2026-12-01T10:00:00Z')],
    );
    expect(out.map((l) => l.row.id)).toEqual([10, 11]);
  });

  it('keeps only the nearest lines of each side', () => {
    const after = [
      row(13, '2026-12-01T10:03:00Z'),
      row(12, '2026-12-01T10:02:00Z'),
      row(11, '2026-12-01T10:01:00Z'),
    ];
    expect(mergeAround(anchor, [], after, 2).map((l) => l.row.id)).toEqual([10, 11, 12]);
  });
});

describe('formatOffset', () => {
  it('signs the time from the line', () => {
    expect(formatOffset(0)).toBe('same time');
    expect(formatOffset(2400)).toBe('+2.4 s');
    expect(formatOffset(-190_000)).toBe('−3 min 10 s');
    expect(formatOffset(null)).toBe('—');
  });
});

describe('linkableAttrs', () => {
  it('keeps short text values, not numbers or long text', () => {
    const r = row(1, null, {
      attrs: { txn: 'T-77', latency: '120', code: 4, msg: 'x'.repeat(80), empty: ' ' },
    } as Partial<RowDto>);
    expect(linkableAttrs(r)).toEqual([{ name: 'txn', value: 'T-77' }]);
  });
});
