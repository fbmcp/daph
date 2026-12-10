// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { datasetOf } from '../core/dataset';
import {
  dimensionOptions,
  distributionBars,
  measureOptions,
  measureText,
  SOURCE_DIMENSION,
} from './measures';

const grades = datasetOf({
  dataset: {
    shape: 'measurements',
    fields: { subject: 'dimension', score: 'measure', class: 'dimension', name: 'personal' },
  },
});

describe('measures', () => {
  it('offers every row, the dimensions and the source, never personal fields', () => {
    expect(dimensionOptions(grades, 'Site')).toEqual([
      { value: '', label: 'All rows' },
      { value: 'class', label: 'class' },
      { value: 'subject', label: 'subject' },
      { value: SOURCE_DIMENSION, label: 'Site' },
    ]);
    expect(measureOptions(grades)).toEqual([{ value: 'score', label: 'score' }]);
  });

  it('formats values compactly', () => {
    expect(measureText(7.123456)).toBe('7.123');
    expect(measureText(12345.6)).toBe('12,350');
    expect(measureText(null)).toBe('—');
  });

  it('draws one bar per exact value, else equal bins', () => {
    const exact = distributionBars([
      { value: 6, count: 1 },
      { value: 8, count: 2 },
    ]);
    expect(exact.map((b) => [b.label, b.count, b.height])).toEqual([
      ['6', 1, 0.5],
      ['8', 2, 1],
    ]);
    const many = Array.from({ length: 100 }, (_, i) => ({ value: i + 1, count: 1 }));
    const bins = distributionBars(many, 10);
    expect(bins).toHaveLength(10);
    expect(bins.reduce((s, b) => s + b.count, 0)).toBe(100);
    expect(distributionBars([])).toEqual([]);
  });
});
