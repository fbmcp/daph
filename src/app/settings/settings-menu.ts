// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// Which settings pages exist for whom: the settings page's menu and the command bar both list these.

import { cap, Words } from '../core/words';

/** One link of the settings menu. */
export interface SettingsLink {
  path: string;
  label: string;
}

/** A titled group of links. */
export interface SettingsGroup {
  title: string;
  links: SettingsLink[];
}

/** What each role may see decides which links exist. */
export interface SettingsAccess {
  sandbox: boolean;
  admin: boolean;
  ai: boolean;
  incidents?: boolean;
  /** Operators and admins. */
  operator: boolean;
  /** A portal for own houses: how data gets in is only for those who look after it. */
  ownHouses: boolean;
  /** The users are strangers to each other: everything about the installation is for its operators. */
  separateUsers?: boolean;
}

/** The menu: related pages under one title. A group with no link left for this user is not listed. */
export function settingsGroups(a: SettingsAccess, words: Words): SettingsGroup[] {
  const appearance = { path: 'appearance', label: 'Appearance' };
  if (a.separateUsers && !a.operator) return [{ title: 'My settings', links: [appearance] }];
  const data = [
    { path: 'workflows', label: cap(words.workflows) },
    { path: 'groups', label: 'Groups' },
    { path: 'runs', label: cap(words.runs) },
    ...(a.operator ? [{ path: 'hygiene', label: 'Data hygiene' }] : []),
    ...(a.sandbox ? [{ path: 'sandbox', label: cap(words.sandbox) }] : []),
  ];
  const detection = [
    { path: 'detection', label: 'Attention and limits' },
    ...(a.operator ? [{ path: 'alerting', label: 'Alerting & notifications' }] : []),
    ...(a.incidents && a.admin ? [{ path: 'incidents', label: 'Incident management' }] : []),
  ];
  const reports = [{ path: 'reports', label: 'Automatic reports' }];
  const fleet = [
    { path: 'agents', label: cap(words.agents) },
    { path: 'licenses', label: 'Licenses' },
    ...(a.admin ? [{ path: 'headless', label: 'Headless access' }] : []),
  ];
  const assistant = a.ai
    ? [
        { path: 'ai-model', label: 'AI model' },
        { path: 'ai-prompts', label: 'AI prompts' },
      ]
    : [];
  const oversight = [
    { path: 'activity', label: 'Activity' },
    ...(a.admin
      ? [
          { path: 'audit', label: 'Audit trail' },
          { path: 'usage', label: 'Usage' },
        ]
      : []),
  ];
  const groups: SettingsGroup[] = a.ownHouses
    ? [
        { title: 'My settings', links: [appearance] },
        {
          title: 'Administration',
          links: a.operator
            ? [...data, ...fleet, ...reports, ...assistant, ...detection, ...oversight]
            : [],
        },
      ]
    : [
        { title: 'Data', links: data },
        { title: 'Detection', links: detection },
        { title: 'Reports', links: reports },
        { title: 'Fleet', links: fleet },
        { title: 'Assistant', links: assistant },
        { title: 'Oversight', links: oversight },
        { title: 'Personal', links: [appearance] },
      ];
  return groups.filter((g) => g.links.length > 0);
}
