// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable, resource } from '@angular/core';
import { Router } from '@angular/router';
import { Bloc } from '../core/bloc/bloc';
import { RequestCache } from '../data/request-cache';
import { WorkflowsRepository } from '../data/workflows.repository';

export type WorkflowsEvent = { type: 'opened'; id: string };

@Injectable()
export class WorkflowsBloc extends Bloc<WorkflowsEvent, object> {
  private readonly repo = inject(WorkflowsRepository);
  private readonly cache = inject(RequestCache);
  private readonly router = inject(Router);

  readonly uploadStatus = resource({ loader: () => this.repo.portalUploadStatus() });
  readonly list = resource({
    params: () => ({ v: this.cache.version() }),
    loader: () => this.repo.workflows(true),
  });

  constructor() {
    super({});
  }

  protected reduce(state: object): object {
    return state;
  }

  protected override handle(event: WorkflowsEvent): void {
    void this.router.navigate(['/administration/workflows', event.id]);
  }
}
