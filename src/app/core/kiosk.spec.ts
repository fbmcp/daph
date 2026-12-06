// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { isKiosk, kioskParams, MIN_ROTATE_SECONDS, nextDashboard, rotateSeconds } from './kiosk';

describe('isKiosk', () => {
  it('accepts the usual spellings', () => {
    for (const v of ['1', 'true', 'TRUE', 'on', '']) expect(isKiosk(v)).toBe(true);
  });
  it('is off when absent or anything else', () => {
    for (const v of [undefined, null, false, '0', 'no', 'off']) expect(isKiosk(v)).toBe(false);
  });
});

describe('rotateSeconds', () => {
  it('is 0 for no or bad values', () => {
    for (const v of [undefined, null, '', 'x', '0', '-5']) expect(rotateSeconds(v)).toBe(0);
  });
  it('never goes below the minimum', () => {
    expect(rotateSeconds('2')).toBe(MIN_ROTATE_SECONDS);
    expect(rotateSeconds('60')).toBe(60);
  });
});

describe('nextDashboard', () => {
  it('wraps around the list', () => {
    expect(nextDashboard(['a', 'b', 'c'], 'a')).toBe('b');
    expect(nextDashboard(['a', 'b', 'c'], 'c')).toBe('a');
  });
  it('starts at the first when the current one is unknown', () => {
    expect(nextDashboard(['a', 'b'], 'zzz')).toBe('a');
    expect(nextDashboard(['a', 'b'], null)).toBe('a');
  });
  it('is null for an empty list', () => {
    expect(nextDashboard([], 'a')).toBeNull();
  });
});

describe('kioskParams', () => {
  it('adds rotate only when asked', () => {
    expect(kioskParams()).toEqual({ kiosk: '1' });
    expect(kioskParams(30)).toEqual({ kiosk: '1', rotate: '30' });
  });
});
