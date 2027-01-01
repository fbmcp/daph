// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { AuthState } from '../../core/auth';
import type { Workflow } from '../../data/models/workflows';
import { RequestCache } from '../../data/request-cache';
import { WorkflowsRepository } from '../../data/workflows.repository';
import { accessOf } from '../../testing/access';
import { WorkspaceStore } from './workspace-store';

const wf = (id: string) => ({ id, dataset: {} }) as unknown as Workflow;

describe('WorkspaceStore', () => {
  it('keeps the last list while a new one is read, so an open page is not blanked', async () => {
    const version = signal(0);
    const answers: ((list: Workflow[]) => void)[] = [];
    TestBed.configureTestingModule({
      providers: [
        accessOf('viewer'),
        { provide: AuthState, useValue: { signedIn: signal(true) } },
        { provide: RequestCache, useValue: { version } },
        {
          provide: WorkflowsRepository,
          useValue: { workflows: () => new Promise<Workflow[]>((r) => answers.push(r)) },
        },
      ],
    });
    const store = TestBed.inject(WorkspaceStore);
    const settle = async () => {
      TestBed.tick();
      await new Promise((r) => setTimeout(r));
      TestBed.tick();
    };
    await settle();
    expect(store.list.hasValue()).toBe(false);
    answers[0]([wf('a')]);
    await settle();
    expect(store.list.value()?.map((w) => w.id)).toEqual(['a']);

    version.set(1);
    await settle();
    expect(answers.length).toBe(2);
    expect(store.list.value()?.map((w) => w.id)).toEqual(['a']);

    answers[1]([wf('a'), wf('b')]);
    await settle();
    expect(store.list.value()?.map((w) => w.id)).toEqual(['a', 'b']);
  });
});
