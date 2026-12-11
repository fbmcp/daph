// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { Agent } from '../data/models/fleet';
import {
  agentSignals,
  attention,
  AttentionItem,
  resolveThresholds,
  thresholdsOf,
} from './attention';
import { DEFAULT_DETECTION, DETECTION_FIELDS, detectionOf, thresholdsIn } from './detection';

describe('detectionOf', () => {
  it('puts the given numbers on the defaults and ignores the rest', () => {
    const d = detectionOf({ eventsRatio: 3, baselineDays: 'x', unknown: 1, failMin: NaN });
    expect(d.eventsRatio).toBe(3);
    expect(d.baselineDays).toBe(DEFAULT_DETECTION.baselineDays);
    expect(d.failMin).toBe(DEFAULT_DETECTION.failMin);
  });
  it('has a field on the Detection page for every setting, once', () => {
    const keys = DETECTION_FIELDS.map((f) => f.key).sort();
    expect(keys).toEqual(Object.keys(DEFAULT_DETECTION).sort());
  });
  it('keeps every default inside its range', () => {
    for (const f of DETECTION_FIELDS) {
      const v = DEFAULT_DETECTION[f.key];
      expect(v, f.key).toBeGreaterThanOrEqual(f.min);
      expect(v, f.key).toBeLessThanOrEqual(f.max);
    }
  });
});

describe('the layers of thresholds', () => {
  it('goes defaults, portal-wide, workflow, component', () => {
    const portal = thresholdsIn(detectionOf({ eventsRatio: 5, failMin: 7, slowMin: 9 }));
    const t = resolveThresholds({ failMin: 3 }, { slowMin: 1 }, portal);
    expect(t.eventsRatio).toBe(5);
    expect(t.failMin).toBe(3);
    expect(t.slowMin).toBe(1);
    expect(t.terminalRatio).toBe(thresholdsOf(null).terminalRatio);
  });
});

describe('what the settings change in the signals', () => {
  const agent = (lastSeenAt: string): Agent =>
    ({ id: 'a', online: true, disabled: false, lastSeenAt, workflows: [] }) as unknown as Agent;
  const now = Date.parse('2026-12-12T12:00:00Z') / 1000;

  it('marks an agent offline after the configured time', () => {
    const seen = agent('2026-12-12T11:50:00Z');
    expect(agentSignals([seen], now, 15 * 60)).toEqual([]);
    expect(agentSignals([seen], now, 5 * 60)).toHaveLength(1);
  });
  it('lists at most the configured number of items', () => {
    const item = (score: number): AttentionItem => ({
      kind: 'events',
      text: `t${score}`,
      short: '',
      why: '',
      score,
    });
    const parts = [[item(1), item(2), item(3), item(4)]];
    expect(attention(parts, 2).map((i) => i.score)).toEqual([4, 3]);
    expect(attention(parts)).toHaveLength(4);
  });
});
