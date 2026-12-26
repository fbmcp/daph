// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable, resource } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { incidentProblem, IncidentsRepository } from '../data/incidents.repository';
import type {
  BridgeConnection,
  BridgeConnectionInput,
  BridgeProvider,
  BridgeTestResult,
  IncidentMode,
  SyncDirection,
} from '../data/models/incidents';
import { defaultSeverityMap, defaultStatusMap } from '../incidents/incidents-model';

export interface BridgeDraft {
  id: string | null;
  name: string;
  provider: BridgeProvider;
  baseUrl: string;
  authType: string;
  username: string;
  secret: string;
  projectKey: string;
  issueType: string;
  syncDirection: SyncDirection;
  pollingIntervalSeconds: number;
  enabled: boolean;
  statusMap: Record<string, string>;
  severityMap: Record<string, string>;
}

export interface IncidentsSettingsState {
  savingConfig: boolean;
  configSaved: boolean;
  problem: string | null;
  bridgeDraft: BridgeDraft | null;
  savingBridge: boolean;
  testingBridgeId: string | null;
  testResult: { bridgeId: string; result: BridgeTestResult } | null;
}

export type IncidentsSettingsEvent =
  | { type: 'configSaved'; enabled: boolean; mode: IncidentMode; defaultBridgeId: string | null }
  | { type: 'configBusy'; saving: boolean; saved?: boolean; problem?: string | null }
  | { type: 'newBridgePressed'; provider: BridgeProvider }
  | { type: 'editBridgePressed'; bridge: BridgeConnection }
  | { type: 'bridgeDraftPatched'; patch: Partial<BridgeDraft> }
  | { type: 'bridgeStatusMapped'; status: string; target: string }
  | { type: 'bridgeSeverityMapped'; severity: string; target: string }
  | { type: 'bridgeCancelled' }
  | { type: 'bridgeSavePressed' }
  | { type: 'bridgeBusy'; saving: boolean; problem?: string | null }
  | { type: 'bridgeDeletePressed'; id: string }
  | { type: 'bridgeTestPressed'; id: string }
  | {
      type: 'bridgeTestDone';
      bridgeId: string;
      result: BridgeTestResult | null;
      problem?: string | null;
    };

function blankBridge(provider: BridgeProvider): BridgeDraft {
  return {
    id: null,
    name: provider === 'jira' ? 'Jira Cloud' : `${provider} bridge`,
    provider,
    baseUrl: '',
    authType: provider === 'jira' ? 'basic_api_token' : 'hmac',
    username: '',
    secret: '',
    projectKey: '',
    issueType: provider === 'jira' ? 'Incident' : '',
    syncDirection: 'bidirectional',
    pollingIntervalSeconds: 180,
    enabled: true,
    statusMap: defaultStatusMap(provider),
    severityMap: defaultSeverityMap(provider),
  };
}

function draftFromBridge(b: BridgeConnection): BridgeDraft {
  return {
    id: b.id,
    name: b.name,
    provider: b.provider,
    baseUrl: b.baseUrl,
    authType: b.authType,
    username: b.username ?? '',
    secret: '',
    projectKey: b.projectKey ?? '',
    issueType: b.issueType ?? '',
    syncDirection: b.syncDirection,
    pollingIntervalSeconds: b.pollingIntervalSeconds,
    enabled: b.enabled,
    statusMap: { ...defaultStatusMap(b.provider), ...b.statusMap },
    severityMap: { ...defaultSeverityMap(b.provider), ...b.severityMap },
  };
}

@Injectable()
export class IncidentsSettingsBloc extends Bloc<IncidentsSettingsEvent, IncidentsSettingsState> {
  private readonly repo = inject(IncidentsRepository);

  readonly config = resource({ loader: () => this.repo.config(undefined, true) });
  readonly bridges = resource({ loader: () => this.repo.bridges() });

  constructor() {
    super({
      savingConfig: false,
      configSaved: false,
      problem: null,
      bridgeDraft: null,
      savingBridge: false,
      testingBridgeId: null,
      testResult: null,
    });
  }

