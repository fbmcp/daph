// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { UsageEventInput } from '../api/generated/models';

/** Where the user is: a screen of the portal and the part of it that is open. */
export interface Place {
  page: string;
  /** A tab, view or settings section. Empty when the page has none. */
  section: string;
}

export interface UsageAction {
  /** What was done, such as `explore.workflow`. */
  name: string;
  /** What it was done to (a workflow, rule or dashboard id). Never free text the user typed. */
  target?: string;
}

/** The longest target fbmcp-c accepts. */
const MAX_TARGET = 128;

/** Pages that live under Settings but are still reported as pages of their own, as before they moved there. */
const OWN_PAGES = new Set(['runs', 'usage']);

/**
 * The part of a URL before `?` and `#`, split into path segments, plus its query. Never sent anywhere as is.
 * `/settings/runs/x` reads as `/runs/x`, so usage reports keep one name per page.
 */
function parse(url: string): { segments: string[]; query: URLSearchParams } {
  const [path, rest = ''] = url.split('#')[0]!.split('?', 2) as [string, string?];
  const segments = path.split('/').filter(Boolean);
  return {
    segments:
      segments[0] === 'settings' && OWN_PAGES.has(segments[1] ?? '') ? segments.slice(1) : segments,
    query: new URLSearchParams(rest),
  };
}

/** The page and section of a URL. Only these two words leave the browser for a view, never the URL itself. */
export function placeOf(url: string): Place {
  const { segments, query } = parse(url);
  const [first = 'overview', second = ''] = segments;
  switch (first) {
    case 'explore':
    case 'graphs': {
      const view = query.get('view');
      const tab = query.get('tab');
      const rule = query.get('rule') ?? undefined;
      const flows =
        view === 'flows' ||
        view === 'transactions' ||
        (view !== 'events' && (tab === 'rules' || (tab === 'rows' && !!rule)));
      if (flows) return { page: 'explore', section: 'flows' };
      if (tab === 'categories') return { page: 'explore', section: 'events-categories' };
      if (tab === 'rows') return { page: 'explore', section: 'events-lines' };
      return { page: 'explore', section: 'events' };
    }
    case 'runs':
      return { page: 'runs', section: second ? 'detail' : '' };
    case 'dashboards':
    case 'ai':
      return { page: 'dashboards', section: '' };
    case 'settings':
      return { page: 'settings', section: slug(second || 'workflows') };
    case 'overview':
    case 'license':
    case 'usage':
      return { page: first, section: '' };
    default:
      return { page: 'other', section: '' };
  }
}

/** A lowercase word that fbmcp-c accepts as a page or section. */
function slug(s: string): string {
  const w = s.toLowerCase().replace(/[^a-z0-9-]/g, '');
  return /^[a-z]/.test(w) ? w.slice(0, 32) : 'other';
}

/** URL parameters of Explore whose change is something the user did, and the action each one is. */
const EXPLORE_PARAMS: Record<string, string> = {
  wf: 'explore.workflow',
  rule: 'explore.rule',
  cat: 'explore.category',
  view: 'explore.view',
  tab: 'explore.tab',
  range: 'explore.range',
  row: 'explore.row',
  t: 'explore.source',
  outcome: 'explore.outcome',
  measure: 'explore.measure',
  scale: 'explore.scale',
  layout: 'explore.layout',
  q: 'explore.search',
};

/** Parameters whose value is text the user typed: the action is recorded, the text never. */
const FREE_TEXT = new Set(['q']);

function clean(target: string): string {
  // eslint-disable-next-line no-control-regex
  return target.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, MAX_TARGET);
}

/**
 * What the user did by getting from one URL to the next: opening a run, a dashboard or a workflow, or changing what
 * Explore shows. Plain navigation between pages is not an action: the time on each page says it.
 */
export function actionsBetween(prev: string | null, next: string): UsageAction[] {
  const to = parse(next);
  const from = prev === null ? null : parse(prev);
  const [page = '', second = '', third = ''] = to.segments;
  const samePage = from !== null && from.segments.join('/') === to.segments.join('/');

  if (!samePage && !(from && from.segments[0] === page && page === 'explore')) {
    if (page === 'runs' && second) return [{ name: 'run.opened', target: clean(second) }];
    if (page === 'dashboards' && second) {
      return [{ name: 'dashboard.opened', target: clean(second) }];
    }
    if (page === 'settings' && second === 'workflows' && third) {
      return [{ name: 'workflow.opened', target: clean(third) }];
    }
    return [];
  }
  if (page !== 'explore' || from === null) return [];

  const out: UsageAction[] = [];
  for (const [param, name] of Object.entries(EXPLORE_PARAMS)) {
    const was = from.query.get(param);
    const now = to.query.get(param);
    if (now && now !== was) {
      out.push(FREE_TEXT.has(param) ? { name } : { name, target: clean(now) });
    }
  }
  const customRange =
    (to.query.get('from') !== from.query.get('from') ||
      to.query.get('to') !== from.query.get('to')) &&
    to.query.get('from') &&
    to.query.get('to');
  if (customRange) out.push({ name: 'explore.range', target: 'custom' });
  return out;
}

/** Seconds of active time per place, and actions, until the next flush. Pure: the tracker feeds it. */
export class UsageBuffer {
  private readonly seconds = new Map<string, { place: Place; seconds: number }>();
  private actions: { at: number; place: Place; action: UsageAction }[] = [];

  get empty(): boolean {
    return this.seconds.size === 0 && this.actions.length === 0;
  }

  addTime(place: Place, seconds: number): void {
    if (seconds <= 0) return;
    const key = `${place.page}\u0000${place.section}`;
    const entry = this.seconds.get(key);
    if (entry) entry.seconds += seconds;
    else this.seconds.set(key, { place, seconds });
  }

  addAction(place: Place, action: UsageAction, now: number): void {
    // A page that fires the same action in a loop must not flood fbmcp-c.
    if (this.actions.length >= 200) return;
    this.actions.push({ at: now, place, action });
  }

  /** Everything gathered, as events, and empties the buffer. */
  drain(now: number): UsageEventInput[] {
    const events: UsageEventInput[] = [];
    for (const { place, seconds } of this.seconds.values()) {
      // fbmcp-c refuses more than an hour in one event.
      for (let left = Math.round(seconds); left > 0; left -= 3600) {
        events.push({
          time: new Date(now).toISOString(),
          kind: 'view',
          page: place.page,
          section: place.section || null,
          name: null,
          target: null,
          seconds: Math.min(left, 3600),
        });
      }
    }
    for (const { at, place, action } of this.actions) {
      events.push({
        time: new Date(at).toISOString(),
        kind: 'action',
        page: place.page,
        section: place.section || null,
        name: action.name,
        target: action.target ?? null,
        seconds: null,
      });
    }
    this.seconds.clear();
    this.actions = [];
    return events;
  }
}

/** Active time between two ticks, in seconds: all of it when the user acted within `idleAfter`, else none. */
export function activeSeconds(
  tickSeconds: number,
  now: number,
  lastActivity: number,
  visible: boolean,
  idleAfter = 60,
): number {
  if (!visible) return 0;
  return now - lastActivity <= idleAfter * 1000 ? tickSeconds : 0;
}
