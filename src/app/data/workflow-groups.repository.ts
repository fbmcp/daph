// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { Api } from '../api/generated/api';
import { getWorkflowGroups, storeWorkflowGroups } from '../api/generated/functions';
import type { WorkflowGroup, WorkflowGroups } from '../data/models/workflows';

/** The user's workflow groups in fbmcp-c (`/workflow-groups`, one list per user). */
@Injectable({ providedIn: 'root' })
export class WorkflowGroupsRepository {
  private readonly api = inject(Api);

  groups(): Promise<WorkflowGroups> {
    return this.api.invoke(getWorkflowGroups);
  }

  /** Replaces the whole list, only on top of the list that has `eTag`. */
  store(groups: WorkflowGroup[], eTag: string): Promise<WorkflowGroups> {
    return this.api.invoke(storeWorkflowGroups, { 'If-Match': eTag, body: { groups } });
  }
}
