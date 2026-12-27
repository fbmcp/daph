// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, linkedSignal, resource } from '@angular/core';
import { Bloc } from '../../core/bloc/bloc';
import { firstRows } from '../../data/pages';
import { RecordsRepository } from '../../data/records.repository';
import { loaded } from '../shared/query-read';
import { WorkspaceDef } from '../shared/workspace-resolver';

export type DossierRow = Awaited<ReturnType<RecordsRepository['rows']>>['items'][number];

interface Section {
  workflowId: string;
  role?: string;
  title: string;
  rows: DossierRow[];
  total: number;
}

export interface DossierState {
  workspace: WorkspaceDef | null;
  subjectField: string;
  subject: string;
  /** How many of a workflow's records are read. */
  count: number;
}

export type DossierEvent =
  | { type: 'opened'; workspace: WorkspaceDef; subjectField: string; subject: string }
  | { type: 'morePressed' };

const FIRST_RECORDS = 20;

/** One subject's rows in every workflow of the workspace. */
@Injectable()
export class SchoolsDossierBloc extends Bloc<DossierEvent, DossierState> {
  private readonly records = inject(RecordsRepository);

  private readonly params = computed(() => {
    const { workspace, subjectField, subject, count } = this.state();
    return workspace ? { workflows: workspace.workflows, subjectField, subject, count } : undefined;
  });

  private readonly read = loaded(
    resource({
      params: () => this.params(),
      loader: ({ params }) => {
        const attrs = JSON.stringify({ [params.subjectField]: params.subject });
        return Promise.all(
          params.workflows.map(async (w) => {
            const section = { workflowId: w.dto.id, role: w.role };
            try {
              const page = await firstRows(params.count, async (Page, PageSize) => {
                const r = await this.records.rows({
                  Workflow: w.dto.id,
                  Attrs: attrs,
                  Page,
                  PageSize,
                });
                return { items: r.items, total: Number(r.total) };
              });
              const title = w.dto.description?.split(':')[0] ?? w.dto.id;
              return { ...section, title, rows: page.items, total: page.total };
            } catch {
              // A workflow without that field shows no records.
              return { ...section, title: w.dto.id, rows: [] as DossierRow[], total: 0 };
            }
          }),
        );
      },
    }),
  );
  /** The sections stay while more records are read; another subject starts empty. */
  readonly sections = linkedSignal<{ subject: string; now?: Section[] }, Section[]>({
    source: () => ({ subject: this.state().subject, now: this.read.value() }),
    computation: (s, before) => s.now ?? (before?.source.subject === s.subject ? before.value : []),
  });
  readonly loading = computed(() => this.read.loading() && !this.sections().length);
  readonly loadingMore = computed(() => this.read.loading() && !!this.sections().length);

  constructor() {
    super({ workspace: null, subjectField: '', subject: '', count: FIRST_RECORDS });
  }

  protected reduce(state: DossierState, event: DossierEvent): DossierState {
    if (event.type === 'morePressed') return { ...state, count: state.count * 2 };
    const { workspace, subjectField, subject } = event;
    return state.workspace === workspace &&
      state.subjectField === subjectField &&
      state.subject === subject
      ? state
      : { workspace, subjectField, subject, count: FIRST_RECORDS };
  }
}
