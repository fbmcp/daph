// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AssistEvent } from '../ai/assist';
import { TileLoader } from '../dashboards/tile-loader';
import { AssistRepository } from '../data/assist.repository';
import type { ReportContent, ReportDocument } from '../data/models/reports';
import { ReportDocumentsRepository } from '../data/report-documents.repository';
import { heading, paragraph } from './report-blocks';
import { ReportEditorBloc } from './report-editor.bloc';

const doc = (over: Partial<ReportDocument> = {}): ReportDocument => ({
  id: 'r1',
  title: 'New report',
  preset: 'hotels',
  range: 'last_30d',
  from: null,
  to: null,
  blocks: [],
  status: 'draft',
  finalizedAt: null,
  visibility: 'private',
  mine: true,
  ownerName: 'Ann',
  eTag: '"r1"',
  createdAt: '',
  updatedAt: '',
  ...over,
});

async function* events(list: AssistEvent[]): AsyncIterable<AssistEvent> {
  for (const e of list) yield e;
}

function setup(
  report: ReportDocument,
  answers: (extras: { mode?: string; section?: { heading: string } }) => AssistEvent[] = () => [],
) {
  const saved: ReportContent[] = [];
  const repo = {
    get: vi.fn(async () => report),
    update: vi.fn(async (_id: string, c: ReportContent, eTag: string) => {
      saved.push(c);
      return { ...report, ...c, eTag: eTag + '+' };
    }),
    create: vi.fn(),
    delete: vi.fn(),
    list: vi.fn(async () => []),
  };
  const asked: { mode?: string; section?: { heading: string } }[] = [];
  const assist = {
    info: vi.fn(async () => ({ sectionsAtOnce: 2 })),
    chat: vi.fn(
      (
        _m: unknown,
        _d: unknown,
        _c: string,
        _s: AbortSignal,
        extras: { mode?: string; section?: { heading: string } },
      ) => {
        asked.push(extras);
        return events(answers(extras));
      },
    ),
  };
  const tiles = {
    load: vi.fn(async () => ({
      kind: 'total',
      range: { from: 0, to: 1, days: 1, label: '' },
      total: { total: 9, previous: null, days: [] },
    })),
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter([]),
      ReportEditorBloc,
      { provide: ReportDocumentsRepository, useValue: repo },
      { provide: AssistRepository, useValue: assist },
      { provide: TileLoader, useValue: tiles },
    ],
  });
  const bloc = TestBed.inject(ReportEditorBloc);
  return { bloc, repo, saved, asked, tiles };
}

