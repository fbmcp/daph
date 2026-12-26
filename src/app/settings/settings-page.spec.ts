// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { wordsOf } from '../core/words';
import { SettingsAccess, settingsGroups } from './settings-menu';

const menu = (a: Partial<SettingsAccess>) =>
  settingsGroups(
    { sandbox: false, admin: false, ai: false, operator: false, ownHouses: false, ...a },
    wordsOf(!!a.ownHouses),
  );
const titles = (a: Partial<SettingsAccess>) => menu(a).map((g) => g.title);
const paths = (a: Partial<SettingsAccess>) => menu(a).flatMap((g) => g.links.map((l) => l.path));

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

  it('shows an owner only their own settings', () => {
    expect(menu({ ownHouses: true })).toEqual([
      { title: 'My settings', links: [{ path: 'appearance', label: 'Appearance' }] },
    ]);
  });

  it('gives those who look after an owners’ portal every page, without technical names', () => {
    const all = { sandbox: true, admin: true, ai: true, operator: true, incidents: true };
    const own = { ...all, ownHouses: true };
    expect(titles(own)).toEqual(['My settings', 'Administration']);
    expect([...paths(own)].sort()).toEqual([...paths(all)].sort());
    const labels = menu(own).flatMap((g) => g.links.map((l) => l.label));
    expect(labels).toEqual(expect.arrayContaining(['Data sources', 'Updates', 'Connections']));
    expect(labels.join()).not.toMatch(/workflow|agent|\brun/i);
  });
});
