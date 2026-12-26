// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, InjectionToken } from '@angular/core';
import { ownHousesPortal, PORTAL_CONFIG } from './config';

/** What this platform calls the parts of the portal, in the middle of a sentence. `cap` starts one with them. */
export interface Words {
  workspace: string;
  workspaces: string;
  workflow: string;
  workflows: string;
  run: string;
  runs: string;
  agent: string;
  agents: string;
  /** The button and the page that bring in new data. */
  addSource: string;
  sandbox: string;
}

const DATA: Words = {
  workspace: 'workspace',
  workspaces: 'workspaces',
  workflow: 'workflow',
  workflows: 'workflows',
  run: 'run',
  runs: 'runs',
  agent: 'agent',
  agents: 'agents',
  addSource: 'Set up data ingestion',
  sandbox: 'sandbox',
};

/** For people who own houses. */
const HOUSES: Words = {
  workspace: 'market',
  workspaces: 'markets',
  workflow: 'data source',
  workflows: 'data sources',
  run: 'update',
  runs: 'updates',
  agent: 'connection',
  agents: 'connections',
  addSource: 'Add a data source',
  sandbox: 'test area',
};

export const wordsOf = (ownHouses: boolean): Words => (ownHouses ? HOUSES : DATA);

export const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

export const WORDS = new InjectionToken<Words>('WORDS', {
  providedIn: 'root',
  factory: () => {
    const config = inject(PORTAL_CONFIG, { optional: true });
    return wordsOf(!!config && ownHousesPortal(config));
  },
});
