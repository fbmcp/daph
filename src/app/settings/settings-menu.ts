// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The pages of the two areas with a menu. The settings page's menu and the command bar both list these.

import { cap, Words } from '../core/words';

export type SettingsArea = 'settings' | 'administration';

/** One link of the menu. */
export interface SettingsLink {
  path: string;
  label: string;
}

/** A titled group of links. */
export interface SettingsGroup {
  title: string;
  links: SettingsLink[];
}

/**
 * The user's own settings. `shared`: in this portal users own houses and can let others in. `opens`: whether the user may
 * open a page.
 */
export const mySettings = (shared: boolean, opens: (path: string) => boolean): SettingsLink[] =>
  [
    { path: 'account', label: 'Profile and security' },
    ...(shared
      ? [
          { path: 'people', label: 'People and access' },
          { path: 'support', label: 'Help from support' },
          { path: 'support-desk', label: 'Support desk' },
        ]
      : []),
    { path: 'privacy', label: 'Privacy and data' },
    { path: 'appearance', label: 'Appearance' },
  ].filter((l) => opens('/settings/' + l.path));

/** What this installation has, and which pages the user may open. */
export interface AdministrationAccess {
  opens(path: string): boolean;
  sandbox: boolean;
  ai: boolean;
  /** Guests' reviews and messages arrive here. */
  guests: boolean;
  incidents: boolean;
  /** Users have accounts of their own, with emails (fbmcp-accounts). */
  accounts: boolean;
}

/** The administration area: related pages under one title. A group with no link left for this user is not listed. */
export function administrationGroups(a: AdministrationAccess, words: Words): SettingsGroup[] {
  const groups: SettingsGroup[] = [
    {
      title: 'Data',
      links: [
        { path: 'workflows', label: cap(words.workflows) },
        { path: 'groups', label: 'Groups' },
        { path: 'hygiene', label: 'Data retention' },
        ...(a.sandbox ? [{ path: 'sandbox', label: cap(words.sandbox) }] : []),
      ],
    },
    {
      title: 'Detection',
      links: [
        { path: 'detection', label: 'Attention and limits' },
        { path: 'alerting', label: 'Alerting & notifications' },
        ...(a.incidents ? [{ path: 'incidents', label: 'Incident management' }] : []),
      ],
    },
    { title: 'Reports', links: [{ path: 'reports', label: 'Automatic reports' }] },
    {
      title: 'Fleet',
      links: [
        { path: 'agents', label: cap(words.agents) },
        { path: 'licenses', label: 'Licenses' },
        { path: 'headless', label: 'Headless access' },
      ],
    },
    {
      title: 'Users',
      links: a.accounts
        ? [
            { path: 'recoveries', label: 'Lost second steps' },
            { path: 'departures', label: 'Deleted accounts' },
          ]
        : [],
    },
    {
      title: 'AI',
      links: [
        ...(a.ai
          ? [
              { path: 'ai-model', label: 'AI model' },
              { path: 'ai-prompts', label: 'AI prompts' },
            ]
          : []),
        ...(a.guests ? [{ path: 'guest-ai', label: 'AI for guests' }] : []),
      ],
    },
    {
      title: 'Oversight',
      links: [
        { path: 'activity', label: 'Activity' },
        { path: 'audit', label: 'Audit trail' },
        { path: 'usage', label: 'Usage' },
      ],
    },
  ];
  return groups
    .map((g) => ({ ...g, links: g.links.filter((l) => a.opens('/administration/' + l.path)) }))
    .filter((g) => g.links.length > 0);
}
