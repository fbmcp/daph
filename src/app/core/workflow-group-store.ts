// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { Api } from '../api/generated/api';
import { getWorkflowGroups, storeWorkflowGroups } from '../api/generated/functions';
import { WorkflowGroup, WorkflowGroupsDto } from '../api/generated/models';

/**
 * The user's named workflow groups, saved in fbmcp-c (`/workflow-groups`, one list per user). Loaded once for the
 * whole app; every workflow picker reads the same list. Each change is a PUT of the whole list with If-Match; when
 * another tab saved first (412), the list is read again and the change applied to it.
 */
@Injectable({ providedIn: 'root' })
export class WorkflowGroupStore {
  private readonly api = inject(Api);

  readonly groups = signal<WorkflowGroup[]>([]);
  readonly error = signal<string | null>(null);
  readonly saving = signal(false);

  private eTag: string | null = null;
  private loading: Promise<void> | null = null;

  /** Reads the groups the first time it is called; later calls wait for that read. */
  load(): Promise<void> {
    this.loading ??= this.read().catch((e) => {
      this.loading = null;
      this.error.set(message(e));
    });
    return this.loading;
  }

  /**
   * Saves the groups `change` makes of the current ones. True when saved. On 412 the groups are read again and
   * `change` runs once more on them.
   */
  async save(change: (groups: WorkflowGroup[]) => WorkflowGroup[]): Promise<boolean> {
    this.saving.set(true);
    this.error.set(null);
    try {
      await this.load();
      // Never read: a save now would replace groups this tab has not seen.
      if (this.eTag === null) {
        this.error.set('Could not read your groups. Try again.');
        return false;
      }
      for (let attempt = 0; ; attempt++) {
        try {
          const dto: WorkflowGroupsDto = await this.api.invoke(storeWorkflowGroups, {
            'If-Match': this.eTag ?? undefined,
            body: { groups: change(this.groups()) },
          });
          this.groups.set(dto.groups);
          this.eTag = dto.eTag;
          return true;
        } catch (e) {
          if (attempt === 0 && e instanceof HttpErrorResponse && e.status === 412) {
            await this.read();
            continue;
          }
          throw e;
        }
      }
    } catch (e) {
      this.error.set(message(e));
      return false;
    } finally {
      this.saving.set(false);
    }
  }

  private async read(): Promise<void> {
    const dto = await this.api.invoke(getWorkflowGroups);
    this.groups.set(dto.groups);
    this.eTag = dto.eTag;
  }
}

function message(e: unknown): string {
  if (e instanceof HttpErrorResponse) {
    if (e.status === 412) return 'Your groups changed in another tab. Try again.';
    const errors = (e.error as { errors?: Record<string, string[]> } | null)?.errors;
    const first = errors && Object.entries(errors)[0];
    if (first) return `${first[0]}: ${first[1][0]}`;
    return `fbmcp-c answered with HTTP ${e.status}.`;
  }
  return 'Something went wrong.';
}
