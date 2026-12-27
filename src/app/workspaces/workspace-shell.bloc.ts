// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  computed,
  DestroyRef,
  effect,
  inject,
  Injectable,
  resource,
  untracked,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router } from '@angular/router';
import { filter, map } from 'rxjs';
import { Bloc } from '../core/bloc/bloc';
import { ownHousesPortal, PORTAL_CONFIG } from '../core/config';
import { DataClock } from '../core/data-clock';
import { Me } from '../core/me';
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
import { ruleWorkflowIds } from './shared/workspace-resolver';
import { LookCloser } from '../look/look-closer';
import { RuleEditor } from '../rules/rule-editor';
import { DrillContext } from './shared/drill-context';
import { AssistService } from '../ai/assist';
import { scopeOf } from '../ai/scope';
import { AskPanel } from '../ai/ask-panel';

const CHAT_KEY = 'daph.workspaceChat';

export interface ShellState {
  slug: string;
  /** The assistant's column beside the dashboard. The browser remembers it. */
  chatOpen: boolean;
}

export type ShellEvent =
  | { type: 'opened'; slug: string }
  | { type: 'refreshPressed' }
  | { type: 'chatToggled'; open: boolean }
  /** "Explore data": opens Look closer with questions to begin with. */
  | { type: 'explorePressed' };

function chatRemembered(): boolean {
  try {
    return localStorage.getItem(CHAT_KEY) === '1';
  } catch {
    return false;
  }
}

@Injectable()
export class WorkspaceShellBloc extends Bloc<ShellEvent, ShellState> {
  private readonly shared = inject(WorkspaceStore);
  private readonly repo = inject(WorkflowsRepository);
  private readonly cache = inject(RequestCache);
  private readonly clock = inject(DataClock);
  private readonly me = inject(Me);
  private readonly drill = inject(DrillContext);
  private readonly assist = inject(AssistService);
  private readonly closer = inject(LookCloser);
  private readonly ruleEditor = inject(RuleEditor);
  private readonly incidentCreator = inject(IncidentCreator);
  private readonly incidentsRepo = inject(IncidentsRepository);
  private readonly alertsRepo = inject(AlertsRepository, { optional: true });
  private readonly runsRepo = inject(RunsRepository);
  private readonly agentsRepo = inject(AgentsRepository);

  /** The open rule form's task, for those who may change rules. */
  readonly ruleTask = computed(() =>
    this.me.canChangeWorkflows() ? this.ruleEditor.task() : null,
  );

  /** The open create-incident dialog draft, for operators and admins. */
  readonly incidentDraft = computed(() =>
    this.me.canChangeWorkflows() ? this.incidentCreator.draft() : null,
  );

  /** Whether the assistant can be asked here. */
  readonly ai = this.assist.available;
  readonly chatOpen = computed(() => this.state().chatOpen && this.ai());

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
  readonly expert = computed(() => !this.ownHouses || this.me.canChangeWorkflows());

  /** What went wrong with the prices' updates; read only for those who can do something about it. */
  private readonly upkeep = resource({
    params: () => (this.ownHouses && this.me.canChangeWorkflows() ? true : undefined),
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
  private readonly incidentConfig = resource({
    params: () => {
      const ws = this.active();
      return this.incidentsConfigured && ws?.preset === 'monitoring' ? ws.slug : undefined;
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
      this.active()?.preset === 'monitoring' &&
      this.incidentConfig.value()?.enabled === true,
  );
  private readonly incidentSummary = resource({
    params: () => (this.hasIncidents() ? this.active()?.slug : undefined),
    loader: ({ params }) => this.incidentsRepo.summary(params).catch(() => null),
  });
  readonly openIncidentsCount = computed(() => this.incidentSummary.value()?.openCount ?? 0);
  readonly hasAlerts = computed(() => this.active()?.preset === 'monitoring');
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
  private readonly router = inject(Router);
  private readonly currentUrl = toSignal(
    this.router.events.pipe(
      filter((e): e is NavigationEnd => e instanceof NavigationEnd),
      map((e) => e.urlAfterRedirects),
    ),
    { initialValue: this.router.url },
  );
  /** Where the user is, sent with each question: the workspace's vertical and what the page shows. */
  readonly scope = computed(() => {
    const ws = this.active();
    if (!ws) return null;
    const d = this.drill.state();
    const incidentMatch = /\/incidents\/([^/?#]+)/.exec(this.currentUrl());
    return scopeOf(
      { title: ws.title, preset: ws.preset, workflowIds: ruleWorkflowIds(ws) },
      {
        range: d.range ?? ws.defaultRange,
        from: d.from,
        to: d.to,
        workflows: d.workflows,
        entity: d.entity,
        incidentId: incidentMatch ? decodeURIComponent(incidentMatch[1]!) : undefined,
        filters: d.filters,
      },
      this.clock.at(),
    );
  });
  readonly canUpload = computed(
    () =>
      this.me.canChangeWorkflows() &&
      !!this.uploadStatus.value()?.available &&
      this.wsDtos().length > 0,
  );

  constructor() {
    super({ slug: '', chatOpen: chatRemembered() || location.search.includes('ask=1') });
    this.shared.refresh();
    void this.assist.check();
    // A question asked elsewhere (command bar, "Explain this", Home) opens the chat to show its answer, and questions
    // asked from this page get its scope.
    const panel = inject(AskPanel);
    effect(() => {
      if (!panel.wantOpen()) return;
      untracked(() => {
        panel.wantOpen.set(false);
        this.add({ type: 'chatToggled', open: true });
      });
    });
    effect(() => panel.pageScope.set(this.scope()));
    inject(DestroyRef).onDestroy(() => {
      panel.pageScope.set(null);
      this.ruleEditor.close();
      this.incidentCreator.close();
    });
  }

  protected reduce(state: ShellState, event: ShellEvent): ShellState {
    switch (event.type) {
      case 'opened':
        return event.slug !== state.slug ? { ...state, slug: event.slug } : state;
      case 'chatToggled':
        return { ...state, chatOpen: event.open };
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
    if (event.type === 'chatToggled') {
      try {
        localStorage.setItem(CHAT_KEY, event.open ? '1' : '0');
      } catch {
        // Not remembered: fine.
      }
    }
  }
}
