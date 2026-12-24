// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { JsonObject, TileSpec } from '../api/generated/models';
import { asView } from './workflow-views';

const cfg = (extra: Record<string, unknown> = {}) =>
  ({
    schemaVersion: 10,
    id: 'grades',
    dataset: { shape: 'measurements', ...extra },
  }) as unknown as JsonObject;
const viewsIn = (c: JsonObject | string) =>
  (((c as unknown as Record<string, unknown>)['dataset'] as Record<string, unknown>)['views'] ??
    []) as TileSpec[];

describe('workflow views', () => {
  it('turns a tile into a view without workflow, range and unset fields', () => {
    const view = asView(
      {
        kind: 'measures',
        title: 'Average score',
        workflow: 'grades',
        range: 'last_7d',
        terminal: null,
        measure: 'score',
        dimension: 'subject',
      },
      'grades',
    );
    expect(view).toEqual({
      kind: 'measures',
      title: 'Average score',
      measure: 'score',
      dimension: 'subject',
    });
  });

  it('refuses status kinds, sets and other workflows with a reason', () => {
    expect(asView({ kind: 'note', title: 'n', note: 'x' }, 'g')).toMatch(/one workflow/);
    expect(asView({ kind: 'total', title: 't', workflows: ['a', 'b'] }, 'a')).toMatch(/several/);
    expect(asView({ kind: 'total', title: 't', workflow: 'b' }, 'a')).toMatch(/shows b/);
  });
});
