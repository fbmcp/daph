// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { JsonObject, TileSpec } from '../api/generated/models';
import {
  addView,
  asView,
  editViews,
  MAX_VIEWS,
  moveView,
  removeView,
  renameView,
  viewTile,
} from './workflow-views';

const cfg = (extra: Record<string, unknown> = {}) =>
  ({
    schemaVersion: 4,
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

  it('draws a view over Explore’s range', () => {
    const t = viewTile({ kind: 'timeline', title: 't' }, 'g', { from: 0, to: 86_400 });
    expect(t).toEqual({
      kind: 'timeline',
      title: 't',
      workflow: 'g',
      from: '1970-01-01T00:00:00.000Z',
      to: '1970-01-02T00:00:00.000Z',
    });
  });

  it('adds, renames, moves and removes views', () => {
    const a: TileSpec = { kind: 'measures', title: 'A' };
    const b: TileSpec = { kind: 'measures', title: 'B' };
    let c = editViews(cfg(), addView(a));
    c = editViews(c as JsonObject, addView(b));
    expect(viewsIn(c).map((v) => v.title)).toEqual(['A', 'B']);
    c = editViews(c as JsonObject, moveView(1, -1));
    expect(viewsIn(c).map((v) => v.title)).toEqual(['B', 'A']);
    c = editViews(c as JsonObject, renameView(0, ' Bee '));
    expect(viewsIn(c)[0].title).toBe('Bee');
    c = editViews(c as JsonObject, removeView(0));
    c = editViews(c as JsonObject, removeView(0));
    // No views left: the key goes.
    expect('views' in (c as unknown as Record<string, Record<string, unknown>>)['dataset']).toBe(
      false,
    );
  });

  it('refuses old configs, too many views and empty titles', () => {
    expect(
      editViews(
        { schemaVersion: 3 } as unknown as JsonObject,
        addView({ kind: 'total', title: 't' }),
      ),
    ).toMatch(/schemaVersion 3/);
    const full = cfg({
      views: Array.from({ length: MAX_VIEWS }, () => ({ kind: 'measures', title: 't' })),
    });
    expect(editViews(full, addView({ kind: 'measures', title: 'x' }))).toMatch(/already has 20/);
    expect(
      editViews(cfg({ views: [{ kind: 'measures', title: 't' }] }), renameView(0, '  ')),
    ).toMatch(/1-80/);
  });
});
