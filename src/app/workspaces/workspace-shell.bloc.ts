// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, DestroyRef, inject, Injectable, resource } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { ownHousesPortal, PORTAL_CONFIG } from '../core/config';
import { Access } from '../core/access';
import { RequestCache } from '../data/request-cache';
import { AgentsRepository } from '../data/agents.repository';
import { AlertsRepository } from '../data/alerts.repository';
import { IncidentsRepository } from '../data/incidents.repository';
import { ReportDocumentsRepository } from '../data/report-documents.repository';
import { IncidentCreator } from '../incidents/incident-creator';
import { RunsRepository } from '../data/runs.repository';
import { agentSignals, runSignals } from '../overview/attention';
import { WorkflowsRepository } from '../data/workflows.repository';
import { latestAutomatic } from '../reports/automatic';
import { keepMarket, marketTabs, MarketTab } from './shared/market';
import { WorkspaceStore } from './shared/workspace-store';
import { LookCloser } from '../look/look-closer';
import { RuleEditor } from '../rules/rule-editor';

export interface ShellState {
  slug: string;
}

export type ShellEvent =
  | { type: 'opened'; slug: string }
  | { type: 'refreshPressed' }
  /** "Explore data": opens Look closer with questions to begin with. */
  | { type: 'explorePressed' };

@Injectable()
export class WorkspaceShellBloc extends Bloc<ShellEvent, ShellState> {
  private readonly shared = inject(WorkspaceStore);
  private readonly repo = inject(WorkflowsRepository);
  private readonly cache = inject(RequestCache);
  private readonly access = inject(Access);
  private readonly closer = inject(LookCloser);
  private readonly ruleEditor = inject(RuleEditor);
  private readonly incidentCreator = inject(IncidentCreator);
  private readonly incidentsRepo = inject(IncidentsRepository);
  private readonly alertsRepo = inject(AlertsRepository, { optional: true });
  private readonly runsRepo = inject(RunsRepository);
  private readonly agentsRepo = inject(AgentsRepository);

  /** The open rule form's task, for those who may change rules. */
  readonly ruleTask = computed(() =>
    this.access.may('workflows.manage') ? this.ruleEditor.task() : null,
  );

  /** The open create-incident dialog draft, for operators and admins. */
  readonly incidentDraft = computed(() =>
    this.access.may('operations.manage') ? this.incidentCreator.draft() : null,
  );

  /** The workspace's settings are a workflow's settings. */
  readonly configures = computed(() => this.access.opens('/administration/workflows'));
  readonly seesAgents = computed(() => this.access.opens('/administration/agents'));

  readonly workflows = this.shared.list;
  /** The user's houses lead this portal, and the workspaces are the cities of its Market. */
  readonly ownHouses = ownHousesPortal(inject(PORTAL_CONFIG));
  /** The cities to pick from. */
  readonly markets = this.shared.workspaces;
  readonly tabs = computed<MarketTab[]>(() => {
    const ws = this.active();
    return ws ? marketTabs(ws) : [];
  });
  /** Where a market for owners hides what only its administrators use. */
  readonly expert = computed(() => !this.ownHouses || this.access.may('operations.manage'));

  /** What went wrong with the prices' updates; read only for those who can do something about it. */
  private readonly upkeep = resource({
    params: () => (this.ownHouses && this.access.may('operations.manage') ? true : undefined),
    loader: async () => {
      const [work, agents] = await Promise.all([
        this.runsRepo.work(200).catch(() => []),
        this.agentsRepo.agents().catch(() => []),
      ]);
      const now = Math.floor(Date.now() / 1000);
      return {
        updates: runSignals(work, now).length > 0,
        connections: agentSignals(agents, now).length > 0,
      };
    },
  });
  readonly broken = computed(() => (this.upkeep.hasValue() ? this.upkeep.value() : null));
  readonly incidentsConfigured = this.incidentsRepo.available;
  /** Alerts and incidents are for those who may see how the installation runs. */
  private readonly watches = computed(() => this.access.may('operations.read'));
  private readonly incidentConfig = resource({
    params: () => {
      const ws = this.active();
      return this.incidentsConfigured && this.watches() && ws?.preset === 'monitoring'
        ? ws.slug
        : undefined;
    },
    loader: ({ params }) => this.incidentsRepo.config(params).catch(() => null),
  });
  /**
   * The monitoring workspace has an Incidents sector alongside Analytics when `incidentsUrl` is configured
   * AND an admin has opted in to incident management for this deployment/workspace.
   */
  readonly hasIncidents = computed(
    () =>
      this.incidentsConfigured &&
      this.watches() &&
      this.active()?.preset === 'monitoring' &&
      this.incidentConfig.value()?.enabled === true,
  );
  private readonly incidentSummary = resource({
    params: () => (this.hasIncidents() ? this.active()?.slug : undefined),
    loader: ({ params }) => this.incidentsRepo.summary(params).catch(() => null),
  });
  readonly openIncidentsCount = computed(() => this.incidentSummary.value()?.openCount ?? 0);
  readonly hasAlerts = computed(() => this.watches() && this.active()?.preset === 'monitoring');
  private readonly alertSummary = resource({
    params: () => (this.hasAlerts() && this.alertsRepo ? this.active()?.slug : undefined),
    loader: ({ params }) =>
      this.alertsRepo!.summary(params)
        .then((rows) => rows[0] ?? null)
        .catch(() => null),
  });
  readonly firingAlertsCount = computed(() => {
    const s = this.alertSummary.value();
    return s ? s.firingCritical + s.firingWarning + s.firingInfo : 0;
  });
  readonly uploadStatus = resource({ loader: () => this.repo.portalUploadStatus() });
  private readonly slug = computed(() => this.state().slug);

  readonly active = computed(
    () => this.shared.workspaces().find((w) => w.slug === this.slug()) ?? null,
  );
  private readonly reportDocs = inject(ReportDocumentsRepository);
  /** Without the list there is only no link. */
  private readonly reports = resource({ loader: () => this.reportDocs.list().catch(() => []) });
  /** The workspace's newest automatic report. */
  readonly latestReport = computed(() => {
    const ws = this.active();
    return ws ? latestAutomatic(this.reports.value() ?? [], ws.preset, ws.title) : null;
  });
  readonly wsDtos = computed(() => this.active()?.workflows.map((w) => w.dto) ?? []);
  readonly canUpload = computed(
    () =>
      this.access.may('operations.manage') &&
      !!this.uploadStatus.value()?.available &&
      this.wsDtos().length > 0,
  );

  constructor() {
    super({ slug: '' });
    this.shared.refresh();
    inject(DestroyRef).onDestroy(() => {
      this.ruleEditor.close();
      this.incidentCreator.close();
    });
  }

  protected reduce(state: ShellState, event: ShellEvent): ShellState {
    switch (event.type) {
      case 'opened':
        return event.slug !== state.slug ? { ...state, slug: event.slug } : state;
      default:
        return state;
    }
  }

  protected override handle(event: ShellEvent): void {
    if (event.type === 'opened' && this.ownHouses) keepMarket(event.slug);
    if (event.type === 'explorePressed') {
      const first = this.active()?.workflows[0];
      if (first) this.closer.open({ workflows: [first.dto.id], filters: [] });
    }
    if (event.type === 'refreshPressed') this.cache.invalidate();
  }
}
