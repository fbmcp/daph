// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import type { WorkflowCard } from '../overview/overview-numbers';
import { firstName, greeting, headline, summarize, sumAligned } from './home-model';
import type { WorkspaceDef } from './shared/workspace-resolver';

const card = (id: string, days: number[], last24h: number, timed = true) =>
  ({
    id,
    days,
    last24h,
    timed,
    rules: [],
    terminals24h: [],
    terminalBaseline: {},
  }) as unknown as WorkflowCard;

const ws = (ids: string[]) =>
  ({
    slug: 'atm',
    workflows: ids.map((id) => ({ dto: { id } })),
    ruleSets: [],
  }) as unknown as WorkspaceDef;

describe('home model', () => {
  it('sums daily series aligned on their last day', () => {
    expect(
      sumAligned([
        [1, 2, 3],
        [10, 20],
      ]),
    ).toEqual([1, 12, 23]);
    expect(sumAligned([])).toEqual([]);
  });

  it('sums only the workspace’s timed workflows and compares them with the usual day', () => {
    const s = summarize(ws(['a', 'b', 'c']), [
      card('a', [100, 100], 150),
      card('b', [50, 50], 50),
      card('c', [9, 9], 9, false),
      card('other', [1, 1], 1),
    ]);
    expect(s.last24h).toBe(200);
    expect(s.spark).toEqual([150, 150, 200]);
    expect(s.change?.label).toBeTruthy();
    expect(s.issues).toEqual([]);
  });

  it('has no figure for a workspace without timed workflows', () => {
    expect(summarize(ws(['c']), [card('c', [1], 1, false)]).last24h).toBeNull();
  });

  it('adds the rule signals of a rules-only workflow to its workspace, not its events', () => {
    const slow = {
      ...card('modes', [], 0, false),
      rules: [
        {
          workflow: 'modes',
          name: 'out-of-service',
          kind: 'duration',
          last24h: { count: 20, completed: 20, failures: 0, failed: 0, timed: 20, p95: 9000 },
          baseline: { count: 100, completed: 100, failures: 0, failed: 0, timed: 100, p95: 1000 },
        },
      ],
    } as unknown as WorkflowCard;
    const workspace = {
      slug: 'atm',
      workflows: [{ dto: { id: 'a' } }],
      ruleSets: [{ dto: { id: 'modes' } }],
    } as unknown as WorkspaceDef;
    const s = summarize(workspace, [card('a', [100, 100], 100), slow]);
    expect(s.last24h).toBe(100);
    expect(s.issues.map((i) => i.kind)).toEqual(['slow']);
    expect(s.issues[0]!.text).toBe('out-of-service: 95% of flows took up to 9 s');
  });

  it('greets by the hour and by first name', () => {
    expect(greeting(9)).toBe('Good morning');
    expect(greeting(14)).toBe('Good afternoon');
    expect(greeting(21)).toBe('Good evening');
    expect(firstName('ada.lovelace')).toBe('Ada');
    expect(firstName('ada.lovelace@example.org')).toBe('Ada');
    expect(firstName('gbrandtio')).toBeNull();
    expect(firstName(null)).toBeNull();
  });

  it('says how many things need a look', () => {
    expect(headline(0, 2)).toContain('No spikes');
    expect(headline(1, 2)).toBe('1 thing needs a look in the last 24 hours.');
    expect(headline(0, 1, true)).toBe('Nothing needs you today.');
    expect(headline(3, 2)).toBe('3 things need a look in the last 24 hours.');
    expect(headline(0, 0)).toContain('No workspaces yet');
  });
});
