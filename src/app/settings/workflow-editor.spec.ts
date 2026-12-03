// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { categoryNames } from './workflow-editor';

describe('categoryNames', () => {
  it('lists categories.entries names in order, deduped, skipping bad names', () => {
    expect(
      categoryNames({
        categories: {
          entries: [
            { name: 'exception', attr: 'msg' },
            { name: 'code' },
            { name: 'exception' },
            { name: 'a b' },
            {},
          ],
        },
      }),
    ).toEqual(['exception', 'code']);
  });

  it('is empty without categories', () => {
    expect(categoryNames({})).toEqual([]);
    expect(categoryNames({ categories: { entries: 'x' } })).toEqual([]);
    expect(categoryNames(null)).toEqual([]);
  });
});
