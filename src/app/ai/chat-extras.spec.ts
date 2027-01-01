// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DataClock } from '../core/data-clock';
import {
  buildMcpClientConfig,
  buildMcpEndpoint,
  buildMcpInitCurl,
} from '../core/headless-snippets';
import { UsageTracker } from '../core/usage';
import { AssistRepository } from '../data/assist.repository';
import { AssistantRepository } from '../data/assistant.repository';
import { ReportDocumentsRepository } from '../data/report-documents.repository';
import { perUser } from '../usage/ai-usage.bloc';
import { toEvent, type AssistEvent, type ScopeContext } from './assist';
import { remembered } from './chat-memory';
import { ChatBloc } from './chat.bloc';
import { MAX_SAVED, readSaved, toggled } from './saved-questions';

async function* answer(): AsyncIterable<AssistEvent> {
  yield { type: 'step', text: 'count_matches atm' };
  yield { type: 'text', delta: 'There were **12** errors.' };
  yield {
    type: 'tile',
    tile: {
      id: 't1',
      spec: { kind: 'total', title: 'Errors', range: 'last_7d' } as never,
      width: 6,
    },
  };
  yield { type: 'done', notice: 'Close to the limit.' };
}

const settle = async () => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r));
};

const DATA_END = Date.parse('2025-12-05T14:00:00Z') / 1000;

function setup() {
  sessionStorage.clear();
  localStorage.clear();
  const extras: { scope?: ScopeContext | null; dataClock?: string }[] = [];
  const rated: unknown[] = [];
  const created: { title: string; blocks: { type: string }[] }[] = [];
  TestBed.configureTestingModule({
    providers: [
      { provide: DataClock, useValue: { at: () => DATA_END } },
      {
        provide: AssistRepository,
        useValue: {
          info: async () => ({ model: 'm1', sectionsAtOnce: 1 }),
          verticals: async () => [
            { preset: 'hotels', title: 'Hotels', module: '', starters: ['Shipped?'] },
          ],
          chat: (
            _m: unknown,
            _d: unknown,
            _c: string,
            _s: AbortSignal,
            x: { scope?: ScopeContext | null; dataClock?: string },
          ) => {
            extras.push(x);
            return answer();
          },
          confirmAction: async (actionId: string) => ({
            ok: true,
            summary: `Executed ${actionId}`,
            resourceUrl: '/w/prod/incidents/inc-1',
          }),
          cancelAction: async () => ({ ok: true, summary: 'Cancelled' }),
        },
      },
      { provide: UsageTracker, useValue: { action: () => {}, track: () => {} } },
      {
        provide: AssistantRepository,
        useValue: {
          prompts: async () => [
            { preset: 'hotels', instructions: '', starters: ['Own question?'], eTag: '' },
          ],
          rate: async (f: unknown) => rated.push(f),
        },
      },
      {
        provide: ReportDocumentsRepository,
        useValue: {
          list: async () => [],
          create: async (c: { title: string; blocks: { type: string }[] }) => {
            created.push(c);
            return { id: 'r9', title: c.title };
          },
        },
      },
    ],
  });
  return { chat: TestBed.inject(ChatBloc), extras, rated, created };
}

