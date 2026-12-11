// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { RequestCache } from '../../data/request-cache';
import { WorkflowsRepository } from '../../data/workflows.repository';
import { resolveWorkspaces } from './workspace-resolver';

/** The workflows and the workspaces they make, read once for the whole app: the header and every page share them. */
@Injectable({ providedIn: 'root' })
export class WorkspaceStore {
  private readonly repo = inject(WorkflowsRepository);
  private readonly cache = inject(RequestCache);

  readonly list = resource({
    params: () => ({ v: this.cache.version() }),
    loader: () => this.repo.workflows(),
  });
  readonly workspaces = computed(() =>
    this.list.hasValue() ? resolveWorkspaces(this.list.value()) : [],
  );

  /**
   * Reads the list again when a page opens: a failed read gets a new try and a save made elsewhere shows up. The
   * request cache answers when nothing was written.
   */
  refresh(): void {
    this.list.reload();
  }
}
