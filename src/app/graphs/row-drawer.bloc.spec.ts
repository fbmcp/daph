// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { RecordsRepository } from '../data/records.repository';
import { RulesRepository } from '../data/rules.repository';
import { WorkflowsRepository } from '../data/workflows.repository';
import { RowDrawerBloc } from './row-drawer.bloc';

const row = (id: string) => ({
  id,
  workflow: 'a',
  terminal: 'T1',
  ts: '2026-01-01T00:00:00Z',
  raw: 'line',
  masked: [],
  attrs: { session: 'ab-42' },
});

describe('RowDrawerBloc', () => {
  it('loads the row and keeps the picked relation for the next line', async () => {
    TestBed.configureTestingModule({
      providers: [
        RowDrawerBloc,
        {
          provide: RecordsRepository,
          useValue: {
            row: async (id: string) => row(id),
            rows: async () => ({ items: [], total: 0 }),
          },
        },
        { provide: RulesRepository, useValue: { rules: async () => [] } },
        { provide: WorkflowsRepository, useValue: { workflows: async () => [] } },
      ],
    });
    const bloc = TestBed.inject(RowDrawerBloc);
    const settle = () => TestBed.inject(ApplicationRef).whenStable();

    bloc.add({ type: 'opened', rowId: '1' });
    await settle();
    expect(bloc.row.value()?.id).toBe('1');
    expect(bloc.relatedBy()).toMatchObject({ kind: 'source' });
    const attr = bloc.relatedChoices()[1]!;
    bloc.add({ type: 'relatedPicked', key: attr.key });
    bloc.add({ type: 'opened', rowId: '2' });
    await settle();
    expect(bloc.relatedBy()).toEqual(attr.by);
  });
});