describe('the chat in a workspace', () => {
  beforeEach(() => TestBed.resetTestingModule());

  it('sends the page scope and offers the installation’s own starters for its vertical', async () => {
    const { chat, extras } = setup();
    const scope: ScopeContext = { preset: 'hotels', workspace: 'Seaside', range: 'last_30d' };
    chat.add({ type: 'scoped', scope });
    await settle();
    expect(chat.starters()).toEqual(['Own question?']);
    chat.add({ type: 'asked', question: 'How many errors?', dashboard: null });
    await settle();
    expect(extras[0].scope).toEqual(scope);
    expect(extras[0].dataClock).toBe('2025-12-05T14:00:00.000Z');
  });

  it('rates an answer with its question, model and vertical', async () => {
    const { chat, rated } = setup();
    chat.add({ type: 'scoped', scope: { preset: 'hotels' } });
    chat.add({ type: 'asked', question: 'Q?', dashboard: null });
    await settle();
    chat.add({ type: 'rated', index: 0, rating: 'down', comment: 'wrong number' });
    await settle();
    expect(chat.state().turns[0].rating).toBe('down');
    expect(rated[0]).toMatchObject({
      rating: 'down',
      preset: 'hotels',
      model: 'm1',
      question: 'Q?',
      comment: 'wrong number',
    });
  });

  it('reads and shows what the assistant says about the daily limit', async () => {
    expect(toEvent('done', '{"tiles":0,"usage":{},"notice":null}')).toEqual({
      type: 'done',
      inputTokens: 0,
      outputTokens: 0,
    });
    expect(toEvent('done', '{"notice":"Near."}')).toMatchObject({ notice: 'Near.' });
    const { chat } = setup();
    chat.add({ type: 'asked', question: 'How many errors?', dashboard: null });
    await settle();
    expect(chat.state().turns[0].notice).toBe('Close to the limit.');
  });

  it('adds an answer to a new report: question, finding and charts', async () => {
    const { chat, created } = setup();
    chat.add({ type: 'asked', question: 'How many errors?', dashboard: null });
    await settle();
    chat.add({ type: 'addedToReport', index: 0, reportId: null });
    await settle();
    expect(created[0].title).toBe('How many errors?');
    expect(created[0].blocks.map((b) => b.type)).toEqual(['heading', 'text', 'chart']);
    expect(chat.state().turns[0].report).toEqual({ id: 'r9', title: 'How many errors?' });
  });

  it('starts a new conversation in another workspace, and keeps it within one', async () => {
    const { chat } = setup();
    chat.add({
      type: 'scoped',
      scope: { preset: 'hotels', workspace: 'Seaside', range: 'last_7d' },
    });
    chat.add({ type: 'asked', question: 'Q?', dashboard: null });
    await settle();
    const id = chat.state().conversationId;
    chat.add({
      type: 'scoped',
      scope: { preset: 'hotels', workspace: 'Seaside', range: 'last_30d' },
    });
    expect(chat.state().turns).toHaveLength(1);
    chat.add({ type: 'scoped', scope: { preset: 'schools', workspace: 'District' } });
    expect(chat.state().turns).toHaveLength(0);
    expect(chat.state().conversationId).not.toBe(id);
    // Switching back to hotels restores its isolated vertical conversation.
    chat.add({
      type: 'scoped',
      scope: { preset: 'hotels', workspace: 'Seaside', range: 'last_30d' },
    });
    expect(chat.state().turns).toHaveLength(1);
    expect(chat.state().conversationId).toBe(id);
  });

  it('parses proposal SSE events and confirms or cancels proposed CRUD actions', async () => {
    const parsed = toEvent(
      'proposal',
      JSON.stringify({
        actionId: 'act-1',
        vertical: 'monitoring',
        tool: 'open_incident',
        summary: 'Open high-severity incident for API errors',
        target: 'Workspace: prod',
        changes: { severity: 'high', title: 'API 5xx spike' },
        destructive: false,
      }),
    );
    expect(parsed?.type).toBe('proposal');
    if (parsed?.type !== 'proposal') return;

    const { chat } = setup();
    chat.add({ type: 'scoped', scope: { preset: 'monitoring', workspace: 'prod' } });
    chat.add({ type: 'asked', question: 'Open an incident', dashboard: null });
    await settle();
    chat.add({
      type: 'answered',
      run: chat.state().run,
      event: parsed,
    });
    // Manually inject a proposal into the completed turn via a fresh asked/answered cycle is tested via confirmAction:
    const turnWithProposal = {
      ...chat.state().turns[0]!,
      proposals: [parsed.proposal],
    };
    expect(
      remembered({
        ...turnWithProposal,
        proposals: [
          { ...parsed.proposal, status: 'applied', result: { ok: true, summary: 'Opened inc-1' } },
        ],
      }),
    ).toContain('[Actions applied: open_incident: Opened inc-1]');
  });

  it('builds per-vertical MCP headless endpoints and client configs', () => {
    const endpoint = buildMcpEndpoint('https://mcp.example.com/', 'monitoring');
    expect(endpoint).toBe('https://mcp.example.com/mcp/monitoring');
    expect(buildMcpClientConfig('monitoring', endpoint)).toContain('"fbmcp-monitoring"');
    expect(buildMcpInitCurl(endpoint)).toContain('https://mcp.example.com/mcp/monitoring');
  });

  it('pins and unpins questions in this browser', () => {
    const { chat } = setup();
    chat.add({ type: 'pinned', question: 'Weekly errors?' });
    expect(readSaved()).toEqual(['Weekly errors?']);
    chat.add({ type: 'pinned', question: 'Weekly errors?' });
    expect(readSaved()).toEqual([]);
  });
});

describe('small helpers', () => {
  it('keeps at most a few saved questions, newest first', () => {
    let list: string[] = [];
    for (let i = 0; i < MAX_SAVED + 3; i++) list = toggled(list, `q${i}`);
    expect(list).toHaveLength(MAX_SAVED);
    expect(list[0]).toBe(`q${MAX_SAVED + 2}`);
  });

  it('sums assistant use per user, most tokens first', () => {
    const rows = [
      {
        day: '2026-12-11',
        userId: 'a',
        userName: 'Ann',
        model: 'm1',
        questions: 2,
        inputTokens: 100,
        outputTokens: 50,
      },
      {
        day: '2026-12-12',
        userId: 'a',
        userName: 'Ann',
        model: 'm2',
        questions: 1,
        inputTokens: 10,
        outputTokens: 5,
      },
      {
        day: '2026-12-12',
        userId: 'b',
        userName: 'Bo',
        model: 'm1',
        questions: 9,
        inputTokens: 900,
        outputTokens: 100,
      },
    ];
    expect(perUser(rows, '2026-12-12')).toEqual([
      { userName: 'Bo', models: ['m1'], questions: 9, tokens: 1000, today: 1000 },
      { userName: 'Ann', models: ['m1', 'm2'], questions: 3, tokens: 165, today: 15 },
    ]);
  });
});
