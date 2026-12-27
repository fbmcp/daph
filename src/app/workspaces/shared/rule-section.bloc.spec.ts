// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import type { Rule, RuleCase } from '../../data/models/rules';
import { RequestCache } from '../../data/request-cache';
import { RulesRepository } from '../../data/rules.repository';
import { DrillContext } from './drill-context';
import { RuleSectionBloc } from './rule-section.bloc';

function open(result?: unknown) {
  const drill = {
    openRow: vi.fn(),
    zoom: vi.fn(),
    bounds: () => ({}),
    state: () => ({ filters: [] }),
  };
  TestBed.configureTestingModule({
    providers: [
      RuleSectionBloc,
      { provide: DrillContext, useValue: drill },
      { provide: RulesRepository, useValue: { ruleResults: async () => result } },
      { provide: RequestCache, useValue: { version: () => 0 } },
    ],
  });
  return { drill, bloc: TestBed.inject(RuleSectionBloc) };
}

const start = '2025-01-01T00:00:00Z';
const end = '2025-01-05T00:00:00Z';

describe('RuleSectionBloc', () => {
  it('opens the line a case began with', () => {
    const { bloc, drill } = open();
    bloc.add({ type: 'casePicked', item: { rowId: 7, start, end } as RuleCase });
    expect(drill.openRow).toHaveBeenCalledWith('7');
  });

  it('shows the dates of a case found in stored values: the API sends no row id for it', () => {
    const { bloc, drill } = open();
    bloc.add({ type: 'casePicked', item: { start, end } as RuleCase });
    expect(drill.openRow).not.toHaveBeenCalled();
    expect(drill.zoom).toHaveBeenCalledWith(start, end);
  });

  it('says which groups and cases a picture leaves out', async () => {
    const group = (i: number) => ({ key: `G${i}`, cases: 45, totalMs: 1000 - i, outcomes: {} });
    const { bloc } = open({
      from: start,
      to: end,
      groupCount: 120,
      groups: Array.from({ length: 50 }, (_, i) => group(i)),
      items: Array.from({ length: 200 }, () => ({ start, end, group: 'G0', outcome: 'done' })),
      trend: [],
      trendBucket: 'day',
      total: { ...group(0), key: null, cases: 5400 },
    });
    const rule = (layout: string) =>
      ({
        name: 'r',
        workflow: 'w',
        display: { layout, splitBy: 'area', caseOne: 'case', caseMany: 'cases', outcomes: {} },
      }) as unknown as Rule;
    const opened = (layout: string) =>
      ({ type: 'opened', rule: rule(layout), defaultRange: '30d', entityField: null }) as const;
    bloc.add(opened('periods'));
    await vi.waitFor(() => expect(bloc.result()).not.toBeNull());
    expect(bloc.part()).toBe('Shown: 12 of 120 groups, the longest 200 of 5,400 cases.');
    bloc.add(opened('groups'));
    expect(bloc.part()).toBe('Shown: the first 50 of 120 groups.');
    bloc.add(opened('trend'));
    expect(bloc.part()).toBe('');
  });
});
