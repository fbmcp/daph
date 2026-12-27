// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { parseConfig } from './config';

describe('parseConfig', () => {
  it('trims trailing slashes and fills the defaults', () => {
    const c = parseConfig({
      apiUrl: 'https://api.example.com/',
      assistUrl: '',
      authApiUrl: 'https://auth.example.com/',
      crudUrl: 'https://houses.example.com//',
      mcpUrl: 'https://mcp.example.com/',
      auth: { authority: 'https://kc', clientId: '' },
    });
    expect(c.apiUrl).toBe('https://api.example.com');
    expect(c.authApiUrl).toBe('https://auth.example.com');
    expect(c.crudUrl).toBe('https://houses.example.com');
    expect(c.mcpUrl).toBe('https://mcp.example.com');
    expect(parseConfig({}).crudUrl).toBe('');
    expect(parseConfig({}).mcpUrl).toBe('');
    expect(c.auth.authority).toBe('https://kc');
    expect(c.separateUsers).toBe(false);
    expect(parseConfig({ separateUsers: true }).separateUsers).toBe(true);
    expect(parseConfig({}).auth.clientId).toBe('fbmcp-portal');
  });

  it('has no mock mode: an old config.json with mock is read as a normal one', () => {
    const c = parseConfig({ mock: true } as never);
    expect('mock' in c).toBe(false);
  });
});
