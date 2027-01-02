// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The settings, runs, sandbox, usage and license pages, drawn with their real repositories and BLoCs against a
// fake fbmcp-c.

import { HttpErrorResponse } from '@angular/common/http';
import { Component, signal, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { AssistService } from '../ai/assist';
import { Api } from '../api/generated/api';
import * as api from '../api/generated/functions';
import { AuthState } from '../core/auth';
import { PORTAL_CONFIG, parseConfig } from '../core/config';
import { accessOf } from '../testing/access';
import { LiveService } from '../core/live';

vi.hoisted(() => {
  window.matchMedia ??= () =>
    ({ matches: false, addEventListener() {}, removeEventListener() {} }) as never;
});

type Answer = (params: never) => unknown;

/** What the pages sent to fbmcp-assist. */
const assistSent: { fn: string; body: unknown }[] = [];

const workflow = (id: string, group?: string) => ({
  id,
  latestRevision: 1,
  updatedAt: '2026-01-01T00:00:00Z',
  dataset: group ? { group } : null,
  thresholds: null,
});
const revision = (id: string, eTag = 'e1') => ({
  workflowId: id,
  revision: 1,
  eTag,
  config: { id, schemaVersion: 10 },
  source: 'portal',
  updatedBy: 'a',
  updatedAt: '2026-01-01T00:00:00Z',
  warnings: [],
});
const work = (status: string) => ({
  workId: 'w1',
  workflowId: 'atm',
  status,
  createdAt: '2026-01-01T00:00:00Z',
  archives: ['a.zip'],
  setNames: [],
});

async function open<T>(
  component: Type<T>,
  answers: [unknown, Answer][],
  inputs: Record<string, unknown> = {},
) {
  const table = new Map(answers);
  const calls: { fn: unknown; params: Record<string, unknown> }[] = [];
  const invoke = vi.fn(async (fn: unknown, params: Record<string, unknown> = {}) => {
    calls.push({ fn, params });
    const answer = table.get(fn);
    if (!answer) throw new HttpErrorResponse({ status: 404 });
    return answer(params as never);
  });
  TestBed.configureTestingModule({
    providers: [
      provideRouter([{ path: '**', component: Blank }]),
      { provide: Api, useValue: { invoke, rootUrl: '' } },
      accessOf('admin'),
      { provide: AuthState, useValue: { signedIn: signal(true) } },
      { provide: PORTAL_CONFIG, useValue: parseConfig({}) },
      {
        provide: LiveService,
        useValue: {
          state: signal('live'),
          work: signal(null),
          watch: () => {},
          runEvents: async () => {},
        },
      },
      {
        provide: AssistService,
        useValue: {
          configured: true,
          info: async () => ({ enabled: true }),
          settings: async () => ({
            enabled: false,
            model: '',
            cloud: false,
            profile: '',
          }),
          checkModel: async (body: unknown) => {
            assistSent.push({ fn: 'checkModel', body });
            return {
              ok: false,
              seconds: 4,
              steps: [{ id: 'tools', label: 'Calls a tool', ok: true, detail: 'count_matches' }],
              summary: 'It called the tool but misread the number.',
              suggestedProfile: 'small',
            };
          },
          saveSettings: async (body: unknown) => {
            assistSent.push({ fn: 'saveSettings', body });
            return {
              enabled: true,
              model: 'm',
              cloud: false,
              profile: 'small',
            };
          },
          verticals: async () => [
            {
              preset: 'hotels',
              title: 'Hotels',
              module: 'Occupancy is booked nights over rooms.',
              starters: ['How full were we?'],
            },
            {
              preset: 'general',
              title: 'General',
              module: 'Any data.',
              starters: ['What changed?'],
            },
          ],
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(component);
  for (const [name, value] of Object.entries(inputs)) fixture.componentRef.setInput(name, value);
  await settle(fixture);
  const el = fixture.nativeElement as HTMLElement;
  const button = (label: string) =>
    [...el.querySelectorAll('button')].find((b) => b.textContent!.trim().includes(label))!;
  const sent = (fn: unknown) => calls.filter((c) => c.fn === fn).map((c) => c.params);
  return { fixture, el, button, sent };
}

@Component({ template: '' })
class Blank {}

/** Waits for loads that start other loads. */
async function settle(fixture: ComponentFixture<unknown>): Promise<void> {
  for (let i = 0; i < 4; i++) {
    await fixture.whenStable();
    await new Promise((done) => setTimeout(done));
  }
}

/** The first text box of a config's form, which is drawn once the workflow schema is loaded. */
const formText = (el: HTMLElement): Promise<HTMLTextAreaElement> =>
  vi.waitFor(() => {
    const box = el.querySelector('textarea');
    if (!box) throw new Error('The form is not drawn yet.');
    return box;
  });

function type(input: HTMLInputElement | HTMLTextAreaElement, value: string): void {
  input.value = value;
  input.dispatchEvent(new Event('input'));
}

describe('settings, runs and license pages', () => {
  it('lists the activity and the workflows', async () => {
    const { ActivitySettings } = await import('./activity');
    const { el } = await open(ActivitySettings, [
      [api.listActivity, () => ({ total: 0, items: [] })],
    ]);
    expect(el.textContent).toContain('0 changes');
  });

  it('lists the workflows', async () => {
    const { WorkflowsSettings } = await import('./workflows');
    const { el } = await open(WorkflowsSettings, [
      [api.listWorkflows, () => ({ items: [workflow('atm-1')] })],
    ]);
    expect(el.textContent).toContain('atm-1');
  });

  it('shows a token once, until it is dismissed', async () => {
    const { AgentDetail } = await import('./agent-detail');
    const { fixture, el, button } = await open(
      AgentDetail,
      [
        [api.getAgent, () => ({ id: 'a1', displayName: 'A', licenses: {} })],
        [api.listCredentials, () => []],
        [api.createCredential, () => ({ token: 'secret-token' })],
      ],
      { agentId: 'a1' },
    );
    type(el.querySelector<HTMLInputElement>('form input')!, 'laptop');
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    await settle(fixture);
    expect(el.textContent).toContain('secret-token');

    button('I have saved it').click();
    await settle(fixture);
    expect(el.textContent).not.toContain('secret-token');
  });

  it('reads the agents again after enrolling one', async () => {
    const { AgentsSettings } = await import('./agents');
    const agents: object[] = [];
    const { fixture, el, button } = await open(AgentsSettings, [
      [api.listAgents, () => [...agents]],
      [
        api.createAgent,
        () => agents.push({ id: 'agent-7', displayName: 'Seven', workflows: [], disabled: false }),
      ],
    ]);
    button('New agent').click();
    await settle(fixture);
    type(el.querySelector<HTMLInputElement>('form input')!, 'agent-7');
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    await settle(fixture);
    expect(el.textContent).toContain('Seven');
  });

  it('saves a group, retrying once on a newer revision, and shows it', async () => {
    const { GroupsSettings } = await import('./groups');
    let group: string | undefined;
    let tries = 0;
    const { fixture, el, button, sent } = await open(GroupsSettings, [
      [api.listWorkflows, () => ({ items: [workflow('atm', group)] })],
      [api.getWorkflow, () => revision('atm', `e${tries + 1}`)],
      [
        api.storeWorkflowConfig,
        () => {
          if (tries++ === 0) throw new HttpErrorResponse({ status: 412 });
          group = 'Cash';
          return revision('atm', 'e3');
        },
      ],
    ]);
    button('New group').click();
    await settle(fixture);
    type(el.querySelector<HTMLInputElement>('input:not([type=checkbox])')!, 'Cash');
    el.querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
    await settle(fixture);
    (el.querySelector('form') ?? el).dispatchEvent(new Event('submit'));
    if (!sent(api.storeWorkflowConfig).length) button('Save').click();
    await settle(fixture);

    expect(sent(api.storeWorkflowConfig).map((p) => p['If-Match'])).toEqual(['e1', 'e2']);
    expect(el.textContent).toContain('1 workflows updated');
    expect(el.textContent).toContain('Cash');
  });

  it('says why the server refused a group save', async () => {
    const { GroupsSettings } = await import('./groups');
    const { fixture, el, button } = await open(GroupsSettings, [
      [api.listWorkflows, () => ({ items: [workflow('atm')] })],
      [api.getWorkflow, () => revision('atm')],
      [
        api.storeWorkflowConfig,
        () => {
          throw new HttpErrorResponse({
            status: 400,
            error: { errors: { config: ['bad view'] } },
          });
        },
      ],
    ]);
    button('New group').click();
    await settle(fixture);
    type(el.querySelector<HTMLInputElement>('input:not([type=checkbox])')!, 'Cash');
    el.querySelector<HTMLInputElement>('input[type=checkbox]')!.click();
    await settle(fixture);
    button('Save').click();
    await settle(fixture);

    expect(el.textContent).toContain('atm: refused: config: bad view');
  });

  it('saves a workflow on top of the revision it loaded', async () => {
    const { WorkflowEditor } = await import('./workflow-editor');
    const { fixture, el, button, sent } = await open(
      WorkflowEditor,
      [
        [api.getWorkflow, () => revision('atm')],
        [api.listWorkflowRevisions, () => []],
        [api.listWorkflows, () => ({ items: [workflow('atm')] })],
        [api.storeWorkflowConfig, () => ({ ...revision('atm', 'e2'), revision: 2 })],
      ],
      { workflowId: 'atm' },
    );
    type(await formText(el), '{"id":"atm","schemaVersion":10}');
    await settle(fixture);
    button('Save').click();
    await settle(fixture);
    expect(sent(api.storeWorkflowConfig)[0]).toMatchObject({ 'If-Match': 'e1' });
    expect(el.textContent).toContain('Saved as revision 2');
  });

  it('shows the audit trail, the usage and the AI model form', async () => {
    const { AuditSettings } = await import('./audit');
    const audit = await open(AuditSettings, [[api.listAuditChains, () => []]]);
    expect(audit.el.textContent).not.toContain('could not be loaded');
    TestBed.resetTestingModule();

    const { UsagePage } = await import('../usage/usage-page');
    const usage = await open(
      UsagePage,
      [
        [
          api.getUsage,
          () => ({ sessions: 0, totalSeconds: 0, users: [], days: [], pages: [], actions: [] }),
        ],
      ],
      { range: '7d' },
    );
    expect(usage.sent(api.getUsage)).toHaveLength(1);
    TestBed.resetTestingModule();

    const { AiModelSettings } = await import('./ai-model');
    const ai = await open(AiModelSettings, []);
    const address = () => ai.el.querySelector<HTMLInputElement>('input[type=url]')!.value;
    expect(ai.el.textContent).not.toContain('Claude');
    ai.button('A provider').click();
    await settle(ai.fixture);
    expect(address()).toContain('opencode.ai');
    assistSent.length = 0;
    ai.button('Check the model').click();
    await settle(ai.fixture);
    expect(assistSent[0].body).toMatchObject({ cloud: true });
    // The provider's address does not stay behind for a server of one's own.
    ai.button('Your own server').click();
    await settle(ai.fixture);
    expect(address()).toBe('');
    ai.button('Check the model').click();
    await settle(ai.fixture);
    expect(assistSent[1].body).toMatchObject({ cloud: false, baseUrl: '' });
  });

  it('picks a model size, checks the model and uses the size it suggests', async () => {
    assistSent.length = 0;
    const { AiModelSettings } = await import('./ai-model');
    const ai = await open(AiModelSettings, []);
    ai.button('Check the model').click();
    await settle(ai.fixture);
    expect(ai.el.textContent).toContain('misread the number');
    expect((assistSent[0].body as { profile: string }).profile).toBe('');
    ai.button('Use small').click();
    await settle(ai.fixture);
    const on = ai.el.querySelector('[role=radiogroup][aria-label="Model size"] .on')!;
    expect(on.textContent!.trim()).toBe('Small');
    expect(ai.el.textContent).toContain('one tool at a time');
  });

  it('sends the extra fields of a model, and forgets them for another place', async () => {
    assistSent.length = 0;
    const { AiModelSettings } = await import('./ai-model');
    const ai = await open(AiModelSettings, []);
    const field = () =>
      ai.el.querySelector<HTMLInputElement>('input[placeholder=\'{"temperature": 0}\']')!;
    field().value = ' {"temperature":0} ';
    field().dispatchEvent(new Event('input'));
    await settle(ai.fixture);
    ai.button('Check the model').click();
    await settle(ai.fixture);
    expect(assistSent[0].body).toMatchObject({ options: '{"temperature":0}' });
    ai.button('A provider').click();
    await settle(ai.fixture);
    expect(field().value).toBe('');
  });

  it('edits a vertical’s notes and starter questions, sending the version it read', async () => {
    const { AiPromptsSettings } = await import('./ai-prompts');
    const prompt = (preset: string, eTag = '"p0"') => ({
      preset,
      instructions: '',
      starters: null,
      version: 0,
      updatedBy: null,
      updatedAt: null,
      eTag,
    });
    const page = await open(AiPromptsSettings, [
      [
        api.listAssistantPrompts,
        () =>
          ['monitoring', 'schools', 'hotels', 'financial', 'real-estate', 'general'].map((p) =>
            prompt(p),
          ),
      ],
      [
        api.storeAssistantPrompt,
        (p: { preset: string; body: { instructions: string; starters: string[] | null } }) => ({
          ...prompt(p.preset, '"p1"'),
          ...p.body,
          version: 1,
        }),
      ],
      [api.listAssistantFeedback, () => ({ total: 0, up: 0, down: 0, items: [] })],
    ]);
    page.button('Hotels').click();
    await settle(page.fixture);
    expect(page.el.querySelector('pre')!.textContent).toContain('booked nights');
    type(page.el.querySelector<HTMLTextAreaElement>('textarea')!, 'We have 120 rooms.');
    await settle(page.fixture);
    page.button('Save').click();
    await settle(page.fixture);
    const sent = page.sent(api.storeAssistantPrompt)[0] as {
      preset: string;
      'If-Match': string;
      body: { instructions: string };
    };
    expect(sent.preset).toBe('hotels');
    expect(sent['If-Match']).toBe('"p0"');
    expect(sent.body.instructions).toBe('We have 120 rooms.');
  });

  it('sends one request id for a run, however often Start is pressed', async () => {
    const { RunsPage } = await import('../runs/runs-page');
    const { fixture, el, button, sent } = await open(RunsPage, [
      [api.listWork, () => ({ total: 0, items: [] })],
      [api.listWorkflows, () => ({ items: [workflow('atm')] })],
      [api.listAgents, () => []],
      [
        api.createWork,
        () => {
          throw new HttpErrorResponse({ status: 500 });
        },
      ],
    ]);
    button('New run').click();
    await settle(fixture);
    const select = el.querySelector('select')!;
    select.value = 'atm';
    select.dispatchEvent(new Event('change'));
    el.querySelector('textarea')!.value = '/data/a.zip';
    for (let i = 0; i < 2; i++) {
      button('Start run').click();
      await settle(fixture);
    }
    const ids = sent(api.createWork).map((p) => (p['body'] as { requestId: string }).requestId);
    expect(ids).toHaveLength(2);
    expect(ids[0]).toBe(ids[1]);
    expect(el.textContent).toContain('The run could not be started.');
  });

  it('starts a run of a source workflow without archives', async () => {
    const { RunsPage } = await import('../runs/runs-page');
    const { fixture, el, button, sent } = await open(RunsPage, [
      [api.listWork, () => ({ total: 0, items: [] })],
      [api.listWorkflows, () => ({ items: [{ ...workflow('orders'), source: 'api' }] })],
      [api.listAgents, () => []],
      [api.createWork, () => ({ ...work('pending'), workflowId: 'orders', archives: [] })],
    ]);
    button('New run').click();
    await settle(fixture);
    const select = el.querySelector('select')!;
    select.value = 'orders';
    select.dispatchEvent(new Event('change'));
    await settle(fixture);
    expect(el.textContent).toContain('it takes no archives');
    button('Start run').click();
    await settle(fixture);
    expect(sent(api.createWork)).toMatchObject([
      { body: { workflowId: 'orders', archives: null } },
    ]);
  });

  it('forgets the position of a source only when no run reads it', async () => {
    const { WorkflowEditor } = await import('./workflow-editor');
    let reading = true;
    const { fixture, el, button, sent } = await open(
      WorkflowEditor,
      [
        [
          api.getWorkflow,
          () => ({ ...revision('orders'), config: { id: 'orders', source: { kind: 'api' } } }),
        ],
        [api.listWorkflowRevisions, () => []],
        [api.listWorkflows, () => ({ items: [{ ...workflow('orders'), source: 'api' }] })],
        [
          api.getWorkflowSource,
          () => ({
            workflowId: 'orders',
            cursor: 'i:secret-id-42',
            cursorAgentId: 'agent-7',
            savedAt: '2026-01-01T00:00:00Z',
          }),
        ],
        [
          api.resetWorkflowSourceCursor,
          () => {
            if (reading) throw new HttpErrorResponse({ status: 409 });
          },
        ],
      ],
      { workflowId: 'orders' },
    );
    const asked = vi.spyOn(window, 'confirm').mockReturnValue(true);
    expect(el.textContent).toContain('agent-7');
    expect(el.textContent).not.toContain('secret-id-42');
    button('Read everything again').click();
    await settle(fixture);
    expect(el.textContent).toContain('A run is reading the source now');
    reading = false;
    button('Read everything again').click();
    await settle(fixture);
    expect(el.textContent).toContain('The next run reads the whole source');
    expect(sent(api.resetWorkflowSourceCursor)).toHaveLength(2);
    expect(button('Test in sandbox')).toBeUndefined();
    asked.mockRestore();
  });

  it('lists the runs an agent started by itself in the queue while they go on', async () => {
    const { RunsPage } = await import('../runs/runs-page');
    const run = { runId: '01RUNNING', workflowId: 'atm', agentId: 'agent-1', rowCount: 1200 };
    const { fixture, el, button, sent } = await open(RunsPage, [
      [api.listWork, () => ({ total: 0, items: [] })],
      [api.listRuns, () => ({ total: 1, items: [{ ...run, createdAt: '2026-01-01T00:00:00Z' }] })],
    ]);
    expect(el.textContent).toContain('1,200 rows');
    expect(el.textContent).not.toContain('No runs yet.');
    expect(sent(api.listRuns)[0]).toEqual({ Active: true, PageSize: 100 });
    button('Running').click();
    await settle(fixture);
    expect(el.textContent).toContain('1,200 rows');
  });

  it('shows the state of an unfinished run in history before the first check for active runs', async () => {
    const { RunsPage } = await import('../runs/runs-page');
    const run = { workflowId: 'atm', agentId: 'agent-1', rowCount: 1, status: 'running' };
    const { el } = await open(
      RunsPage,
      [
        [api.listWork, () => ({ total: 0, items: [] })],
        [
          api.listRuns,
          () => ({
            total: 2,
            items: [
              { ...run, runId: '01NEW', createdAt: new Date().toISOString() },
              { ...run, runId: '01OLD', createdAt: '2026-01-01T00:00:00Z' },
            ],
          }),
        ],
      ],
      { view: 'history' },
    );
    const states = [...el.querySelectorAll('td[data-label="Status"]')].map((c) =>
      c.textContent!.trim(),
    );
    expect(states).toEqual(['Running', 'stopped']);
  });

  it('cancels and retries a run', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { RunDetail } = await import('../runs/run-detail');
    const running = await open(
      RunDetail,
      [
        [api.getWork, () => work('pending')],
        [api.cancelWork, () => ({ ...work('cancelled'), finishedAt: '2026-01-01T00:01:00Z' })],
        [api.retryWork, () => ({ ...work('pending'), workId: 'w2' })],
      ],
      { workId: 'w1' },
    );
    running.button('Cancel').click();
    await settle(running.fixture);
    expect(running.sent(api.cancelWork)).toEqual([{ workId: 'w1' }]);

    running.button('again').click();
    await settle(running.fixture);
    expect(running.sent(api.retryWork)).toEqual([{ workId: 'w1' }]);
  });

  it('saves a new sandbox workflow only if the id is free', async () => {
    const { SandboxPage } = await import('../sandbox/sandbox-page');
    const { fixture, el, button, sent } = await open(SandboxPage, [
      [api.getSandboxStatus, () => ({ available: true, maxUploadBytes: 1000, agentVersions: [] })],
      [api.listWorkflows, () => ({ items: [] })],
      [api.storeWorkflowConfig, () => revision('mine')],
    ]);
    // The editor is CodeMirror, which jsdom cannot type into: send what it sends.
    const { SandboxPageBloc } = await import('../sandbox/sandbox-page.bloc');
    const bloc = fixture.debugElement.injector.get(SandboxPageBloc);
    bloc.add({ type: 'edited', edit: { text: '{"id":"mine"}' } });
    await settle(fixture);
    button('Save as workflow').click();
    await settle(fixture);
    el.querySelector<HTMLButtonElement>('.save-body button.primary')!.click();
    await settle(fixture);
    expect(sent(api.storeWorkflowConfig)[0]).toMatchObject({
      workflowId: 'mine',
      'If-None-Match': '*',
    });
    expect(el.textContent).toContain('Saved as revision 1 of mine');
  });

  it('draws the license pages', async () => {
    const { LicensesSettings } = await import('./licenses');
    const settings = await open(LicensesSettings, []);
    expect(settings.el.textContent!.length).toBeGreaterThan(0);
    TestBed.resetTestingModule();

    const { LicensePage } = await import('../license/license-page');
    const page = await open(LicensePage, []);
    expect(page.el.textContent!.length).toBeGreaterThan(0);
  });

  it('reads audit entries once while one is opened as JSON', async () => {
    const { AuditSettings } = await import('./audit');
    const { fixture, sent } = await open(AuditSettings, [
      [api.listAuditChains, () => []],
      [api.listAuditEntries, () => ({ total: 0, items: [] })],
    ]);
    const { AuditBloc } = await import('./audit.bloc');
    const bloc = fixture.debugElement.injector.get(AuditBloc);
    bloc.add({ type: 'agentPicked', agentId: 'a1' });
    await settle(fixture);
    bloc.add({ type: 'rawToggled', seq: 1 });
    await settle(fixture);
    expect(sent(api.listAuditEntries)).toHaveLength(1);
  });

  it('keeps a typed threshold and saves it', async () => {
    const { WorkflowThresholds } = await import('./workflow-thresholds');
    const { fixture, el, button, sent } = await open(
      WorkflowThresholds,
      [
        [api.listWorkflows, () => ({ items: [workflow('atm')] })],
        [api.storeWorkflowThresholds, () => ({})],
      ],
      { workflowId: 'atm' },
    );
    const ratio = el.querySelector<HTMLInputElement>('input')!;
    type(ratio, '4');
    await settle(fixture);
    expect(ratio.value).toBe('4');
    button('Save').click();
    await settle(fixture);
    el.querySelector('form')!.dispatchEvent(new Event('submit'));
    await settle(fixture);
    expect(sent(api.storeWorkflowThresholds)[0]).toMatchObject({
      body: { thresholds: { eventsRatio: 4 } },
    });
    expect(sent(api.listWorkflows)).toHaveLength(1);
  });

  it('asks for a comparison once, however much is typed', async () => {
    const { WorkflowEditor } = await import('./workflow-editor');
    const { fixture, el, sent } = await open(
      WorkflowEditor,
      [
        [api.getWorkflow, () => ({ ...revision('atm'), revision: 2 })],
        [api.listWorkflowRevisions, () => []],
        [api.listWorkflows, () => ({ items: [workflow('atm')] })],
        [api.diffWorkflowRevisions, () => []],
      ],
      { workflowId: 'atm' },
    );
    const { EditorBloc } = await import('./workflow-editor.bloc');
    const bloc = fixture.debugElement.injector.get(EditorBloc);
    bloc.add({ type: 'compareToggled', revision: 1 });
    await settle(fixture);
    type(await formText(el), '{"id":"atm"}');
    await settle(fixture);
    expect(sent(api.diffWorkflowRevisions)).toHaveLength(1);
  });

  it('reads the workflows again after a write, also a refused one', async () => {
    let refuse = false;
    const invoke = vi.fn(async (fn: unknown) => {
      if (fn === api.listWorkflows) return { items: [] };
      if (refuse) throw new HttpErrorResponse({ status: 403 });
      return {};
    });
    TestBed.configureTestingModule({
      providers: [{ provide: Api, useValue: { invoke } }],
    });
    const { WorkflowsRepository } = await import('../data/workflows.repository');
    const repo = TestBed.inject(WorkflowsRepository);
    const reads = () => invoke.mock.calls.filter((c) => c[0] === api.listWorkflows).length;

    await repo.workflows();
    await repo.storeThresholds('atm', {});
    await repo.workflows();
    expect(reads()).toBe(2);

    refuse = true;
    await expect(repo.storeThresholds('atm', {})).rejects.toBeDefined();
    await repo.workflows();
    expect(reads()).toBe(3);
  });
});
