// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { Api } from '../api/generated/api';
import { AnalyticsRepository } from './analytics.repository';
import { ALL_ROWS } from './pages';

/** A service with `count` rows that gives at most 500 at once and notes how many requests it had at the same time. */
function setup(count: number) {
  const seen = { calls: 0, now: 0, most: 0 };
  const invoke = async (_: unknown, { body }: { body: { page?: number; pageSize: number } }) => {
    if (body.pageSize > 500) throw new Error('at most 500');
    seen.calls++;
    seen.most = Math.max(seen.most, ++seen.now);
    await Promise.resolve();
    seen.now--;
    const from = ((body.page ?? 1) - 1) * body.pageSize;
    const page = Array.from(
      { length: Math.max(0, Math.min(body.pageSize, count - from)) },
      (_, i) => ({
        keys: [`${from + i}`],
        count: 1,
        values: {},
        subject: `${from + i}`,
      }),
    );
    return {
      items: page,
      rows: page,
      total: count,
      totalGroups: count,
      totalRows: count,
      overall: {},
    };
  };
  TestBed.configureTestingModule({ providers: [{ provide: Api, useValue: { invoke } }] });
  return { repo: TestBed.inject(AnalyticsRepository), seen };
}

describe('AnalyticsRepository', () => {
  it('compares every subject, also when there are more than 10,000', async () => {
    const { repo, seen } = setup(12_300);
    const joined = await repo.join({ columns: [] });
    expect(joined.items.length).toBe(12_300);
    expect(new Set(joined.items.map((r) => (r as { subject: string }).subject)).size).toBe(12_300);
    expect(seen.calls).toBe(25);
    expect(seen.most).toBeLessThanOrEqual(6);
  });

  it('reads all groups of a question in pages, and one page when that is enough', async () => {
    const { repo, seen } = setup(1_300);
    const q = { workflow: 'w', metrics: [{ agg: 'count', alias: 'n' }] } as const;
    const all = await repo.query({ ...q, metrics: [...q.metrics], pageSize: ALL_ROWS });
    expect(all.rows.length).toBe(1_300);
    expect(all.rows.at(-1)!.keys).toEqual(['1299']);
    expect(seen.calls).toBe(3);
    const some = await repo.query({ ...q, metrics: [...q.metrics], pageSize: 30 });
    expect(some.rows.length).toBe(30);
    expect(some.totalGroups).toBe(1_300);
  });
});
