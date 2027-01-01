// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource, signal } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { AlertsRepository } from '../data/alerts.repository';
import type {
  NotificationChannel,
  NotificationRoute,
  NotificationRouteInput,
  NotificationTestResult,
  SaveNotificationChannelInput,
} from '../data/models/alerts';

export type AlertingTab = 'channels' | 'routes';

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
  | { type: 'patched'; patch: Partial<AlertingSettingsState> };

@Injectable()
export class AlertingSettingsBloc extends Bloc<AlertingSettingsEvent, AlertingSettingsState> {
  private readonly repo = inject(AlertsRepository);
  private readonly rev = signal(0);

  private readonly channelsRes = resource({
    params: () => this.rev(),
    loader: () => this.repo.channels().catch(() => []),
  });

  private readonly routesRes = resource({
    params: () => this.rev(),
    loader: () => this.repo.routes().catch(() => ({ routes: [], eTag: '"r0"' })),
  });

  readonly channels = computed<NotificationChannel[]>(() => this.channelsRes.value() ?? []);
  readonly routes = computed<NotificationRoute[]>(() => this.routesRes.value()?.routes ?? []);
  readonly routesETag = computed(() => this.routesRes.value()?.eTag ?? '"r0"');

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
