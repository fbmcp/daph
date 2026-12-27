// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { parsePowerQuery, serializePowerQuery } from './power-query';

describe('power-query', () => {
  it('parses structured filters, entity, workflow, multi-value in, ranges, and free text', () => {
    const parsed = parsePowerQuery(
      'workflow:pos-errors source:term-04 level:error region:eu,us duration:>500 "card reader"',
    );
    expect(parsed.workflows).toEqual(['pos-errors']);
    expect(parsed.entity).toBe('term-04');
    expect(parsed.filters).toEqual([
      { field: 'level', op: 'eq', value: 'error' },
      { field: 'region', op: 'in', values: ['eu', 'us'] },
      { field: 'duration', op: 'range', min: 500 },
    ]);
    expect(parsed.q).toBe('card reader');
  });

  it('round-trips DrillState through serialize and parse', () => {
    const text = serializePowerQuery({
      workflows: ['api-logs'],
      entity: 'node-2',
      filters: [
        { field: 'status', op: 'range', min: 500, max: 599 },
        { field: 'region', op: 'in', values: ['eu-west', 'us-east'] },
      ],
      q: 'timeout',
    });
    expect(text).toBe(
      'workflow:api-logs source:node-2 status:500..599 region:eu-west,us-east timeout',
    );
    const back = parsePowerQuery(text);
    expect(back.workflows).toEqual(['api-logs']);
    expect(back.entity).toBe('node-2');
    expect(back.filters).toEqual([
      { field: 'status', op: 'range', min: 500, max: 599 },
      { field: 'region', op: 'in', values: ['eu-west', 'us-east'] },
    ]);
    expect(back.q).toBe('timeout');
  });
});
