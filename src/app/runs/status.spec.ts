// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { WorkItemDto } from '../api/generated/models';
import { active, duration, workState } from './status';

const work = (over: Partial<WorkItemDto>): WorkItemDto =>
  ({ status: 'pending', cancelRequested: false, resultStatus: null, ...over }) as WorkItemDto;

describe('workState', () => {
  it('names each state the way people say it', () => {
    expect(workState(work({ status: 'pending' })).label).toBe('Waiting');
    expect(workState(work({ status: 'claimed' })).label).toBe('Running');
    expect(workState(work({ status: 'claimed', cancelRequested: true })).label).toBe('Cancelling');
    expect(workState(work({ status: 'finished', resultStatus: 'succeeded' }))).toEqual({
      label: 'Succeeded',
      tone: 'ok',
    });
    expect(workState(work({ status: 'finished', resultStatus: 'partiallySucceeded' })).tone).toBe(
      'warn',
    );
    expect(workState(work({ status: 'finished', resultStatus: 'failed' })).tone).toBe('bad');
    expect(workState(work({ status: 'abandoned' })).label).toBe('Abandoned');
  });

  it('treats only waiting and running work as still changing', () => {
    expect(active(work({ status: 'pending' }))).toBe(true);
    expect(active(work({ status: 'claimed' }))).toBe(true);
    expect(active(work({ status: 'finished' }))).toBe(false);
    expect(active(work({ status: 'cancelled' }))).toBe(false);
  });
});

describe('duration', () => {
  it('reads short and long spans', () => {
    expect(duration('2026-12-01T10:00:00Z', '2026-12-01T10:00:38Z')).toBe('38 s');
    expect(duration('2026-12-01T10:00:00Z', '2026-12-01T10:04:12Z')).toBe('4 min 12 s');
    expect(duration('2026-12-01T10:00:00Z', '2026-12-01T12:05:00Z')).toBe('2 h 5 min');
    expect(duration(null, null)).toBe('—');
  });

  it('counts to now while running', () => {
    expect(duration('2026-12-01T10:00:00Z', null, Date.parse('2026-12-01T10:00:09Z'))).toBe('9 s');
  });
});
