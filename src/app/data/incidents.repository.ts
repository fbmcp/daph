// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { IncidentsApi } from '../incidents-api/incidents-api';
import {
  addIncidentComment,
  addIncidentEvidence,
  createBridge,
  createIncident,
  deleteBridge,
  deleteIncident,
  deleteIncidentEvidence,
  getIncident,
  getIncidentConfig,
  getIncidentSummary,
  listBridges,
  listIncidents,
  syncIncident,
  testBridge,
  updateBridge,
  updateIncident,
  updateIncidentConfig,
} from '../incidents-api/generated/functions';
import type {
  BridgeConnection,
  BridgeConnectionInput,
  BridgeTestResult,
  IncidentConfig,
  IncidentConfigInput,
  IncidentCreateInput,
  IncidentDetail,
  IncidentEvidence,
  IncidentEvidenceInput,
  IncidentListFilter,
  IncidentListItem,
  IncidentSummary,
  IncidentTimelineEntry,
  IncidentUpdateInput,
} from './models/incidents';
import { httpStatus, problemText, tooMuch } from './problem';
import { RequestCache } from './request-cache';

const CONFIG_PREFIX = 'incidents:config:';
const SUMMARY_PREFIX = 'incidents:summary:';

/**
 * Opt-in Monitoring incident management and external ITSM bridge configuration, from fbmcp-crud's monitoring API.
 * Config and summaries are cached in RequestCache; every write drops them so the next read is fresh.
 */
@Injectable({ providedIn: 'root' })
export class IncidentsRepository {
  private readonly api = inject(IncidentsApi);
  private readonly cache = inject(RequestCache);

  /** Whether this deployment has the incidents API configured (`incidentsUrl`). */
  get available(): boolean {
    return this.api.configured;
  }

  config(workspace?: string, fresh = false): Promise<IncidentConfig> {
    const key = CONFIG_PREFIX + (workspace ?? '*');
    if (fresh) this.cache.forget(key);
    return this.cache.read(key, () =>
      this.api.invoke(getIncidentConfig, workspace ? { workspace } : {}),
    );
  }

  saveConfig(body: IncidentConfigInput): Promise<IncidentConfig> {
    return this.writeConfig(() => this.api.invoke(updateIncidentConfig, { body }));
  }

  summary(workspace?: string, fresh = false): Promise<IncidentSummary> {
    const key = SUMMARY_PREFIX + (workspace ?? '*');
    if (fresh) this.cache.forget(key);
    return this.cache.read(key, () =>
      this.api.invoke(getIncidentSummary, workspace ? { workspace } : {}),
    );
  }

  list(filter: IncidentListFilter = {}): Promise<IncidentListItem[]> {
    return this.api.invoke(listIncidents, filter);
  }

  get(id: string): Promise<IncidentDetail> {
    return this.api.invoke(getIncident, { id });
  }

  create(body: IncidentCreateInput): Promise<IncidentDetail> {
    return this.writeIncident(() => this.api.invoke(createIncident, { body }));
  }

  update(id: string, body: IncidentUpdateInput): Promise<IncidentDetail> {
    return this.writeIncident(() => this.api.invoke(updateIncident, { id, body }));
  }

  delete(id: string): Promise<void> {
    return this.writeIncident(() => this.api.invoke(deleteIncident, { id }));
  }

  addComment(id: string, body: string): Promise<IncidentTimelineEntry> {
    return this.writeIncident(() => this.api.invoke(addIncidentComment, { id, body: { body } }));
  }

  addEvidence(id: string, body: IncidentEvidenceInput): Promise<IncidentEvidence> {
    return this.writeIncident(() => this.api.invoke(addIncidentEvidence, { id, body }));
  }

  deleteEvidence(id: string, evidenceId: string): Promise<void> {
    return this.writeIncident(() => this.api.invoke(deleteIncidentEvidence, { id, evidenceId }));
  }

  sync(id: string): Promise<IncidentDetail> {
    return this.writeIncident(() => this.api.invoke(syncIncident, { id }));
  }

  bridges(): Promise<BridgeConnection[]> {
    return this.api.invoke(listBridges, {});
  }

  saveBridge(id: string | null, body: BridgeConnectionInput): Promise<BridgeConnection> {
    return this.writeConfig(() =>
      id
        ? this.api.invoke(updateBridge, { bridgeId: id, body })
        : this.api.invoke(createBridge, { body }),
    );
  }

  deleteBridge(id: string): Promise<void> {
    return this.writeConfig(() => this.api.invoke(deleteBridge, { bridgeId: id }));
  }

  testBridge(id: string): Promise<BridgeTestResult> {
    return this.api.invoke(testBridge, { bridgeId: id });
  }

  private async writeIncident<T>(call: () => Promise<T>): Promise<T> {
    try {
      return await call();
    } finally {
      this.cache.invalidate();
    }
  }

  private async writeConfig<T>(call: () => Promise<T>): Promise<T> {
    try {
      return await call();
    } finally {
      this.cache.invalidate();
    }
  }
}

/** Human-readable error message when an incident management call fails. */
export function incidentProblem(e: unknown, fallback: string): string {
  const status = httpStatus(e);
  const wait = tooMuch(e);
  if (wait) return wait;
  if (status === 412 || status === 409) {
    return 'Someone else updated this incident. Reload and try again.';
  }
  if (status === 400) return problemText(e);
  if (status === 403) return 'You do not have permission for this incident action.';
  if (status === 404) return 'This incident no longer exists.';
  if (status === 401) return 'Your session ended. Sign in again.';
  if (status === 0) return 'The incidents service cannot be reached.';
  return `${fallback} (HTTP ${status})`;
}
