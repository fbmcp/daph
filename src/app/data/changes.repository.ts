// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { Api } from '../api/generated/api';
import {
  createChangeEvent,
  deleteChangeEvent,
  listChangeEvents,
} from '../api/generated/functions';
import type { ChangeEvent, CreateChangeEventInput } from './models/alerts';
import { RequestCache } from './request-cache';

const PREFIX = 'changes:';

export interface ChangeEventsQuery {
  workspace?: string;
  from?: string;
  to?: string;
  workflowId?: string;
  entity?: string;
  kind?: string;
}

/** Deployment, config-change, and manual annotation markers overlaid on Monitoring timelines. */
@Injectable({ providedIn: 'root' })
export class ChangesRepository {
  private readonly api = inject(Api);
  private readonly cache = inject(RequestCache);

  list(query: ChangeEventsQuery = {}): Promise<ChangeEvent[]> {
    return this.cache.read(PREFIX + JSON.stringify(query), () =>
      this.api.invoke(listChangeEvents, query),
    );
  }

  async create(body: CreateChangeEventInput): Promise<ChangeEvent> {
    try {
      return await this.api.invoke(createChangeEvent, {
        body: {
          workspace: body.workspace,
          ts: body.ts ?? null,
          kind: body.kind,
          title: body.title,
          version: body.version ?? null,
          actor: body.actor ?? null,
          url: body.url ?? null,
          workflowIds: body.workflowIds ?? null,
          entity: body.entity ?? null,
          metadata: (body.metadata ?? null) as Record<string, unknown> | null,
        },
      });
    } finally {
      this.cache.forgetAll(PREFIX);
    }
  }

  async remove(id: string): Promise<void> {
    try {
      await this.api.invoke(deleteChangeEvent, { id });
    } finally {
      this.cache.forgetAll(PREFIX);
    }
  }
}
