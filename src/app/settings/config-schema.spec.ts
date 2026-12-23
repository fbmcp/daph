// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import {
  fieldKind,
  getAt,
  linesToList,
  parseJsonField,
  resolve,
  Schema,
  setAt,
} from './config-schema';
import schemaJson from './workflow.schema.json';

const schema = schemaJson as unknown as Schema;
const at = (...keys: string[]): Schema =>
  keys.reduce<Schema>((n, k) => resolve(schema, n).properties![k], schema);

describe('fieldKind', () => {
  it('picks a field for each kind of node in the workflow schema', () => {
    expect(fieldKind(at('id'))).toBe('string');
    expect(fieldKind(at('description'))).toBe('string');
    expect(fieldKind(at('schemaVersion'))).toBe('integer');
    expect(fieldKind(at('terminal', 'source'))).toBe('enum');
    expect(fieldKind(at('extract', 'match', 'recursive'))).toBe('boolean');
    expect(fieldKind(at('extract', 'match', 'globs'))).toBe('strings');
    expect(fieldKind(at('terminal'))).toBe('object');
    expect(fieldKind(at('categories', 'entries'))).toBe('objects');
  });

  it('offers the single-byte encodings', () => {
    expect(at('parse', 'options', 'encoding').enum).toEqual(
      expect.arrayContaining(['windows1253', 'iso88597', 'iso885915']),
    );
  });

  it('leaves free-form nodes to JSON text', () => {
    expect(fieldKind(at('parse', 'settings'))).toBe('json');
    expect(fieldKind(at('summary', 'reporters'))).toBe('json');
    expect(fieldKind(at('report'))).toBe('json');
  });
});

describe('resolve', () => {
  it('follows references, and keeps the description written at the reference', () => {
    const range = resolve(schema, at('parse', 'filter', 'and').items!.properties!['timeRange']);
    expect(Object.keys(range.properties ?? {})).toEqual(['from', 'to']);
    expect(range.description).toContain('[from, to)');
  });

  it('gives up on a reference it cannot find', () => {
    expect(resolve(schema, { $ref: '#/nope' }).$ref).toBe('#/nope');
  });
});

describe('getAt and setAt', () => {
  const config = { id: 'a', terminal: { source: 'archiveName', pattern: 'x' }, list: [1, 2] };

  it('read through objects and lists', () => {
    expect(getAt(config, ['terminal', 'pattern'])).toBe('x');
    expect(getAt(config, ['list', 1])).toBe(2);
    expect(getAt(config, ['nope', 'deeper'])).toBeUndefined();
  });

  it('set a value without changing the original', () => {
    const next = setAt(config, ['terminal', 'pattern'], 'y') as typeof config;
    expect(next.terminal.pattern).toBe('y');
    expect(config.terminal.pattern).toBe('x');
    expect(next.list).toBe(config.list);
  });

  it('create the objects and lists on the way', () => {
    expect(setAt({}, ['summary', 'groupBy'], ['day'])).toEqual({ summary: { groupBy: ['day'] } });
    expect(setAt({}, ['rules', 'entries', 0, 'name'], 'a')).toEqual({
      rules: { entries: [{ name: 'a' }] },
    });
  });

  it('remove a key, and the objects it leaves empty, but never the root', () => {
    expect(setAt({ id: 'a', t: { x: 1 } }, ['t', 'x'], undefined)).toEqual({ id: 'a' });
    expect(setAt({ t: { x: 1 } }, ['t', 'x'], undefined)).toEqual({});
  });

  it('remove a list item', () => {
    expect(setAt({ l: ['a', 'b', 'c'] }, ['l', 1], undefined)).toEqual({ l: ['a', 'c'] });
  });
});

describe('text fields', () => {
  it('turn lines into a list', () => {
    expect(linesToList(' a \n\nb\n')).toEqual(['a', 'b']);
    expect(linesToList('  \n')).toBeUndefined();
  });

  it('parse JSON text, and say what is wrong with it', () => {
    expect(parseJsonField('{"a":1}')).toEqual({ value: { a: 1 } });
    expect(parseJsonField('  ')).toEqual({});
    expect(parseJsonField('{').error).toBeTruthy();
  });
});
