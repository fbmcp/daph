// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { actionsBetween, activeSeconds, placeOf, UsageBuffer } from './usage-model';

describe('placeOf', () => {
  it('names the page and section, never the URL', () => {
    expect(placeOf('/overview')).toEqual({ page: 'overview', section: '' });
    expect(placeOf('/explore?wf=payments&t=T-013')).toEqual({ page: 'explore', section: 'events' });
    expect(placeOf('/explore?view=flows&rule=payments:settle')).toEqual({
      page: 'explore',
      section: 'flows',
    });
    expect(placeOf('/explore?tab=categories')).toEqual({
      page: 'explore',
      section: 'events-categories',
    });
    expect(placeOf('/explore?tab=rows')).toEqual({ page: 'explore', section: 'events-lines' });
    expect(placeOf('/explore?tab=rows&rule=a:b')).toEqual({ page: 'explore', section: 'flows' });
    expect(placeOf('/runs/abc-123')).toEqual({ page: 'runs', section: 'detail' });
    expect(placeOf('/settings/runs/abc-123')).toEqual({ page: 'runs', section: 'detail' });
    expect(placeOf('/settings/sandbox')).toEqual({ page: 'settings', section: 'sandbox' });
    expect(placeOf('/settings/usage')).toEqual({ page: 'usage', section: '' });
    expect(placeOf('/dashboards/9f1c')).toEqual({ page: 'dashboards', section: '' });
    expect(placeOf('/settings/agents')).toEqual({ page: 'settings', section: 'agents' });
    expect(placeOf('/settings/workflows/pay-1')).toEqual({
      page: 'settings',
      section: 'workflows',
    });
    expect(placeOf('/settings')).toEqual({ page: 'settings', section: 'workflows' });
    expect(placeOf('/usage#x')).toEqual({ page: 'usage', section: '' });
    expect(placeOf('/nonsense/1')).toEqual({ page: 'other', section: '' });
  });
});

describe('actionsBetween', () => {
  it('records opening a run, a dashboard or a workflow', () => {
    expect(actionsBetween('/runs', '/runs/w-1')).toEqual([{ name: 'run.opened', target: 'w-1' }]);
    expect(actionsBetween('/settings/runs', '/settings/runs/w-1')).toEqual([
      { name: 'run.opened', target: 'w-1' },
    ]);
    expect(actionsBetween(null, '/dashboards/d1')).toEqual([
      { name: 'dashboard.opened', target: 'd1' },
    ]);
    expect(actionsBetween('/settings/workflows', '/settings/workflows/pay')).toEqual([
      { name: 'workflow.opened', target: 'pay' },
    ]);
    expect(actionsBetween('/overview', '/runs')).toEqual([]);
  });

  it('records what changed in Explore, not what stayed', () => {
    expect(actionsBetween('/explore?wf=a', '/explore?wf=a&rule=a:x&view=flows')).toEqual([
      { name: 'explore.rule', target: 'a:x' },
      { name: 'explore.view', target: 'flows' },
    ]);
    expect(actionsBetween('/explore?wf=a', '/explore?wf=b')).toEqual([
      { name: 'explore.workflow', target: 'b' },
    ]);
    expect(actionsBetween('/explore?wf=a', '/explore')).toEqual([]);
  });

  it('never records what the user typed', () => {
    expect(actionsBetween('/explore', '/explore?q=card%204111')).toEqual([
      { name: 'explore.search' },
    ]);
  });

  it('records a picked range as custom, and presets by name', () => {
    expect(
      actionsBetween('/explore', '/explore?from=2026-12-01T00:00:00Z&to=2026-12-02T00:00:00Z'),
    ).toEqual([{ name: 'explore.range', target: 'custom' }]);
    expect(actionsBetween('/explore', '/explore?range=7d')).toEqual([
      { name: 'explore.range', target: '7d' },
    ]);
  });

  it('is quiet on first load of Explore and on other pages', () => {
    expect(actionsBetween(null, '/explore?wf=a')).toEqual([]);
    expect(actionsBetween('/runs', '/runs?x=1')).toEqual([]);
  });

  it('cuts a long target to what fbmcp-c accepts', () => {
    const a = actionsBetween('/explore', '/explore?wf=' + 'x'.repeat(300));
    expect(a[0]!.target).toHaveLength(128);
  });
});

describe('UsageBuffer', () => {
  const now = Date.parse('2026-12-07T10:00:00Z');

  it('adds time per place and drains it as view events', () => {
    const b = new UsageBuffer();
    b.addTime({ page: 'explore', section: 'flows' }, 5);
    b.addTime({ page: 'explore', section: 'flows' }, 5);
    b.addTime({ page: 'runs', section: '' }, 5);
    expect(b.empty).toBe(false);
    const events = b.drain(now);
    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({
      kind: 'view',
      page: 'explore',
      section: 'flows',
      seconds: 10,
    });
    expect(events[1]).toMatchObject({ kind: 'view', page: 'runs', section: null, seconds: 5 });
    expect(b.empty).toBe(true);
  });

  it('splits more than an hour into events fbmcp-c accepts', () => {
    const b = new UsageBuffer();
    b.addTime({ page: 'runs', section: '' }, 7300);
    expect(b.drain(now).map((e) => e.seconds)).toEqual([3600, 3600, 100]);
  });

  it('keeps actions with the place and time they happened', () => {
    const b = new UsageBuffer();
    b.addAction(
      { page: 'explore', section: 'events' },
      { name: 'explore.workflow', target: 'a' },
      now - 2000,
    );
    expect(b.drain(now)).toEqual([
      {
        time: new Date(now - 2000).toISOString(),
        kind: 'action',
        page: 'explore',
        section: 'events',
        name: 'explore.workflow',
        target: 'a',
        seconds: null,
      },
    ]);
  });

  it('ignores zero time and caps actions', () => {
    const b = new UsageBuffer();
    b.addTime({ page: 'runs', section: '' }, 0);
    expect(b.empty).toBe(true);
    for (let i = 0; i < 300; i++) b.addAction({ page: 'a', section: '' }, { name: 'x' }, now);
    expect(b.drain(now)).toHaveLength(200);
  });
});

describe('activeSeconds', () => {
  const now = 1_000_000;
  it('counts a tick when the user acted within a minute and the tab is visible', () => {
    expect(activeSeconds(5, now, now - 30_000, true)).toBe(5);
    expect(activeSeconds(5, now, now - 61_000, true)).toBe(0);
    expect(activeSeconds(5, now, now, false)).toBe(0);
  });
});
