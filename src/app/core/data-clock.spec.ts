// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { SummaryTotalDto } from '../api/generated/models';
import { resolveRange as tileRange } from '../dashboards/tile-data';
import { resolveRange } from '../graphs/view';
import { dataNow, last24hName, LIVE_SLACK, newestEvent } from './data-clock';

const s = (iso: string) => Date.parse(iso) / 1000;
const row = (p: Partial<SummaryTotalDto>): SummaryTotalDto => ({
  workflow: null,
  terminal: null,
  day: null,
  matched: 1,
  runs: 1,
  firstTs: null,
  lastTs: null,
  ...p,
});

const NOW = s('2026-12-07T10:00:00Z');

describe('newestEvent', () => {
  it('takes the newest lastTs of rows with matches', () => {
    expect(
      newestEvent([
        row({ day: '2025-12-30', lastTs: '2025-12-30T23:10:00Z' }),
        row({ day: '2025-12-31', lastTs: '2025-12-31T17:45:12Z' }),
        row({ day: '2026-01-02', lastTs: '2026-01-02T08:00:00Z', matched: 0 }),
      ]),
    ).toBe(s('2025-12-31T17:45:12Z'));
  });

  it('uses the last second of the day without lastTs, and null without data', () => {
    expect(newestEvent([row({ day: '2025-12-31' })])).toBe(s('2026-01-01T00:00:00Z') - 1);
    expect(newestEvent([])).toBeNull();
    expect(newestEvent([row({ matched: 0, lastTs: '2025-01-01T00:00:00Z' })])).toBeNull();
  });
});

describe('dataNow', () => {
  it('keeps the real time while data is live, or with no data', () => {
    expect(dataNow(NOW - 30, NOW)).toBe(NOW);
    expect(dataNow(NOW - LIVE_SLACK, NOW)).toBe(NOW);
    expect(dataNow(null, NOW)).toBe(NOW);
    expect(dataNow(undefined, NOW)).toBe(NOW);
  });

  it('moves to just after the newest event of older data', () => {
    const newest = s('2025-12-31T17:45:12Z');
    expect(dataNow(newest, NOW)).toBe(newest + 1);
  });

  it('stays on the last day when the newest event is just before midnight', () => {
    const at = dataNow(s('2025-12-31T23:59:59Z'), NOW);
    expect(at).toBe(s('2026-01-01T00:00:00Z'));
    const late = dataNow(s('2025-12-31T23:59:30Z'), NOW);
    const today = tileRange({ range: 'today' }, late);
    expect(today.from).toBe(s('2025-12-31T00:00:00Z'));
    expect(today.to).toBeGreaterThan(today.from);
  });
});

describe('ranges counted back from 2025 data', () => {
  const at = dataNow(s('2025-12-31T17:45:12Z'), NOW);

  it("Explore's presets end at the newest data", () => {
    expect(resolveRange(undefined, undefined, '30d', at)).toEqual({
      from: s('2025-12-02T00:00:00Z'),
      to: s('2026-01-01T00:00:00Z'),
    });
    expect(resolveRange(undefined, undefined, '24h', at)).toEqual({ from: at - 86_400, to: at });
  });

  it("a tile's last 7 days are the 7 days up to the newest data", () => {
    const r = tileRange({ range: 'last_7d' }, at);
    expect(r.from).toBe(s('2025-12-25T00:00:00Z'));
    expect(r.to).toBe(at);
  });

  it('names the window by its end day', () => {
    expect(last24hName(NOW, NOW)).toBe('the last 24 hours');
    expect(last24hName(at, NOW)).toMatch(/^the 24 hours up to .*2025$/);
  });
});
