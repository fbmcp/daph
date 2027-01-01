// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { afterEach, describe, expect, it, vi } from 'vitest';
import { keepOnlyFor } from './browser-data';
import { forgetInvitation, INVITATION_KEY, keepInvitation, waitingInvitation } from './invitation';

const DAY = 24 * 60 * 60 * 1000;

describe('an invitation in the browser', () => {
  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  it('waits while someone signs in, for as long as it works', () => {
    vi.useFakeTimers();
    keepInvitation('secret');
    localStorage.setItem('daph.chat', 'of the user before');
    keepOnlyFor('somebody-new');
    expect(localStorage.getItem('daph.chat')).toBeNull();
    expect(waitingInvitation()).toBe('secret');
    vi.advanceTimersByTime(6 * DAY);
    expect(waitingInvitation()).toBe('secret');
    vi.advanceTimersByTime(DAY);
    expect(waitingInvitation()).toBeNull();
    expect(localStorage.getItem(INVITATION_KEY)).toBeNull();
  });

  it('is gone once it is forgotten, and nothing else passes for one', () => {
    keepInvitation('secret');
    forgetInvitation();
    expect(waitingInvitation()).toBeNull();
    for (const odd of ['{', '"secret"', '{"token":1,"at":1}', 'null']) {
      localStorage.setItem(INVITATION_KEY, odd);
      expect(waitingInvitation(), odd).toBeNull();
    }
  });
});
