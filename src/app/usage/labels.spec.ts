// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { actionLabel, duration, placeLabel } from './labels';

describe('duration', () => {
  it('reads as seconds, minutes, or hours and minutes', () => {
    expect(duration(0)).toBe('0s');
    expect(duration(40)).toBe('40s');
    expect(duration(60)).toBe('1m');
    expect(duration(754)).toBe('13m');
    expect(duration(3900)).toBe('1h 05m');
    expect(duration(36000)).toBe('10h 00m');
    expect(duration(-5)).toBe('0s');
  });
});

describe('labels', () => {
  it('names places and actions, and falls back to the raw word', () => {
    expect(placeLabel('explore', 'flows')).toBe('Explore › Flows');
    expect(placeLabel('overview', '')).toBe('Overview');
    expect(placeLabel('newpage', 'x')).toBe('newpage › x');
    expect(actionLabel('ai.asked')).toBe('Asked the assistant');
    expect(actionLabel('something.new')).toBe('something.new');
  });
});
