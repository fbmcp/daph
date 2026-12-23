// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import type { RuleCase } from '../../data/models/rules';
import { RequestCache } from '../../data/request-cache';
import { RulesRepository } from '../../data/rules.repository';
import { DrillContext } from './drill-context';
import { RuleSectionBloc } from './rule-section.bloc';

function open() {
  const drill = { openRow: vi.fn(), zoom: vi.fn(), bounds: () => null, state: () => ({}) };
  TestBed.configureTestingModule({
    providers: [
      RuleSectionBloc,
      { provide: DrillContext, useValue: drill },
      { provide: RulesRepository, useValue: {} },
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
});
