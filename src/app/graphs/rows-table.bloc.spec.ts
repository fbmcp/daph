// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { RecordsRepository } from '../data/records.repository';
import { RowsTableBloc } from './rows-table.bloc';

function setup(
  rows = vi.fn(async (p: { Page?: number }) => ({ items: [{ id: p.Page }], total: 120 })),
) {
  TestBed.configureTestingModule({
    providers: [RowsTableBloc, { provide: RecordsRepository, useValue: { rows } }],
  });
  const bloc = TestBed.inject(RowsTableBloc);
  const settle = () => new Promise((resolve) => setTimeout(resolve));
  return { bloc, rows, settle };
}

describe('RowsTableBloc', () => {
  it('reads the picked page and starts at page 1 for another query', async () => {
    const { bloc, rows, settle } = setup();
    bloc.add({ type: 'queried', query: { workflow: 'a', text: '' } });
    expect(bloc.state().loading).toBe(true);
    await settle();
    bloc.add({ type: 'pageSet', page: 9 });
    await settle();
    expect(bloc.state()).toMatchObject({ page: 3, items: [{ id: 3 }], loading: false });
    bloc.add({ type: 'queried', query: { workflow: 'a', text: '' } });
    expect(rows).toHaveBeenCalledTimes(2);
    bloc.add({ type: 'queried', query: { workflow: 'b', text: '' } });
    expect(bloc.state().page).toBe(1);
    expect(rows).toHaveBeenCalledTimes(3);
  });

  it('pages through given rows without a read', () => {
    const { bloc, rows } = setup();
    const source = Array.from({ length: 30 }, (_, id) => ({ id })) as never;
    bloc.add({ type: 'queried', query: { text: '', source } });
    bloc.add({ type: 'pageSizeSet', size: 25 });
    bloc.add({ type: 'pageSet', page: 2 });
    expect(bloc.state().items.length).toBe(5);
    expect(rows).not.toHaveBeenCalled();
  });

  it('drops the answer of an earlier read', async () => {
    const { bloc, settle } = setup();
    bloc.add({ type: 'queried', query: { workflow: 'a', text: '' } });
    bloc.add({ type: 'loaded', read: 0, items: [], total: 0 });
    expect(bloc.state().loading).toBe(true);
    await settle();
    expect(bloc.state().total).toBe(120);
  });

  it('reports a failed read', async () => {
    const { bloc, settle } = setup(vi.fn(async () => Promise.reject(new Error('down'))));
    bloc.add({ type: 'queried', query: { text: '' } });
    await settle();
    expect(bloc.state().error).toContain('down');
  });
});