  protected reduce(
    state: IncidentsSettingsState,
    event: IncidentsSettingsEvent,
  ): IncidentsSettingsState {
    switch (event.type) {
      case 'configBusy':
        return {
          ...state,
          savingConfig: event.saving,
          configSaved: event.saved ?? false,
          problem: event.problem !== undefined ? event.problem : state.problem,
        };
      case 'newBridgePressed':
        return { ...state, bridgeDraft: blankBridge(event.provider), problem: null };
      case 'editBridgePressed':
        return { ...state, bridgeDraft: draftFromBridge(event.bridge), problem: null };
      case 'bridgeDraftPatched':
        return state.bridgeDraft
          ? { ...state, bridgeDraft: { ...state.bridgeDraft, ...event.patch }, problem: null }
          : state;
      case 'bridgeStatusMapped':
        return state.bridgeDraft
          ? {
              ...state,
              bridgeDraft: {
                ...state.bridgeDraft,
                statusMap: { ...state.bridgeDraft.statusMap, [event.status]: event.target },
              },
            }
          : state;
      case 'bridgeSeverityMapped':
        return state.bridgeDraft
          ? {
              ...state,
              bridgeDraft: {
                ...state.bridgeDraft,
                severityMap: { ...state.bridgeDraft.severityMap, [event.severity]: event.target },
              },
            }
          : state;
      case 'bridgeCancelled':
        return { ...state, bridgeDraft: null, problem: null };
      case 'bridgeBusy':
        return {
          ...state,
          savingBridge: event.saving,
          problem: event.problem !== undefined ? event.problem : state.problem,
        };
      case 'bridgeTestPressed':
        return { ...state, testingBridgeId: event.id, testResult: null, problem: null };
      case 'bridgeTestDone':
        return {
          ...state,
          testingBridgeId: null,
          testResult: event.result ? { bridgeId: event.bridgeId, result: event.result } : null,
          problem: event.problem !== undefined ? event.problem : state.problem,
        };
      default:
        return state;
    }
  }

  protected override handle(event: IncidentsSettingsEvent, state: IncidentsSettingsState): void {
    if (event.type === 'configSaved') {
      void this.saveConfig(event.enabled, event.mode, event.defaultBridgeId);
      return;
    }
    if (event.type === 'bridgeSavePressed') {
      void this.saveBridge(state);
      return;
    }
    if (event.type === 'bridgeDeletePressed') {
      void this.deleteBridge(event.id);
      return;
    }
    if (event.type === 'bridgeTestPressed') {
      void this.runTest(event.id);
    }
  }

  private async saveConfig(
    enabled: boolean,
    mode: IncidentMode,
    defaultBridgeId: string | null,
  ): Promise<void> {
    this.add({ type: 'configBusy', saving: true, saved: false, problem: null });
    try {
      await this.repo.saveConfig({
        enabled,
        mode: enabled ? mode : 'disabled',
        defaultBridgeId: enabled && mode === 'bridged' ? defaultBridgeId : null,
      });
      this.config.reload();
      this.add({ type: 'configBusy', saving: false, saved: true, problem: null });
    } catch (e) {
      this.add({
        type: 'configBusy',
        saving: false,
        saved: false,
        problem: incidentProblem(e, 'Incident settings could not be saved'),
      });
    }
  }

  private async saveBridge(state: IncidentsSettingsState): Promise<void> {
    const d = state.bridgeDraft;
    if (!d || state.savingBridge) return;
    if (!d.name.trim() || !d.baseUrl.trim()) {
      this.add({
        type: 'bridgeBusy',
        saving: false,
        problem: 'Bridge name and base URL are required.',
      });
      return;
    }
    this.add({ type: 'bridgeBusy', saving: true, problem: null });
    const payload: BridgeConnectionInput = {
      name: d.name.trim(),
      provider: d.provider,
      baseUrl: d.baseUrl.trim(),
      authType: d.authType,
      username: d.username.trim() || null,
      secret: d.secret.trim() || null,
      projectKey: d.projectKey.trim() || null,
      issueType: d.issueType.trim() || null,
      syncDirection: d.syncDirection,
      pollingIntervalSeconds: Math.max(30, Number(d.pollingIntervalSeconds) || 180),
      enabled: d.enabled,
      statusMap: d.statusMap,
      severityMap: d.severityMap,
    };
    try {
      await this.repo.saveBridge(d.id, payload);
      this.add({ type: 'bridgeCancelled' });
      this.add({ type: 'bridgeBusy', saving: false, problem: null });
      this.bridges.reload();
    } catch (e) {
      this.add({
        type: 'bridgeBusy',
        saving: false,
        problem: incidentProblem(e, 'Bridge could not be saved'),
      });
    }
  }

  private async deleteBridge(id: string): Promise<void> {
    try {
      await this.repo.deleteBridge(id);
      this.bridges.reload();
      this.config.reload();
    } catch (e) {
      this.add({
        type: 'bridgeBusy',
        saving: false,
        problem: incidentProblem(e, 'Bridge could not be deleted'),
      });
    }
  }

  private async runTest(id: string): Promise<void> {
    try {
      const result = await this.repo.testBridge(id);
      this.add({ type: 'bridgeTestDone', bridgeId: id, result, problem: null });
    } catch (e) {
      this.add({
        type: 'bridgeTestDone',
        bridgeId: id,
        result: null,
        problem: incidentProblem(e, 'Bridge connection test failed'),
      });
    }
  }
}
