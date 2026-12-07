// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { parseConfig } from './config';

describe('parseConfig', () => {
  it('allows mock mode only when allowMock is true', () => {
    expect(parseConfig({ mock: true }, true).mock).toBe(true);
    expect(parseConfig({ mock: false }, false).mock).toBe(false);
    expect(() => parseConfig({ mock: true }, false)).toThrow(/mock mode/i);
  });
});
