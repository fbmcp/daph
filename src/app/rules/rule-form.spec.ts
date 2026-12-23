// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import type { SandboxRunResponse } from '../data/models/sandbox';
import type { JsonObject, Workflow } from '../data/models/workflows';
import { RequestCache } from '../data/request-cache';
import { RulesRepository } from '../data/rules.repository';
import { SandboxRepository } from '../data/sandbox.repository';
import { WorkflowsRepository } from '../data/workflows.repository';
import { SandboxService } from '../sandbox/sandbox-service';
import { resolveWorkspaces } from '../workspaces/shared/workspace-resolver';
import { newDraft } from './rule-draft';
import { RuleEditor } from './rule-editor';
import { RuleForm } from './rule-form';
import { fromFile } from './rule-form.bloc';

// The imported charts read the colour scheme as they load, which jsdom does not have.
vi.hoisted(() => {
  window.matchMedia = () =>
    ({
      matches: false,
      addEventListener() {},
      removeEventListener() {},
      addListener() {},
      removeListener() {},
    }) as never;
});

const dataset = {
  shape: 'measurements',
  key: ['property', '@time'],
  dashboard: { preset: 'hotels' },
  fields: {
    property: { role: 'dimension', label: 'Property' },
    occupancy: { role: 'measure', label: 'Occupancy' },
  },
};
const CONFIG = {
  id: 'daily',
  report: { attributes: ['property', 'occupancy'] },
  dataset,
} as unknown as JsonObject;

async function open() {
  let stored = CONFIG;
  const previewRule = vi.fn(async () => ({
    rule: {
      condition: { bucket: 'day' },
      display: {
        caseOne: 'quiet period',
        caseMany: 'quiet periods',
        layout: 'periods',
        outcomes: {},
        impact: null,
      },
    },
    result: { total: { cases: 0 }, items: [], groups: [] },
  }));
  const editConfig = vi.fn(async (_: string, edit: (c: JsonObject) => object) => {
    stored = edit(stored) as JsonObject;
  });
  TestBed.configureTestingModule({
    providers: [
      { provide: RulesRepository, useValue: { previewRule } },
      { provide: SandboxRepository, useValue: {} },
      { provide: SandboxService, useValue: { check: async () => {}, runnable: signal(false) } },
      {
        provide: WorkflowsRepository,
        useValue: { revision: async () => ({ config: stored }), editConfig },
      },
      { provide: RequestCache, useValue: { invalidate: vi.fn() } },
    ],
  });
  const editor = TestBed.inject(RuleEditor);
  const fixture = TestBed.createComponent(RuleForm);
  const dto = { id: 'daily', dataset } as unknown as Workflow;
  fixture.componentRef.setInput('workspace', resolveWorkspaces([dto])[0]);
  const show = async (task: Parameters<RuleEditor['open']>[0]) => {
    editor.open(task);
    fixture.componentRef.setInput('task', editor.task());
    await fixture.whenStable();
  };
  await show({});
  const el = fixture.nativeElement as HTMLElement;
  const set = async (label: string, value: string) => {
    const box = el.querySelector<HTMLInputElement>(`[aria-label="${label}"]`)!;
    box.value = value;
    box.dispatchEvent(new Event(box.tagName === 'SELECT' ? 'change' : 'input'));
    await fixture.whenStable();
  };
  const press = async (text: string) => {
    [...el.querySelectorAll('button')].find((b) => b.textContent?.trim().startsWith(text))!.click();
    await fixture.whenStable();
  };
  return {
    el,
    set,
    press,
    settled: () => fixture.whenStable(),
    show,
    editor,
    previewRule,
    editConfig,
    stored: () => stored,
  };
}

describe('rule form', () => {
  it('adds a rule from picked fields after trying it, then changes and deletes it', async () => {
    const f = await open();
    expect(f.el.textContent).toContain('Choose the value to watch.');
    await f.set('Value to watch', 'occupancy');
    await f.set('Limit', '40');
    await f.set('Separately for each', 'property');
    const question = f.el.querySelector<HTMLInputElement>('[placeholder="When were we quiet?"]')!;
    question.value = 'When were we empty?';
    question.dispatchEvent(new Event('input'));
    await f.settled();
    await f.press('Try it');
    expect(f.previewRule).toHaveBeenCalledWith(
      'daily',
      expect.objectContaining({ field: 'occupancy', start: { op: 'below', value: 40 } }),
    );
    expect(f.el.querySelector('.found')?.textContent).toContain('No quiet periods');

    await f.press('Save rule');
    expect(f.editor.task()).toBeNull();
    const rules = () => (f.stored() as unknown as { rules?: { conditions: object[] } }).rules;
    expect(rules()?.conditions).toHaveLength(1);

    await f.show({ edit: { workflow: 'daily', name: 'when-were-we-empty' } });
    expect(f.el.querySelector<HTMLInputElement>('[aria-label="Limit"]')?.value).toBe('40');
    await f.press('Delete rule');
    await f.press('Delete');
    expect(rules()).toBeUndefined();
  });

  it('says what a rule found in a sample file', () => {
    const draft = { ...newDraft('event', 'log'), caseMany: 'outages', completedLabel: 'Back' };
    const row = { rule: 'outage', day: '', terminal: 'T1', durP50Ms: null, durP95Ms: null };
    const answer = {
      run: {
        rules: {
          rules: [],
          summary: [
            { ...row, outcome: 'completed', count: 2, durMaxMs: 7_200_000 },
            { ...row, outcome: 'timeout', count: 1, durMaxMs: null },
            { ...row, rule: 'other', outcome: 'completed', count: 9, durMaxMs: 1 },
          ],
        },
      },
    } as unknown as SandboxRunResponse;
    expect(fromFile(answer, 'outage', draft).sentence).toBe(
      '3 outages in this file: 2 back, 1 did not end in time. The longest took 2 h.',
    );
    expect(fromFile(answer, 'none', draft).sentence).toBe('No outages in this file.');
    const refused = { issues: [{ severity: 'error', message: 'no such field', path: '' }] };
    expect(() => fromFile(refused, 'outage', draft)).toThrow('no such field');
  });
});
