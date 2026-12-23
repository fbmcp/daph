// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpClient, HttpEvent } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { Api } from '../api/generated/api';
import {
  diffWorkflowRevisions,
  getPortalUploadStatus,
  getWorkflow,
  getWorkflowSource,
  listWorkflowRevisions,
  listWorkflows,
  resetWorkflowSourceCursor,
  storeWorkflowConfig,
  storeWorkflowThresholds,
} from '../api/generated/functions';
import { httpStatus } from './problem';
import { RequestCache } from './request-cache';
import type { PortalUploadResponseDto } from '../api/generated/models';
import type {
  JsonObject,
  PortalUploadResponse,
  PortalUploadStatus,
  Revision,
  SourceReadState,
  Workflow,
} from './models/workflows';
import type { ConfigChange } from './models/fleet';

const KEY = 'workflows';

/** The workflows, and uploading files to one. */
@Injectable({ providedIn: 'root' })
export class WorkflowsRepository {
  private readonly api = inject(Api);
  private readonly http = inject(HttpClient);
  private readonly cache = inject(RequestCache);

  /** `fresh` asks the server again, for the pages that edit workflows. */
  workflows(fresh = false): Promise<Workflow[]> {
    if (fresh) this.cache.forget(KEY);
    return this.cache.read(KEY, () =>
      this.api.invoke(listWorkflows, { PageSize: 500 }).then((p) => p.items),
    );
  }

  /** The workflow's current config, with the ETag a save needs. */
  revision(workflowId: string): Promise<Revision> {
    return this.api.invoke(getWorkflow, { workflowId });
  }

  revisions(workflowId: string): Promise<Revision[]> {
    return this.api.invoke(listWorkflowRevisions, { workflowId });
  }

  diff(workflowId: string, from: number | string, to: number | string): Promise<ConfigChange[]> {
    return this.api.invoke(diffWorkflowRevisions, { workflowId, from, to });
  }

  /** Where the reads of a source workflow stand; null before its first read. Operators only. */
  async sourceState(workflowId: string): Promise<SourceReadState | null> {
    try {
      return await this.api.invoke(getWorkflowSource, { workflowId });
    } catch (e) {
      if (httpStatus(e) === 404) return null;
      throw e;
    }
  }

  /** Forgets where the last read of the source ended, so the next run reads all of it. */
  async resetSourceCursor(workflowId: string): Promise<void> {
    await this.api.invoke(resetWorkflowSourceCursor, { workflowId });
  }

  /**
   * Saves a config as a new revision. With `eTag`, only on top of the revision that has it, so a newer save is never
   * overwritten; without, only as a new workflow.
   */
  async storeConfig(workflowId: string, config: object, eTag: string | null): Promise<Revision> {
    try {
      return await this.api.invoke(storeWorkflowConfig, {
        workflowId,
        ...(eTag === null ? { 'If-None-Match': '*' } : { 'If-Match': eTag }),
        body: { config: config as JsonObject },
      });
    } finally {
      this.cache.forget(KEY);
    }
  }

  async storeThresholds(workflowId: string, thresholds: object): Promise<void> {
    try {
      await this.api.invoke(storeWorkflowThresholds, {
        workflowId,
        body: { thresholds: thresholds as JsonObject },
      });
    } finally {
      this.cache.forget(KEY);
    }
  }

  /**
   * Stores what `edit` makes of the current config as a new revision. When someone saved in between (412), reads the
   * newer revision and applies `edit` to it, once. `edit` may throw to refuse the change.
   */
  async editConfig(workflowId: string, edit: (config: JsonObject) => object): Promise<Revision> {
    for (let attempt = 0; ; attempt++) {
      const rev = await this.revision(workflowId);
      const config = edit(rev.config);
      try {
        return await this.storeConfig(workflowId, config, rev.eTag);
      } catch (e) {
        if (attempt > 0 || httpStatus(e) !== 412) throw e;
      }
    }
  }

  /** Sets one workflow's `dataset.group` as a new revision. */
  async setGroup(workflowId: string, group: string | null): Promise<void> {
    await this.editConfig(workflowId, (current) => {
      const config = structuredClone(current) as Record<string, unknown>;
      const dataset = (config['dataset'] as Record<string, unknown> | undefined) ?? {};
      if (group === null) delete dataset['group'];
      else dataset['group'] = group;
      config['dataset'] = dataset;
      return config;
    });
  }

  /** Checks whether universal streaming file upload is enabled on fbmcp-c. */
  portalUploadStatus(): Promise<PortalUploadStatus> {
    return this.api.invoke(getPortalUploadStatus).catch(() => ({
      available: false,
      reason: 'Upload status unavailable',
      maxUploadBytes: 0,
      maxFiles: 0,
    }));
  }

  /** Streams files/archives of any supported format to fbmcp-c with upload progress events. */
  uploadWorkflowFiles(
    workflowId: string,
    files: readonly File[],
    terminal?: string,
  ): Observable<HttpEvent<PortalUploadResponse>> {
    const form = new FormData();
    if (terminal?.trim()) {
      form.append('terminal', terminal.trim());
    }
    for (const file of files) {
      form.append('files', file, file.name);
    }
    return this.http.post<PortalUploadResponseDto>(
      `${this.api.rootUrl}/api/v1/workflows/${encodeURIComponent(workflowId)}/ingest`,
      form,
      { reportProgress: true, observe: 'events' },
    );
  }
}
