// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, linkedSignal, resource } from '@angular/core';
import { Access } from '../../core/access';
import { AuthState } from '../../core/auth';
import type { Workflow } from '../../data/models/workflows';
import { RequestCache } from '../../data/request-cache';
import { WorkflowsRepository } from '../../data/workflows.repository';
import { resolveWorkspaces } from './workspace-resolver';

/** The workflows and the workspaces they make, read once for the whole app: the header and every page share them. */
@Injectable({ providedIn: 'root' })
export class WorkspaceStore {
  private readonly repo = inject(WorkflowsRepository);
  private readonly cache = inject(RequestCache);
  private readonly auth = inject(AuthState);
  private readonly access = inject(Access);

  private readonly read = resource({
    // Not read before sign-in, or by someone who may not: it would only be refused.
    params: () =>
      this.auth.signedIn() && this.access.may('data.read')
        ? { v: this.cache.version() }
        : undefined,
    loader: () => this.repo.workflows(),
  });
  /** The last list stays while a new one is read, so a save does not blank the page and close what is open on it. */
  private readonly last = linkedSignal<Workflow[] | undefined, Workflow[] | undefined>({
    source: () => (this.read.hasValue() ? this.read.value() : undefined),
    computation: (now, before) => now ?? (this.auth.signedIn() ? before?.value : undefined),
  });
  readonly list = {
    value: this.last.asReadonly(),
    hasValue: () => this.last() !== undefined,
    error: this.read.error,
  };
  readonly workspaces = computed(() => resolveWorkspaces(this.last() ?? []));

  /**
   * Reads the list again when a page opens: a failed read gets a new try and a save made elsewhere shows up. The
   * request cache answers when nothing was written.
   */
  refresh(): void {
    this.read.reload();
  }
}
