// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { DataClock } from '../core/data-clock';
import { DetectionSettings } from '../core/detection-settings';
import { Access } from '../core/access';
import { AgentsRepository } from '../data/agents.repository';
import { AnalyticsRepository } from '../data/analytics.repository';
import { IncidentsRepository } from '../data/incidents.repository';
import type { SummaryTotal } from '../data/models/analytics';
import type { Agent } from '../data/models/fleet';
import type { WorkItem } from '../data/models/runs';
import { ReportDocumentsRepository } from '../data/report-documents.repository';
import { RequestCache } from '../data/request-cache';
import { RunsRepository } from '../data/runs.repository';
import { agentSignals, attention, AttentionItem, runSignals } from '../overview/attention';
import { OverviewNumbers, WorkflowCard } from '../overview/overview-numbers';
import {
  buildExecutiveKpis,
  buildQuickAnswers,
  ExecutiveInput,
  latestAutomaticReport,
} from './executive-model';
import {
  firstName,
  greeting,
  headline,
  HeadlineMode,
  signalsOf,
  summarize,
  WorkspaceSummary,
} from './home-model';
import { WorkspaceStore } from './shared/workspace-store';

interface HomeNumbers {
  cards: WorkflowCard[];
  totals: SummaryTotal[];
  work: WorkItem[];
  agents: Agent[];
  now: number;
}

/**
 * The home page: executive overview, what needs a look today, then every workspace with its headline figure.
 * Four core requests (the overview, all-time workflow totals, the recent runs and the agents), plus the
 * automatic reports list, which nothing waits for. A portal for own houses has another Home (houses/houses-home.ts).
 */
@Injectable()
export class WorkspaceHubBloc {
  private readonly shared = inject(WorkspaceStore);
  private readonly numbersSource = inject(OverviewNumbers);
  private readonly analytics = inject(AnalyticsRepository);
  private readonly runs = inject(RunsRepository);
  private readonly agents = inject(AgentsRepository);
  private readonly incidents = inject(IncidentsRepository, { optional: true });
  private readonly reportsRepo = inject(ReportDocumentsRepository, { optional: true });
  private readonly clock = inject(DataClock);
  private readonly detection = inject(DetectionSettings);
  private readonly requestCache = inject(RequestCache);
  private readonly access = inject(Access);

  readonly workflows = this.shared.list;
  readonly workspaces = this.shared.workspaces;

  private readonly numbers = resource({
    // The settings are a param, so numbers read with the defaults are read again once the settings arrive.
    params: () => ({
      at: this.clock.at(),
      v: this.requestCache.version(),
      d: this.detection.values(),
    }),
    loader: async ({ params }): Promise<HomeNumbers> => {
      // Agents and runs are live: the real time. Events count back from the newest data.
      const now = Math.floor(Date.now() / 1000);
      const at = Math.min(params.at, now);
      const operations = await this.access.allows('operations.read');
      const [cards, totals, work, agents] = await Promise.all([
        this.numbersSource.load(at),
        this.analytics.totals({ By: 'workflow', PageSize: 500 }).catch(() => []),
        operations ? this.runs.work(200).catch(() => []) : [],
        operations ? this.agents.agents().catch(() => []) : [],
      ]);
      return { cards, totals, work, agents, now };
    },
  });

  /** Non-blocking list of reports so Executive Overview can link to the newest automatic briefing. */
  private readonly reports = resource({
    params: () => (this.reportsRepo ? this.requestCache.version() : undefined),
    loader: () => this.reportsRepo!.list().catch(() => []),
  });

  readonly loading = computed(() => this.numbers.isLoading() && !this.numbers.hasValue());
  readonly failed = computed(() => !!this.numbers.error());

  /** Whether any workspace uses the monitoring preset (the only preset where 24h spikes apply). */
  readonly hasMonitoring = computed(() => this.workspaces().some((w) => w.preset === 'monitoring'));

