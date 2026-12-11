// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it, vi } from 'vitest';
import { MAX_CACHED, RequestCache } from './request-cache';

describe('RequestCache', () => {
  it('asks once per key until it is invalidated', async () => {
    const cache = new RequestCache();
    const load = vi.fn(async () => 1);
    await cache.read('a', load);
    await cache.read('a', load);
    expect(load).toHaveBeenCalledTimes(1);
    cache.invalidate();
    expect(cache.version()).toBe(1);
    await cache.read('a', load);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('forgets a failed answer', async () => {
    const cache = new RequestCache();
    await expect(cache.read('a', () => Promise.reject(new Error('down')))).rejects.toThrow('down');
    await expect(cache.read('a', async () => 2)).resolves.toBe(2);
  });

  it('evicts the least recently used answer', async () => {
    const cache = new RequestCache();
    const load = vi.fn(async () => 0);
    for (let i = 0; i < MAX_CACHED; i++) await cache.read(`k${i}`, load);
    await cache.read('k0', load);
    await cache.read('new', load);
    load.mockClear();
    await cache.read('k0', load);
    expect(load).not.toHaveBeenCalled();
    await cache.read('k1', load);
    expect(load).toHaveBeenCalledTimes(1);
  });
});
