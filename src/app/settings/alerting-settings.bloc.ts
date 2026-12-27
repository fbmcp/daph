// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource, signal } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { Me } from '../core/me';
import { AlertsRepository } from '../data/alerts.repository';
import type {
  AlertSilence,
  CreateSilenceInput,
  NotificationChannel,
  NotificationRoute,
  NotificationRouteInput,
  NotificationTestResult,
  SaveNotificationChannelInput,
} from '../data/models/alerts';

export type AlertingTab = 'channels' | 'routes' | 'silences';

export interface AlertingSettingsState {
  tab: AlertingTab;
  saving: boolean;
  error: string | null;
  notice: string | null;
  testResult: { channelId: string; result: NotificationTestResult } | null;
}

export type AlertingSettingsEvent =
  | { type: 'tabSet'; tab: AlertingTab }
  | { type: 'channelCreated'; input: SaveNotificationChannelInput }
  | { type: 'channelDeleted'; id: string }
  | { type: 'channelTested'; id: string }
  | { type: 'routesSaved'; routes: NotificationRouteInput[] }
  | { type: 'silenceCreated'; input: CreateSilenceInput }
  | { type: 'silenceDeleted'; id: string }
  | { type: 'patched'; patch: Partial<AlertingSettingsState> };

@Injectable()
export class AlertingSettingsBloc extends Bloc<AlertingSettingsEvent, AlertingSettingsState> {
  private readonly repo = inject(AlertsRepository);
  private readonly me = inject(Me, { optional: true });
  private readonly rev = signal(0);

  readonly isAdmin = computed(() => this.me?.isAdmin() ?? false);
  readonly canOperate = computed(() => this.me?.canChangeWorkflows() ?? false);

  private readonly channelsRes = resource({
    params: () => this.rev(),
    loader: () => this.repo.channels().catch(() => []),
  });

  private readonly routesRes = resource({
    params: () => this.rev(),
    loader: () => this.repo.routes().catch(() => ({ routes: [], eTag: '"r0"' })),
  });

  private readonly silencesRes = resource({
    params: () => this.rev(),
    loader: () => this.repo.silences(false).catch(() => []),
  });

  readonly channels = computed<NotificationChannel[]>(() => this.channelsRes.value() ?? []);
  readonly routes = computed<NotificationRoute[]>(() => this.routesRes.value()?.routes ?? []);
  readonly routesETag = computed(() => this.routesRes.value()?.eTag ?? '"r0"');
  readonly silences = computed<AlertSilence[]>(() => this.silencesRes.value() ?? []);

  constructor() {
    super({ tab: 'channels', saving: false, error: null, notice: null, testResult: null });
  }

  protected reduce(
    state: AlertingSettingsState,
    event: AlertingSettingsEvent,
  ): AlertingSettingsState {
    if (event.type === 'tabSet') {
      return { ...state, tab: event.tab, error: null, notice: null };
    }
    if (event.type === 'patched') {
      return { ...state, ...event.patch };
    }
    return state;
  }

  protected override handle(event: AlertingSettingsEvent): void {
    switch (event.type) {
      case 'channelCreated':
        void this.run('Channel saved.', () => this.repo.createChannel(event.input));
        break;
      case 'channelDeleted':
        void this.run('Channel removed.', () => this.repo.deleteChannel(event.id));
        break;
      case 'channelTested':
        void this.testChannel(event.id);
        break;
      case 'routesSaved':
        void this.run('Routing rules saved.', () =>
          this.repo.replaceRoutes(event.routes, this.routesETag()),
        );
        break;
      case 'silenceCreated':
        void this.run('Silence created.', () => this.repo.createSilence(event.input));
        break;
      case 'silenceDeleted':
        void this.run('Silence ended.', () => this.repo.deleteSilence(event.id));
        break;
    }
  }

  private async testChannel(id: string): Promise<void> {
    this.add({ type: 'patched', patch: { saving: true, error: null, testResult: null } });
    try {
      const result = await this.repo.testChannel(id);
      this.add({
        type: 'patched',
        patch: { saving: false, testResult: { channelId: id, result } },
      });
    } catch {
      this.add({ type: 'patched', patch: { saving: false, error: 'Test request failed.' } });
    }
  }

  private async run(notice: string, fn: () => Promise<unknown>): Promise<void> {
    this.add({ type: 'patched', patch: { saving: true, error: null, notice: null } });
    try {
      await fn();
      this.rev.update((v) => v + 1);
      this.add({ type: 'patched', patch: { saving: false, notice } });
    } catch {
      this.add({ type: 'patched', patch: { saving: false, error: 'Could not save changes.' } });
    }
  }
}
