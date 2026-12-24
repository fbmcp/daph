// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { settingsGroups } from './settings-page';

const titles = (a: Parameters<typeof settingsGroups>[0]) => settingsGroups(a).map((g) => g.title);
const paths = (a: Parameters<typeof settingsGroups>[0]) =>
  settingsGroups(a).flatMap((g) => g.links.map((l) => l.path));

describe('settingsGroups', () => {
  it('groups the pages and leaves out what a plain user may not use', () => {
    const plain = { sandbox: false, admin: false, ai: false };
    expect(titles(plain)).toEqual([
      'Data',
      'Detection',
      'Reports',
      'Fleet',
      'Oversight',
      'Personal',
    ]);
    expect(paths(plain)).not.toContain('audit');
    expect(paths(plain)).not.toContain('sandbox');
    expect(paths(plain)).toContain('detection');
  });
  it('shows everything to an admin with the assistant on', () => {
    const all = { sandbox: true, admin: true, ai: true };
    expect(titles(all)).toContain('Assistant');
    expect(paths(all)).toEqual(
      expect.arrayContaining(['audit', 'usage', 'sandbox', 'ai-model', 'ai-prompts']),
    );
  });
  it('lists each page once', () => {
    const p = paths({ sandbox: true, admin: true, ai: true });
    expect(new Set(p).size).toBe(p.length);
  });
});
