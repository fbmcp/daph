// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { fillDays } from './usage-days';

describe('fillDays', () => {
  const to = Date.parse('2026-12-07T13:00:00Z');

  it('gives every day of the range a slot, with 0 for the days fbmcp-c left out', () => {
    const days = fillDays([{ day: '2026-12-07', seconds: '1140', users: 1 }], 7, to);
    expect(days.map((d) => d.day)).toEqual([
      '2026-12-01',
      '2026-12-02',
      '2026-12-03',
      '2026-12-04',
      '2026-12-05',
      '2026-12-06',
      '2026-12-07',
    ]);
    expect(days.map((d) => d.seconds)).toEqual([0, 0, 0, 0, 0, 0, 1140]);
    expect(days[6].users).toBe(1);
  });

  it('keeps the numbers of days it was given', () => {
    const days = fillDays(
      [
        { day: '2026-12-05', seconds: 60, users: 2 },
        { day: '2026-12-06', seconds: 30, users: 1 },
      ],
      3,
      to,
    );
    expect(days).toEqual([
      { day: '2026-12-05', seconds: 60, users: 2 },
      { day: '2026-12-06', seconds: 30, users: 1 },
      { day: '2026-12-07', seconds: 0, users: 0 },
    ]);
  });
});
