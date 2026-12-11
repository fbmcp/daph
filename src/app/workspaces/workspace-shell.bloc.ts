// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { Me } from '../core/me';
import { RequestCache } from '../data/request-cache';
import { WorkflowsRepository } from '../data/workflows.repository';
import { WorkspaceStore } from './shared/workspace-store';

export interface ShellState {
  slug: string;
}

export type ShellEvent = { type: 'opened'; slug: string } | { type: 'refreshPressed' };

@Injectable()
export class WorkspaceShellBloc extends Bloc<ShellEvent, ShellState> {
  private readonly shared = inject(WorkspaceStore);
  private readonly repo = inject(WorkflowsRepository);
  private readonly cache = inject(RequestCache);
  private readonly me = inject(Me);

  readonly workflows = this.shared.list;
  readonly uploadStatus = resource({ loader: () => this.repo.portalUploadStatus() });
  private readonly slug = computed(() => this.state().slug);

  readonly active = computed(
    () => this.shared.workspaces().find((w) => w.slug === this.slug()) ?? null,
  );
  readonly wsDtos = computed(() => this.active()?.workflows.map((w) => w.dto) ?? []);
  readonly canUpload = computed(
    () =>
      this.me.canChangeWorkflows() &&
      !!this.uploadStatus.value()?.available &&
      this.wsDtos().length > 0,
  );

  constructor() {
    super({ slug: '' });
    this.shared.refresh();
  }

  protected reduce(state: ShellState, event: ShellEvent): ShellState {
    return event.type === 'opened' && event.slug !== state.slug ? { slug: event.slug } : state;
  }

  protected override handle(event: ShellEvent): void {
    if (event.type === 'refreshPressed') this.cache.invalidate();
  }
}
