// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import type { JsonObject } from '../data/models/workflows';
import {
  draftFromLook,
  draftOf,
  fieldsOf,
  missing,
  newDraft,
  type RuleDraft,
  ruleName,
  withoutRule,
  withRule,
} from './rule-draft';

const json = (o: unknown) => o as JsonObject;

const HOTEL = json({
  id: 'daily',
  report: { attributes: ['property_id', 'occupancy', 'room_revenue', 'guest'] },
  dataset: {
    shape: 'measurements',
    key: ['property_id', '@time'],
    fields: {
      property_id: { role: 'dimension', label: 'Property' },
      occupancy: { role: 'measure', label: 'Occupancy', format: 'percent', unit: 'ratio' },
      room_revenue: { role: 'measure', label: 'Room revenue', format: 'currency', unit: 'EUR' },
      guest: 'personal',
      left_out: 'measure',
    },
  },
});

const QUIET: RuleDraft = {
  ...newDraft('condition', 'daily'),
  question: 'When were we quiet?',
  field: 'occupancy',
  by: 'property_id',
  value: '40',
  endValue: '70',
  impactField: 'room_revenue',
};

const rules = (c: JsonObject) =>
  (c as unknown as { rules: Record<string, Record<string, unknown>[]> }).rules;

describe('rule draft', () => {
  it('offers only stored fields, and personal ones only to follow', () => {
    const f = fieldsOf(HOTEL);
    expect(f.measures.map((o) => o.id)).toEqual(['occupancy', 'room_revenue']);
    expect(f.amounts.map((o) => o.label)).toEqual(['Room revenue']);
    expect(f.groups.map((o) => o.id)).toEqual(['@source', 'property_id']);
    expect(f.events.map((o) => o.id)).not.toContain('guest');
    expect(f.follow.map((o) => o.id)).toContain('guest');
  });

  it('writes a value rule the server can read, with percentages as stored', () => {
    const { config, name } = withRule(HOTEL, QUIET);
    expect(name).toBe('when-were-we-quiet');
    expect(rules(config)['conditions']).toEqual([
      {
        name,
        field: 'occupancy',
        agg: 'avg',
        by: 'property_id',
        bucket: 'day',
        start: { op: 'below', value: 0.4 },
        end: { op: 'above', value: 0.7 },
        display: {
          question: 'When were we quiet?',
          impact: { label: 'Room revenue', field: 'room_revenue', unit: 'EUR' },
          outcomes: { completed: { tone: 'bad' } },
        },
      },
    ]);
    expect((HOTEL as unknown as Record<string, unknown>)['rules']).toBeUndefined();
  });

  it('comes back from the config as it was typed, and saving it unchanged changes nothing', () => {
    const { config, name } = withRule(HOTEL, QUIET);
    const back = draftOf(config, 'daily', name)!;
    expect(back).toMatchObject({ value: '40', endValue: '70', by: 'property_id', name });
    expect(withRule(config, back).config).toEqual(config);
  });

  it('keeps what the form has no field for', () => {
    const { config, name } = withRule(HOTEL, QUIET);
    Object.assign(rules(config)['conditions'][0], { weekdays: ['sat'], usualDays: 60 });
    const edited = withRule(config, { ...draftOf(config, 'daily', name)!, value: '35' });
    expect(rules(edited.config)['conditions'][0]).toMatchObject({
      weekdays: ['sat'],
      usualDays: 60,
      start: { op: 'below', value: 0.35 },
    });
  });

  it('writes a rule about two events, with what it is grouped by captured', () => {
    const d: RuleDraft = {
      ...newDraft('event', 'log'),
      question: 'When was the door open?',
      start: { field: 'detail', op: 'contains', text: 'door open' },
      finish: { field: '', op: 'contains', text: 'door closed' },
      within: '2',
      withinUnit: 'd',
      splitBy: 'branch',
      lateTone: 'bad',
    };
    const log = json({
      report: { attributes: ['branch', 'detail'] },
      dataset: { shape: 'events' },
    });
    const { config, name } = withRule(log, d);
    expect(rules(config)['entries'][0]).toMatchObject({
      kind: 'duration',
      by: ['terminal'],
      within: '48h',
      reportOpen: true,
      steps: [
        { name: 'started', filter: { attribute: 'detail', contains: 'door open' } },
        { name: 'ended', filter: { contains: 'door closed' } },
      ],
      capture: [{ step: 'started', attr: 'branch', as: 'branch' }],
      display: { splitBy: 'branch', outcomes: { timeout: { tone: 'bad' } } },
    });
    expect(draftOf(config, 'log', name)).toMatchObject({ within: '2', withinUnit: 'd' });
    expect(withRule(config, draftOf(config, 'log', name)!).config).toEqual(config);
  });

  it('leaves steps with several conditions as they are', () => {
    const steps = [
      { name: 'down', filter: { and: [{ contains: 'a' }, { contains: 'b' }] } },
      { name: 'up', filter: { contains: 'c' } },
    ];
    const log = json({ rules: { entries: [{ name: 'outage', kind: 'duration', steps }] } });
    const d = draftOf(log, 'log', 'outage')!;
    expect(d.keepSteps).toBe(true);
    const saved = withRule(log, { ...d, question: 'When was it down?' }).config;
    expect(rules(saved)['entries'][0]).toMatchObject({
      steps,
      display: { question: 'When was it down?' },
    });
  });

  it('says what is missing, one thing at a time', () => {
    expect(missing(QUIET)).toBeNull();
    expect(missing({ ...QUIET, field: '' })).toContain('value to watch');
    expect(missing({ ...QUIET, value: 'x' })).toContain('number');
    expect(missing({ ...QUIET, endValue: '30' })).toContain('above the one');
    expect(missing({ ...QUIET, compareTo: 'usual', bucket: 'month' })).toContain('last year');
    expect(missing({ ...QUIET, question: ' ' })).toContain('question');
  });

  it('names rules apart, whatever the language of the question', () => {
    expect(ruleName('When were we quiet?', ['when-were-we-quiet'])).toBe('when-were-we-quiet-2');
    expect(ruleName('Πότε ήταν ήσυχα;', [])).toBe('rule');
    expect(ruleName('24h outages', [])).toBe('h-outages');
  });

  it('starts from the question being looked at', () => {
    const d = draftFromLook(
      {
        workflows: ['daily'],
        metric: 'occupancy',
        agg: 'p90',
        dim: '@time',
        dim2: 'property_id',
        filters: [
          { field: 'segment', op: 'eq', value: 'Leisure' },
          { field: 'guest', op: 'eq', value: 'Ann' },
        ],
      },
      fieldsOf(HOTEL).dataset,
    );
    expect(d).toMatchObject({ field: 'occupancy', agg: 'avg', by: 'property_id' });
    expect(d.where).toEqual({ segment: 'Leisure' });
  });

  it('takes a deleted rule out and leaves the others', () => {
    const { config, name } = withRule(HOTEL, QUIET);
    const two = withRule(config, { ...QUIET, question: 'Another' }).config;
    expect(rules(withoutRule(two, name))['conditions'].map((r) => r['name'])).toEqual(['another']);
    expect(withoutRule(config, name)).toEqual(HOTEL);
  });

  it('round-trips server-side alerting configuration on a rule', () => {
    const { config, name } = withRule(HOTEL, {
      ...QUIET,
      alertEnabled: true,
      alertSeverity: 'critical',
      alertForMinutes: '10',
      alertRecoveryMinutes: '3',
      alertAutoIncident: true,
    });
    const back = draftOf(config, 'daily', name)!;
    expect(back.alertEnabled).toBe(true);
    expect(back.alertSeverity).toBe('critical');
    expect(back.alertForMinutes).toBe('10');
    expect(back.alertRecoveryMinutes).toBe('3');
    expect(back.alertAutoIncident).toBe(true);

    const disabled = withRule(config, { ...back, alertEnabled: false }).config;
    expect(draftOf(disabled, 'daily', name)?.alertEnabled).toBe(false);
  });
});
