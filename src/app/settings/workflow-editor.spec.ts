// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { categoryNames, reportedAttributes } from './workflow-editor';

describe('reportedAttributes', () => {
  it('lists report.attributes in order, deduped', () => {
    expect(
      reportedAttributes({ report: { attributes: ['level', 'msg', 'level', 'duration_ms'] } }),
    ).toEqual(['level', 'msg', 'duration_ms']);
  });

  it('skips entries that are not chartable names', () => {
    expect(
      reportedAttributes({ report: { attributes: ['ok', 'a b', 12, null, '', 'x'.repeat(129)] } }),
    ).toEqual(['ok']);
  });

  it('is empty without a report section or attributes list', () => {
    expect(reportedAttributes({})).toEqual([]);
    expect(reportedAttributes({ report: {} })).toEqual([]);
    expect(reportedAttributes({ report: { attributes: 'level' } })).toEqual([]);
    expect(reportedAttributes(null)).toEqual([]);
  });
});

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
