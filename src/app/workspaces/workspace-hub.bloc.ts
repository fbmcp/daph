// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Router } from '@angular/router';
import { AskPanel, explainQuestion } from '../ai/ask-panel';
import { scopeOf } from '../ai/scope';
import { Bloc } from '../core/bloc/bloc';
import { DataClock } from '../core/data-clock';
import { DetectionSettings } from '../core/detection-settings';
import { Me } from '../core/me';
import { AgentsRepository } from '../data/agents.repository';
import { AnalyticsRepository } from '../data/analytics.repository';
import { HousesRepository } from '../data/houses.repository';
import type { SummaryTotal } from '../data/models/analytics';
import type { Agent } from '../data/models/fleet';
import type { WorkItem } from '../data/models/runs';
import { RequestCache } from '../data/request-cache';
import { RunsRepository } from '../data/runs.repository';
import { agentSignals, attention, AttentionItem, runSignals } from '../overview/attention';
import { OverviewNumbers, WorkflowCard } from '../overview/overview-numbers';
import {
  firstName,
  greeting,
  headline,
  HeadlineMode,
  houseToday,
  signalsOf,
  summarize,
  WorkspaceSummary,
} from './home-model';
import { WorkspaceStore } from './shared/workspace-store';
import { ruleWorkflowIds } from './shared/workspace-resolver';

export type HubEvent = { type: 'explained'; item: AttentionItem };

interface HomeNumbers {
  cards: WorkflowCard[];
  totals: SummaryTotal[];
  work: WorkItem[];
  agents: Agent[];
  now: number;
}

/**
 * The home page: what needs a look today, then every workspace with its headline figure. Four requests
 * (the overview, all-time workflow totals, the recent runs and the agents), plus the houses summary where
 * the deployment has houses.
 */
@Injectable()
export class WorkspaceHubBloc extends Bloc<HubEvent, object> {
  private readonly shared = inject(WorkspaceStore);
  private readonly numbersSource = inject(OverviewNumbers);
  private readonly analytics = inject(AnalyticsRepository);
  private readonly runs = inject(RunsRepository);
  private readonly agents = inject(AgentsRepository);
  private readonly houses = inject(HousesRepository);
  private readonly clock = inject(DataClock);
  private readonly detection = inject(DetectionSettings);
  private readonly requestCache = inject(RequestCache);
  private readonly me = inject(Me);
  private readonly router = inject(Router);
  private readonly ask = inject(AskPanel);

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
      const [cards, totals, work, agents] = await Promise.all([
        this.numbersSource.load(at),
        this.analytics.totals({ By: 'workflow', PageSize: 500 }).catch(() => []),
        this.runs.work(200).catch(() => []),
        this.agents.agents().catch(() => []),
      ]);
      return { cards, totals, work, agents, now };
    },
  });

  /** Apart from the numbers above, so a slow houses service does not hold up the rest of Home. */
  private readonly portfolio = resource({
    params: () => (this.houses.available ? true : undefined),
    loader: () => this.houses.summary().catch(() => null),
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
    );
  });

  /** The real-estate workspace, where the user's own houses live (My houses). */
  readonly realEstate = computed(
    () => this.workspaces().find((w) => w.preset === 'real-estate') ?? null,
  );

  /** The user's houses, only when they have any and there is a workspace to open them in. */
  readonly ownHouses = computed(() => {
    const s = this.portfolio.hasValue() ? this.portfolio.value() : null;
    return this.realEstate() && s?.houseCount ? { asOf: s.asOf, today: houseToday(s) } : null;
  });

  /** Whether "Today" has something to say: non-monitoring deployments without houses or alerts skip it. */
  readonly showToday = computed(
    () =>
      this.failed() ||
      this.loading() ||
      !!this.ownHouses() ||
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

  readonly greeting = computed(() => {
    const name = firstName(this.me.userName());
    const hello = greeting(new Date().getHours());
    return name ? `${hello}, ${name}` : hello;
  });

  readonly headline = computed(() => {
    if (!this.numbers.hasValue()) return '';
    const mode: HeadlineMode = this.ownHouses()
      ? 'houses'
      : this.hasMonitoring()
        ? 'monitoring'
        : 'workspace';
    return headline(
      this.items().length + (this.ownHouses()?.today.length ?? 0),
      this.workspaces().length,
      mode,
    );
  });

  readonly today = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  constructor() {
    super({});
    this.shared.refresh();
  }

  protected reduce(state: object): object {
    return state;
  }

  protected override handle(event: HubEvent): void {
    if (event.type === 'explained') void this.explain(event.item);
  }

  /**
   * Asks the assistant why an item needs a look. An item of a workspace opens that workspace, whose chat answers in
   * its scope; anything else goes to the chat beside the custom boards.
   */
  private async explain(item: AttentionItem): Promise<void> {
    const question = explainQuestion(item.text, item.why);
    const slug = item.link?.path[0] === '/w' ? item.link.path[1] : null;
    const ws = slug ? this.shared.workspaces().find((w) => w.slug === slug) : null;
    if (!ws || !item.link) {
      await this.ask.askOnBoards(question);
      return;
    }
    await this.router.navigate(item.link.path, { queryParams: item.link.query ?? {} });
    await this.ask.ask(
      question,
      scopeOf(
        { title: ws.title, preset: ws.preset, workflowIds: ruleWorkflowIds(ws) },
        { range: '24h', workflows: [], filters: [] },
      ),
    );
  }
}
