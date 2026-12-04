// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { chartWord, partsOf } from './mock-assist';

describe('partsOf', () => {
  it('splits a question with several parts', () => {
    expect(partsOf('give me an overview per terminal and a line graph of the exceptions')).toEqual([
      'give me an overview per terminal',
      'a line graph of the exceptions',
    ]);
    expect(partsOf('atm errors, printer faults and also reboots')).toEqual([
      'atm errors, printer faults',
      'reboots',
    ]);
  });

  it('keeps a question with one part whole', () => {
    expect(partsOf('which terminals had the most errors?')).toEqual([
      'which terminals had the most errors?',
    ]);
  });
});

describe('chartWord', () => {
  it('finds the chart a question names', () => {
    expect(chartWord('a line graph of the exceptions')).toBe('line');
    expect(chartWord('printer faults as a pie')).toBe('pie');
    expect(chartWord('distribution of errors per day')).toBe('histogram');
    expect(chartWord('which terminals had the most errors?')).toBeNull();
  });
});
