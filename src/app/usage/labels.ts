// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

/** "1h 05m", "12m", "40s": a duration in seconds as people read it. */
export function duration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  if (s < 60) return `${s}s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m`;
  return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}

const PAGES: Record<string, string> = {
  overview: 'Overview',
  explore: 'Explore',
  dashboards: 'Dashboards',
  runs: 'Runs',
  settings: 'Settings',
  administration: 'Administration',
  license: 'License',
  other: 'Other',
};

const SECTIONS: Record<string, string> = {
  events: 'Events',
  'events-categories': 'Events: categories',
  'events-lines': 'Events: records',
  flows: 'Rules',
  detail: 'One run',
  workflows: 'Workflows',
  agents: 'Agents',
  licenses: 'Licenses',
  'ai-model': 'AI model',
  'guest-ai': 'AI for guests',
  usage: 'Usage',
  account: 'Profile and security',
  appearance: 'Appearance',
};

export function pageLabel(page: string): string {
  return PAGES[page] ?? page;
}

/** "Explore › Rules", or "Overview" when the page has no section. */
export function placeLabel(page: string, section: string): string {
  return section ? `${pageLabel(page)} › ${SECTIONS[section] ?? section}` : pageLabel(page);
}

const ACTIONS: Record<string, string> = {
  'explore.workflow': 'Picked a workflow in Explore',
  'explore.rule': 'Opened a rule',
  'explore.category': 'Picked a category',
  'explore.view': 'Switched between events and rules',
  'explore.tab': 'Switched Explore tab',
  'explore.range': 'Changed the time range',
  'explore.row': 'Opened a record',
  'explore.source': 'Picked a source',
  'explore.outcome': 'Picked an outcome',
  'explore.measure': 'Changed the measure',
  'explore.scale': 'Changed the chart scale',
  'explore.layout': 'Changed the chart layout',
  'explore.search': 'Searched records',
  'run.opened': 'Opened a run',
  'dashboard.opened': 'Opened a dashboard',
  'workflow.opened': 'Opened a workflow',
  'ai.asked': 'Asked the assistant',
};

export function actionLabel(name: string): string {
  return ACTIONS[name] ?? name;
}
