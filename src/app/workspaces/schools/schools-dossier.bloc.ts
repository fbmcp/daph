// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Bloc } from '../../core/bloc/bloc';
import { RecordsRepository } from '../../data/records.repository';
import { loaded } from '../shared/query-read';
import { WorkspaceDef } from '../shared/workspace-resolver';

export type DossierRow = Awaited<ReturnType<RecordsRepository['rows']>>['items'][number];

export interface DossierState {
  workspace: WorkspaceDef | null;
  subjectField: string;
  subject: string;
}

export type DossierEvent = {
  type: 'opened';
  workspace: WorkspaceDef;
  subjectField: string;
  subject: string;
};

/** One subject's rows in every workflow of the workspace. */
@Injectable()
export class SchoolsDossierBloc extends Bloc<DossierEvent, DossierState> {
  private readonly records = inject(RecordsRepository);

  private readonly params = computed(() => {
    const { workspace, subjectField, subject } = this.state();
    return workspace ? { workflows: workspace.workflows, subjectField, subject } : undefined;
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
              const page = await this.records.rows({
                Workflow: w.dto.id,
                Attrs: attrs,
                PageSize: 50,
              });
              const title = w.dto.description?.split(':')[0] ?? w.dto.id;
              return { ...section, title, rows: page.items };
            } catch {
              // A workflow without that field shows no records.
              return { ...section, title: w.dto.id, rows: [] as DossierRow[] };
            }
          }),
        );
      },
    }),
  );
  readonly sections = computed(() => this.read.value() ?? []);
  readonly loading = this.read.loading;

  constructor() {
    super({ workspace: null, subjectField: '', subject: '' });
  }

  protected reduce(state: DossierState, event: DossierEvent): DossierState {
    const { workspace, subjectField, subject } = event;
    return state.workspace === workspace &&
      state.subjectField === subjectField &&
      state.subject === subject
      ? state
      : { workspace, subjectField, subject };
  }
}
