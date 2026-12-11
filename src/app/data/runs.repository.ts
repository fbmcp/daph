// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { Api } from '../api/generated/api';
import {
  cancelWork,
  createWork,
  getRun,
  getWork,
  listRunEvents,
  listRuns,
  listWork,
  retryWork,
} from '../api/generated/functions';
import type { CreateWorkRequest } from '../api/generated/models';
import type { Run, RunDetail, RunEvent, RunPage, WorkItem, WorkItemPage } from './models/runs';

/** Ingestion work and the runs it made. */
@Injectable({ providedIn: 'root' })
export class RunsRepository {
  private readonly api = inject(Api);

  /** Fetches the latest state of a single ingestion run. */
  run(runId: string): Promise<Run> {
    return this.detail(runId).then((d) => d.run);
  }

  /** A run with its result. */
  detail(runId: string): Promise<RunDetail> {
    return this.api.invoke(getRun, { runId });
  }

  /** The newest ingestion work, queued and done. */
  async work(limit: number): Promise<WorkItem[]> {
    return (await this.workPage(limit)).items;
  }

  /** The newest work of one status (all without one), and how much the server has. */
  workPage(pageSize: number, status?: string): Promise<WorkItemPage> {
    return this.api.invoke(listWork, { Status: status, PageSize: pageSize });
  }

  /** One page of every run the server has. */
  history(page: number, pageSize: number): Promise<RunPage> {
    return this.api.invoke(listRuns, { Page: page, PageSize: pageSize });
  }

  /** The runs that are going on now, newest first. */
  async active(): Promise<Run[]> {
    return (await this.api.invoke(listRuns, { Active: true, PageSize: 100 })).items;
  }

  workItem(workId: string): Promise<WorkItem> {
    return this.api.invoke(getWork, { workId });
  }

  /** `requestId` makes a repeated send create the work only once. */
  start(request: CreateWorkRequest): Promise<WorkItem> {
    return this.api.invoke(createWork, { body: request });
  }

  cancel(workId: string): Promise<WorkItem> {
    return this.api.invoke(cancelWork, { workId });
  }

  retry(workId: string): Promise<WorkItem> {
    return this.api.invoke(retryWork, { workId });
  }

  events(runId: string, limit: number): Promise<RunEvent[]> {
    return this.api.invoke(listRunEvents, { runId, limit });
  }
}
