// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { datasetOf } from '../core/dataset';
import {
  dimensionOptions,
  distributionBars,
  hasDimensions,
  hasMeasures,
  measureOptions,
  measureText,
  SOURCE_DIMENSION,
  vsAllComparison,
} from './measures';

const grades = datasetOf({
  dataset: {
    shape: 'measurements',
    fields: { subject: 'dimension', grade: 'measure', class: 'dimension', name: 'personal' },
  },
});

describe('measures', () => {
  it('offers every row, the dimensions and the source, never personal fields', () => {
    expect(dimensionOptions(grades, 'School')).toEqual([
      { value: '', label: 'All rows' },
      { value: 'class', label: 'class' },
      { value: 'subject', label: 'subject' },
      { value: SOURCE_DIMENSION, label: 'School' },
    ]);
    expect(measureOptions(grades)).toEqual([{ value: 'grade', label: 'grade' }]);
  });

  it('knows when an events dataset can be broken down', () => {
    expect(hasDimensions(grades)).toBe(true);
    expect(hasDimensions(datasetOf({ dataset: { fields: { amount: 'measure' } } }))).toBe(false);
    expect(hasDimensions(datasetOf(undefined))).toBe(false);
  });

  it('knows when a dataset has nothing to add up', () => {
    expect(hasMeasures(grades)).toBe(true);
    expect(hasMeasures(datasetOf({ dataset: { fields: { name: 'personal' } } }))).toBe(false);
    expect(hasMeasures(datasetOf(undefined))).toBe(false);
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

  it('compares a value average against all rows using polarity', () => {
    // Within 10%: no chip.
    expect(vsAllComparison(10.5, 10, 'higherBetter')).toBeNull();
    expect(vsAllComparison(null, 10, 'higherBetter')).toBeNull();
    expect(vsAllComparison(5, 0, 'higherBetter')).toBeNull();

    // Higher is better: lower is bad ('up' = danger), higher is good ('down' = ok).
    expect(vsAllComparison(7.8, 10, 'higherBetter')).toMatchObject({
      label: '−22%',
      tone: 'up',
    });
    expect(vsAllComparison(12.5, 10, 'higherBetter')).toMatchObject({
      label: '+25%',
      tone: 'down',
    });

    // Lower is better: higher is bad ('up'), lower is good ('down').
    expect(vsAllComparison(13, 10, 'lowerBetter')).toMatchObject({
      label: '+30%',
      tone: 'up',
    });
    expect(vsAllComparison(8, 10, 'lowerBetter')).toMatchObject({
      label: '−20%',
      tone: 'down',
    });

    // Neutral polarity: flagged but plain tone.
    expect(vsAllComparison(12, 10, 'neutral')).toMatchObject({
      label: '+20%',
      tone: 'flat',
    });
  });
});