describe('ReportEditorBloc', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] }));
  afterEach(() => vi.useRealTimers());

  it('loads the report and saves shortly after the last edit, on top of the version read', async () => {
    const { bloc, repo, saved } = setup(doc());
    bloc.add({ type: 'opened', id: 'r1' });
    await vi.runAllTimersAsync();
    expect(bloc.report()?.id).toBe('r1');
    bloc.add({ type: 'titleEdited', title: 'Occupancy' });
    bloc.add({ type: 'blockAdded', kind: 'heading', after: null });
    expect(repo.update).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1300);
    expect(repo.update).toHaveBeenCalledTimes(1);
    expect(repo.update.mock.calls[0][2]).toBe('"r1"');
    expect(saved[0].title).toBe('Occupancy');
    expect(saved[0].blocks).toHaveLength(1);
    expect(bloc.state().dirty).toBe(false);
    expect(bloc.report()?.eTag).toBe('"r1"+');
  });

  it('stops saving after someone else saved the report', async () => {
    const { bloc, repo } = setup(doc());
    repo.update.mockRejectedValueOnce(new HttpErrorResponse({ status: 412 }));
    bloc.add({ type: 'opened', id: 'r1' });
    await vi.runAllTimersAsync();
    bloc.add({ type: 'titleEdited', title: 'A' });
    await vi.advanceTimersByTimeAsync(1300);
    expect(bloc.state().conflict).toBe(true);
    expect(bloc.state().notice).toContain('changed somewhere else');
    bloc.add({ type: 'titleEdited', title: 'B' });
    await vi.advanceTimersByTimeAsync(3000);
    expect(repo.update).toHaveBeenCalledTimes(1);
  });

  it('applies the period to every chart', async () => {
    const chart = {
      id: 'c',
      type: 'chart' as const,
      spec: { kind: 'total', title: 'T', range: 'last_7d' } as never,
    };
    const { bloc } = setup(doc({ blocks: [chart] }));
    bloc.add({ type: 'opened', id: 'r1' });
    await vi.runAllTimersAsync();
    bloc.add({ type: 'periodPicked', range: 'last_90d' });
    expect(bloc.report()?.range).toBe('last_90d');
    expect(bloc.report()?.blocks[0].spec?.range).toBe('last_90d');
  });

  it('drafts an outline, then writes each section in place', async () => {
    const { bloc, asked } = setup(doc(), (x) =>
      x.mode === 'outline'
        ? [
            {
              type: 'outline',
              outline: {
                title: 'March',
                sections: [
                  { heading: 'Summary', ask: 'What changed?' },
                  { heading: 'Channels', ask: 'Which?' },
                ],
              },
            },
            { type: 'done' },
          ]
        : [
            {
              type: 'tile',
              tile: {
                id: 't1',
                spec: { kind: 'total', title: 'Rev', range: 'last_7d' } as never,
                width: 6,
              },
            },
            {
              type: 'section',
              text: `About ${x.section?.heading}`,
              tiles: x.section?.heading === 'Channels' ? ['t1'] : [],
              sources: ['read'],
            },
            { type: 'done' },
          ],
    );
    bloc.add({ type: 'opened', id: 'r1' });
    await vi.runAllTimersAsync();
    bloc.add({ type: 'draftRequested', brief: '' });
    await vi.runAllTimersAsync();
    expect(bloc.state().draft.phase).toBe('outline');
    bloc.add({ type: 'outlineAccepted' });
    expect(bloc.report()?.title).toBe('March');
    await vi.runAllTimersAsync();
    const blocks = bloc.report()!.blocks;
    expect(blocks.map((b) => b.type)).toEqual(['heading', 'text', 'heading', 'text', 'chart']);
    expect(blocks[1]).toMatchObject({ text: 'About Summary', ai: true, sources: ['read'] });
    expect(blocks[4].spec?.range).toBe('last_30d');
    expect(asked.filter((a) => a.mode === 'section').map((a) => a.section?.heading)).toEqual([
      'Summary',
      'Channels',
    ]);
    expect(bloc.state().draft.phase).toBe('idle');
  });

  it('reports sections that could not be written', async () => {
    const { bloc } = setup(doc({ blocks: [heading('One'), paragraph('')] }), () => [
      { type: 'done' },
    ]);
    bloc.add({ type: 'opened', id: 'r1' });
    await vi.runAllTimersAsync();
    bloc.add({ type: 'emptySectionsDrafted' });
    await vi.runAllTimersAsync();
    expect(bloc.state().notice).toContain('One');
    expect(bloc.state().draft.phase).toBe('idle');
  });

  it('freezes the numbers on finalise and marks assistant text when they are read again', async () => {
    const chart = { id: 'c', type: 'chart' as const, spec: { kind: 'total', title: 'T' } as never };
    const ai = { ...paragraph('Up 5%', true), id: 'p' };
    const { bloc, tiles } = setup(doc({ blocks: [chart, ai] }));
    bloc.add({ type: 'opened', id: 'r1' });
    await vi.runAllTimersAsync();
    bloc.add({ type: 'finaliseRequested' });
    await vi.runAllTimersAsync();
    expect(bloc.final()).toBe(true);
    expect(bloc.report()?.blocks[0].snapshot).toMatchObject({ shape: 'number', value: 9 });
    expect(bloc.report()?.blocks[1].stale).toBeFalsy();
    bloc.add({ type: 'numbersRequested' });
    await vi.runAllTimersAsync();
    expect(tiles.load).toHaveBeenCalledTimes(2);
    expect(bloc.final()).toBe(false);
    expect(bloc.report()?.blocks[1].stale).toBe(true);
  });

  it('replaces a paragraph with its rewrite', async () => {
    const { bloc, asked } = setup(doc({ blocks: [{ ...paragraph('Long text'), id: 'p' }] }), () => [
      { type: 'text', delta: 'Short' },
      { type: 'done' },
    ]);
    bloc.add({ type: 'opened', id: 'r1' });
    await vi.runAllTimersAsync();
    bloc.add({ type: 'rewriteRequested', id: 'p', how: 'shorter' });
    await vi.runAllTimersAsync();
    expect(asked[0].mode).toBe('rewrite');
    expect(bloc.report()?.blocks[0]).toMatchObject({ text: 'Short', ai: true });
    expect(bloc.state().rewriting).toBeNull();
  });

  it('is read-only for a report someone else shared', async () => {
    const { bloc, repo } = setup(doc({ mine: false }));
    bloc.add({ type: 'opened', id: 'r1' });
    await vi.runAllTimersAsync();
    expect(bloc.editable()).toBe(false);
    bloc.add({ type: 'titleEdited', title: 'x' });
    await vi.advanceTimersByTimeAsync(2000);
    expect(repo.update).not.toHaveBeenCalled();
  });
});
