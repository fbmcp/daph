// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { RowDto, SummaryTotalDto } from '../api/generated/models';
import {
  againstDayBefore,
  aroundWindows,
  bestLag,
  coOccurrence,
  daysOf,
  formatOffset,
  lastPages,
  linkableAttrs,
  mergeAround,
  spearman,
  strengthWord,
  together,
} from './correlate';
import { DAY } from './view';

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

describe('daysOf', () => {
  it('lists the UTC days a range touches', () => {
    const from = Date.parse('2026-12-01T00:00:00Z') / 1000;
    expect(daysOf({ from, to: from + 3 * DAY })).toEqual([
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
    ]);
    expect(daysOf({ from: from + 3600, to: from + DAY + 1 })).toEqual(['2026-12-01', '2026-12-02']);
  });
});

function cells(list: [string, string, number][]): SummaryTotalDto[] {
  return list.map(
    ([terminal, day, matched]) => ({ terminal, day, matched }) as unknown as SummaryTotalDto,
  );
}

describe('together', () => {
  const days = ['2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05'];

  it('finds the source-days both workflows were unusual on, each against its own usual', () => {
    // T1: A usually 20, 80 on the 3rd; B usually 10, 40 on the 3rd. T2: A jumps on the 4th, B does not.
    const a = cells([
      ...days.map((d): [string, string, number] => ['T1', d, d === '2026-12-03' ? 80 : 20]),
      ...days.map((d): [string, string, number] => ['T2', d, d === '2026-12-04' ? 500 : 100]),
    ]);
    const b = cells([
      ...days.map((d): [string, string, number] => ['T1', d, d === '2026-12-03' ? 40 : 10]),
      ...days.map((d): [string, string, number] => ['T2', d, 30]),
    ]);
    const t = together(a, b, days);
    expect(t.cells).toBe(10);
    expect(t.unusualA).toBe(2);
    expect(t.unusualB).toBe(1);
    expect(t.both).toEqual([
      { terminal: 'T1', day: '2026-12-03', a: 80, b: 40, liftA: 4, liftB: 4 },
    ]);
    expect(coOccurrence(t)).toEqual({ withA: 0.5, otherwise: 0 });
  });

  it('counts missing days as 0 and skips rows without a day', () => {
    // B has only one day on T1: its usual is 0, so that day is unusual when it has enough events.
    const a = cells([['T1', '2026-12-02', 50]]);
    const b = cells([
      ['T1', '2026-12-02', 12],
      ['T1', null as unknown as string, 99],
    ]);
    const t = together(a, b, days);
    expect(t.both.map((c) => [c.terminal, c.day])).toEqual([['T1', '2026-12-02']]);
  });

  it('ignores jumps too small to matter', () => {
    const a = cells([['T1', '2026-12-02', 4]]);
    const b = cells([['T1', '2026-12-02', 4]]);
    expect(together(a, b, days).both).toEqual([]);
  });

  it('has no co-occurrence when A was never unusual', () => {
    expect(coOccurrence(together([], [], days))).toBeNull();
  });
});

describe('spearman', () => {
  it('is 1 for any rising pair, −1 for opposite ones', () => {
    expect(spearman([1, 2, 3, 4, 5], [10, 20, 35, 80, 81])).toBeCloseTo(1);
    expect(spearman([1, 2, 3, 4, 5], [5, 4, 3, 2, 1])).toBeCloseTo(-1);
  });
  it('shares ranks between ties', () => {
    expect(spearman([1, 1, 2, 2, 3], [1, 1, 2, 2, 3])).toBeCloseTo(1);
  });
  it('says nothing for flat or short series', () => {
    expect(spearman([1, 1, 1, 1, 1], [1, 2, 3, 4, 5])).toBeNull();
    expect(spearman([1, 2, 3], [1, 2, 3])).toBeNull();
  });
  it('has words', () => {
    expect(strengthWord(0.8)).toBe('strongly');
    expect(strengthWord(0.5)).toBe('somewhat');
    expect(strengthWord(0.1)).toBe('hardly');
    expect(strengthWord(-0.6)).toBe('opposite');
  });
});

describe('bestLag', () => {
  const a = [5, 1, 9, 2, 7, 3, 8, 1, 6, 2, 9, 4, 1, 7];
  it('finds B following A by two buckets', () => {
    const b = [0, 0, ...a.slice(0, -2)];
    expect(bestLag(a, b)).toEqual({ lag: 2, r: expect.closeTo(1, 5) });
  });
  it('finds A following B', () => {
    const b = [...a.slice(1), 0];
    expect(bestLag(a, b)?.lag).toBe(-1);
  });
  it('says nothing when they already move together', () => {
    expect(bestLag(a, a)).toBeNull();
  });
});

describe('againstDayBefore', () => {
  it('divides each bucket by the same bucket a day earlier, leaving out those without one', () => {
    const x = [DAY + 0, DAY + 600, DAY + 1200];
    const before = { x: [0, 600], counts: [9, 0] };
    expect(againstDayBefore(x, [19, 4, 7], before)).toEqual([2, 5]);
  });
});