  /** Everything that needs a look, worst first: monitoring spikes, rules, runs and agents. */
  readonly items = computed((): AttentionItem[] => {
    if (!this.numbers.hasValue()) return [];
    const { cards, work, agents, now } = this.numbers.value();
    const d = this.detection.values();
    const monitoringIds = new Set(
      this.workspaces()
        .filter((w) => w.preset === 'monitoring')
        .flatMap((w) => w.workflows.map((wf) => wf.dto.id)),
    );
    const monitoringCards = cards.filter((c) => monitoringIds.has(c.id));
    const otherCards = cards.filter((c) => !monitoringIds.has(c.id));
    return attention(
      [
        signalsOf(monitoringCards, d.terminalShare, true),
        signalsOf(otherCards, d.terminalShare, false),
        runSignals(work, now),
        agentSignals(
          agents.filter((a) => !a.disabled),
          now,
          d.agentStaleMinutes * 60,
        ),
      ],
      d.overviewMaxItems,
    ).map((i) => this.reachable(i));
  });

  /** Urgent open incidents across Monitoring workspaces, when incident management is opted in. */
  private readonly incidentSummary = resource({
    params: () =>
      this.incidents?.available && this.access.may('operations.read') && this.hasMonitoring()
        ? true
        : undefined,
    loader: async () => {
      const cfg = await this.incidents!.config().catch(() => null);
      if (!cfg?.enabled) return null;
      return this.incidents!.summary().catch(() => null);
    },
  });

  readonly urgentIncidents = computed(() => this.incidentSummary.value()?.urgent ?? []);

  /** Whether "Today" has something to say: non-monitoring deployments without alerts skip it. */
  readonly showToday = computed(
    () =>
      this.failed() ||
      this.loading() ||
      this.urgentIncidents().length > 0 ||
      this.items().length > 0 ||
      this.hasMonitoring(),
  );

  /** One summary per workspace, by slug; empty until the numbers are in. */
  readonly summaries = computed(() => {
    const map = new Map<string, WorkspaceSummary>();
    if (!this.numbers.hasValue()) return map;
    const { cards, totals } = this.numbers.value();
    for (const ws of this.workspaces())
      map.set(ws.slug, summarize(ws, cards, this.detection.values().terminalShare, totals));
    return map;
  });

  private readonly executiveInput = computed((): ExecutiveInput | null => {
    if (!this.numbers.hasValue()) return null;
    const { work, agents, now } = this.numbers.value();
    const latestReport = this.reports.hasValue()
      ? latestAutomaticReport(this.reports.value())
      : null;
    return {
      workspaces: this.workspaces(),
      summaries: this.summaries(),
      items: this.items(),
      work,
      agents,
      seesOperations: this.access.may('operations.read'),
      latestReport,
      clockAt: this.clock.at(),
      now,
      dataIsLagging: this.dataIsLagging(),
    };
  });

  /** The same without its link when the user may not open where it leads. */
  private reachable<T extends { link?: { path: string[] } | null }>(item: T): T {
    return item.link && !this.access.opens(item.link.path) ? { ...item, link: undefined } : item;
  }

  readonly executiveKpis = computed(() => {
    const inp = this.executiveInput();
    return inp ? buildExecutiveKpis(inp).map((k) => this.reachable(k)) : [];
  });

  readonly quickAnswers = computed(() => {
    const inp = this.executiveInput();
    return inp ? buildQuickAnswers(inp).map((a) => this.reachable(a)) : [];
  });

  readonly greeting = computed(() => {
    const name = firstName(this.access.userName());
    const hello = greeting(new Date().getHours());
    return name ? `${hello}, ${name}` : hello;
  });

  readonly headline = computed(() => {
    if (!this.numbers.hasValue()) return '';
    const mode: HeadlineMode = this.hasMonitoring() ? 'monitoring' : 'workspace';
    return headline(this.items().length, this.workspaces().length, mode);
  });

  readonly today = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  /** True when ingested data is older than the live slack window (archive / lagging batch). */
  readonly dataIsLagging = computed(() => {
    const at = this.clock.at();
    const now = Math.floor(Date.now() / 1000);
    return at > 0 && at < now - 3600;
  });

  /** Heading for Needs a look: "Today" for live data, or the newest ingested data date when lagging. */
  readonly lookTitle = computed(() => {
    if (!this.dataIsLagging()) return 'Today';
    const label = new Date(this.clock.at() * 1000).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
    return `Latest data (${label})`;
  });

  constructor() {
    this.shared.refresh();
  }
}
