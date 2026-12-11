// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { AuthState } from '../../core/auth';
import { RequestCache } from '../../data/request-cache';
import { WorkflowsRepository } from '../../data/workflows.repository';
import { resolveWorkspaces } from './workspace-resolver';

/** The workflows and the workspaces they make, read once for the whole app: the header and every page share them. */
@Injectable({ providedIn: 'root' })
export class WorkspaceStore {
  private readonly repo = inject(WorkflowsRepository);
  private readonly cache = inject(RequestCache);
  private readonly auth = inject(AuthState);

  readonly list = resource({
    // Not read before sign-in: it would only be refused.
    params: () => (this.auth.signedIn() ? { v: this.cache.version() } : undefined),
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
