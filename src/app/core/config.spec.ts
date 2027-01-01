// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { guestMessages, parseConfig } from './config';

describe('parseConfig', () => {
  it('trims trailing slashes and fills the defaults', () => {
    const c = parseConfig({
      crudUrl: '/gateway/houses/',
      mcpUrl: 'https://mcp.example.com/',
      signInUrl: 'https://kc/realms/fbmcp/',
    });
    expect(c.apiUrl).toBe('/gateway/core');
    expect(c.authApiUrl).toBe('/gateway/auth');
    expect(c.crudUrl).toBe('/gateway/houses');
    expect(c.mcpUrl).toBe('https://mcp.example.com');
    expect(parseConfig({}).crudUrl).toBe('');
    expect(parseConfig({}).mcpUrl).toBe('');
    expect(c.signInUrl).toBe('https://kc/realms/fbmcp');
    expect(c.publicApiUrl).toBe('');
    expect(c.separateUsers).toBe(false);
    expect(parseConfig({ separateUsers: true }).separateUsers).toBe(true);
    const both = { crudUrl: '/gateway/houses', messagesUrl: '/gateway/messages/' };
    expect(parseConfig(both).messagesUrl).toBe('/gateway/messages');
    expect(guestMessages(parseConfig(both))).toBe(true);
    expect(guestMessages(parseConfig({ ...both, crudUrl: '' }))).toBe(false);
    expect(guestMessages(parseConfig({ crudUrl: '/gateway/houses' }))).toBe(false);
  });

  it('takes no service that is not behind the gateway', () => {
    for (const crudUrl of [
      'https://houses.example.com',
      '//houses.example.com',
      '/houses',
      '/gateway/../x',
    ])
      expect(() => parseConfig({ crudUrl })).toThrow('not a path of the gateway');
  });

  it('has no mock mode: an old config.json with mock is read as a normal one', () => {
    const c = parseConfig({ mock: true } as never);
    expect('mock' in c).toBe(false);
  });
});
