// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { SummaryTotalDto } from '../api/generated/models';
import { mergeTotals } from './totals';

function t(
  terminal: string,
  day: string | null,
  matched: number,
  firstTs: string | null = null,
  lastTs: string | null = null,
): SummaryTotalDto {
  return { workflow: null, terminal, day, matched, runs: 1, firstTs, lastTs };
}

describe('mergeTotals', () => {
  it('adds up the same terminal and day across workflows', () => {
    const out = mergeTotals([
      [
        t('T1', '2026-12-01', 5, '2026-12-01T03:00:00Z', '2026-12-01T05:00:00Z'),
        t('T2', '2026-12-01', 1),
      ],
      [t('T1', '2026-12-01', 7, '2026-12-01T01:00:00Z', '2026-12-01T04:00:00Z')],
    ]);
    expect(out).toEqual([
      {
        workflow: null,
        terminal: 'T1',
        day: '2026-12-01',
        matched: 12,
        runs: 2,
        firstTs: '2026-12-01T01:00:00Z',
        lastTs: '2026-12-01T05:00:00Z',
      },
      { ...t('T2', '2026-12-01', 1) },
    ]);
  });

  it('keeps workflows apart when the rows name them', () => {
    const a = { ...t('T1', null, 3), workflow: 'a' };
    const b = { ...t('T1', null, 4), workflow: 'b' };
    expect(mergeTotals([[a], [b]]).map((r) => [r.workflow, r.matched])).toEqual([
      ['a', 3],
      ['b', 4],
    ]);
  });

  it('turns string numbers into numbers', () => {
    const r = { ...t('T1', null, 0), matched: '9', runs: '2' } as SummaryTotalDto;
    expect(mergeTotals([[r]])[0]).toMatchObject({ matched: 9, runs: 2 });
  });
});
