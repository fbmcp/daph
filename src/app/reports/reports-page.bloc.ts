// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Router } from '@angular/router';
import { Bloc } from '../core/bloc/bloc';
import { problemMessage } from '../data/problem';
import { ReportDocumentsRepository } from '../data/report-documents.repository';
import { WorkspaceStore } from '../workspaces/shared/workspace-store';
import { emptyReport, fromTemplate, ReportTemplate, TEMPLATES } from './report-blocks';

export interface ReportsState {
  creating: boolean;
  error: string | null;
}

export type ReportsEvent =
  | { type: 'blankPicked' }
  | { type: 'templatePicked'; template: ReportTemplate }
  | { type: 'createFailed'; message: string }
  | { type: 'deleted'; id: string };

/** The reports list: the user's and those shared with everyone, and the templates to start one from. */
@Injectable()
export class ReportsPageBloc extends Bloc<ReportsEvent, ReportsState> {
  private readonly repo = inject(ReportDocumentsRepository);
  private readonly router = inject(Router);
  private readonly workspaces = inject(WorkspaceStore);

  readonly list = resource({ loader: () => this.repo.list() });
  readonly mine = computed(() =>
    this.list.hasValue() ? this.list.value().filter((r) => r.mine) : [],
  );
  readonly shared = computed(() =>
    this.list.hasValue() ? this.list.value().filter((r) => !r.mine) : [],
  );
  /** The templates of the verticals this installation has, then the general one. */
  readonly templates = computed(() => {
    const presets = new Set(this.workspaces.workspaces().map((w) => w.preset as string));
    return TEMPLATES.filter((t) => t.preset === null || presets.has(t.preset));
  });

  constructor() {
    super({ creating: false, error: null });
    this.workspaces.refresh();
  }

  protected reduce(state: ReportsState, event: ReportsEvent): ReportsState {
    switch (event.type) {
      case 'blankPicked':
      case 'templatePicked':
        return { creating: true, error: null };
      case 'createFailed':
        return { creating: false, error: event.message };
      case 'deleted':
        return state;
    }
  }

  protected override handle(event: ReportsEvent): void {
    if (event.type === 'blankPicked') void this.create(emptyReport('New report'));
    if (event.type === 'templatePicked') void this.create(fromTemplate(event.template));
    if (event.type === 'deleted') void this.repo.delete(event.id).then(() => this.list.reload());
  }

  private async create(content: Parameters<ReportDocumentsRepository['create']>[0]): Promise<void> {
    try {
      const r = await this.repo.create(content);
      await this.router.navigate(['/reports', r.id]);
    } catch (e) {
      this.add({
        type: 'createFailed',
        message: problemMessage(e, 'The report could not be made.', {
          409: 'You have the most reports allowed (100). Delete one first.',
        }),
      });
    }
  }
}
