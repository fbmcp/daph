// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { Api } from '../api/generated/api';
import {
  acknowledgeAlert,
  createNotificationChannel,
  createSilence,
  deleteNotificationChannel,
  deleteSilence,
  getAlert,
  getAlertSummary,
  listAlerts,
  listNotificationChannels,
  listNotificationRoutes,
  listSilences,
  replaceNotificationRoutes,
  resolveAlert,
  testNotificationChannel,
  updateNotificationChannel,
} from '../api/generated/functions';
import type {
  AlertDetailDto,
  AlertWorkspaceSummaryDto,
  NotificationChannelDto,
  NotificationRouteDto,
  NotificationRoutesResponseDto,
  NotificationTestResultDto,
} from '../api/generated/models';
import type {
  AlertDetail,
  AlertInstance,
  AlertListFilter,
  AlertSilence,
  AlertWorkspaceSummary,
  CreateSilenceInput,
  NotificationChannel,
  NotificationRoute,
  NotificationRouteInput,
  NotificationRoutesResponse,
  NotificationTestResult,
  SaveNotificationChannelInput,
} from './models/alerts';
import type { JsonObject } from './models/workflows';
import { RequestCache } from './request-cache';

const SUMMARY_PREFIX = 'alerts:summary:';

const mapSummary = (d: AlertWorkspaceSummaryDto): AlertWorkspaceSummary => ({
  workspace: d.workspace,
  firingCritical: Number(d.firingCritical),
  firingWarning: Number(d.firingWarning),
  firingInfo: Number(d.firingInfo),
  pending: Number(d.pending),
  acknowledged: Number(d.acknowledged),
  silenced: Number(d.silenced),
});

const mapDetail = (d: AlertDetailDto): AlertDetail => ({
  alert: d.alert,
  transitions: d.transitions.map((t) => ({ ...t, id: Number(t.id) })),
  deliveries: d.deliveries.map((x) => ({
    ...x,
    id: Number(x.id),
    latencyMs: Number(x.latencyMs),
  })),
});

const mapChannel = (d: NotificationChannelDto): NotificationChannel => ({
  ...d,
  config: (d.config ?? {}) as JsonObject,
});

const mapRoute = (d: NotificationRouteDto): NotificationRoute => ({
  ...d,
  repeatIntervalMin: Number(d.repeatIntervalMin),
  groupWaitSec: Number(d.groupWaitSec),
});

const mapRoutesResponse = (d: NotificationRoutesResponseDto): NotificationRoutesResponse => ({
  routes: d.routes.map(mapRoute),
  eTag: d.eTag,
});

const mapTestResult = (d: NotificationTestResultDto): NotificationTestResult => ({
  ok: d.ok,
  latencyMs: Number(d.latencyMs),
  error: d.error,
});

/** Server-evaluated alerts, silences, and notification channel/route management. */
@Injectable({ providedIn: 'root' })
export class AlertsRepository {
  private readonly api = inject(Api);
  private readonly cache = inject(RequestCache);

  list(filter: AlertListFilter = {}): Promise<AlertInstance[]> {
    return this.api.invoke(listAlerts, filter);
  }

  summary(workspace?: string, fresh = false): Promise<AlertWorkspaceSummary[]> {
    const key = SUMMARY_PREFIX + (workspace ?? '*');
    if (fresh) this.cache.forget(key);
    return this.cache.read(key, async () =>
      (await this.api.invoke(getAlertSummary, workspace ? { workspace } : {})).map(mapSummary),
    );
  }

  async get(id: string): Promise<AlertDetail> {
    return mapDetail(await this.api.invoke(getAlert, { id }));
  }

  async acknowledge(id: string, note?: string): Promise<AlertInstance> {
    try {
      return await this.api.invoke(acknowledgeAlert, { id, body: { note: note ?? null } });
    } finally {
      this.cache.forgetAll(SUMMARY_PREFIX);
    }
  }

  async resolve(id: string, note?: string): Promise<AlertInstance> {
    try {
      return await this.api.invoke(resolveAlert, { id, body: { note: note ?? null } });
    } finally {
      this.cache.forgetAll(SUMMARY_PREFIX);
    }
  }

  silences(includeExpired = false): Promise<AlertSilence[]> {
    return this.api.invoke(listSilences, { includeExpired });
  }

  async createSilence(body: CreateSilenceInput): Promise<AlertSilence> {
    try {
      return await this.api.invoke(createSilence, {
        body: {
          workspace: body.workspace ?? null,
          workflowIds: body.workflowIds ?? null,
          entities: body.entities ?? null,
          ruleNames: body.ruleNames ?? null,
          severities: body.severities ?? null,
          comment: body.comment,
          startsAt: body.startsAt,
          endsAt: body.endsAt,
        },
      });
    } finally {
      this.cache.forgetAll(SUMMARY_PREFIX);
    }
  }

  async deleteSilence(id: string): Promise<void> {
    try {
      await this.api.invoke(deleteSilence, { id });
    } finally {
      this.cache.forgetAll(SUMMARY_PREFIX);
    }
  }

  async channels(): Promise<NotificationChannel[]> {
    return (await this.api.invoke(listNotificationChannels, {})).map(mapChannel);
  }

  async createChannel(body: SaveNotificationChannelInput): Promise<NotificationChannel> {
    return mapChannel(
      await this.api.invoke(createNotificationChannel, {
        body: {
          name: body.name,
          kind: body.kind,
          enabled: body.enabled,
          config: (body.config ?? null) as Record<string, unknown> | null,
          secret: body.secret ?? null,
        },
      }),
    );
  }

  async updateChannel(
    id: string,
    body: SaveNotificationChannelInput,
  ): Promise<NotificationChannel> {
    return mapChannel(
      await this.api.invoke(updateNotificationChannel, {
        id,
        body: {
          name: body.name,
          kind: body.kind,
          enabled: body.enabled,
          config: (body.config ?? null) as Record<string, unknown> | null,
          secret: body.secret ?? null,
        },
      }),
    );
  }

  deleteChannel(id: string): Promise<void> {
    return this.api.invoke(deleteNotificationChannel, { id });
  }

  async testChannel(id: string): Promise<NotificationTestResult> {
    return mapTestResult(await this.api.invoke(testNotificationChannel, { id }));
  }

  async routes(): Promise<NotificationRoutesResponse> {
    return mapRoutesResponse(await this.api.invoke(listNotificationRoutes, {}));
  }

  async replaceRoutes(
    routes: NotificationRouteInput[],
    ifMatch?: string,
  ): Promise<NotificationRoutesResponse> {
    return mapRoutesResponse(
      await this.api.invoke(replaceNotificationRoutes, {
        'If-Match': ifMatch,
        body: {
          routes: routes.map((r) => ({
            id: r.id ?? null,
            name: r.name,
            enabled: r.enabled,
            workspace: r.workspace ?? null,
            workflowIds: r.workflowIds ?? null,
            severities: r.severities ?? null,
            channelIds: r.channelIds ?? null,
            autoCreateIncident: r.autoCreateIncident,
            autoResolveIncident: r.autoResolveIncident,
            repeatIntervalMin: r.repeatIntervalMin ?? 60,
            groupWaitSec: r.groupWaitSec ?? 60,
          })),
        },
      }),
    );
  }
}
