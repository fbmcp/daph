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
import { RequestCache } from '../data/request-cache';
import { RunsRepository } from '../data/runs.repository';
import { agentSignals, attention, AttentionItem, runSignals } from '../overview/attention';
import { OverviewNumbers, WorkflowCard } from '../overview/overview-numbers';
import {
  firstName,
  greeting,
  headline,
  signalsOf,
  summarize,
  WorkspaceSummary,
} from './home-model';
import { WorkspaceStore } from './shared/workspace-store';
import { ruleWorkflowIds } from './shared/workspace-resolver';

export type HubEvent = { type: 'explained'; item: AttentionItem };

interface HomeNumbers {
  cards: WorkflowCard[];
  /** Everything that needs a look, worst first: events, rules, runs and agents. */
  items: AttentionItem[];
}

/**
 * The home page: what needs a look today, then every workspace with its headline figure. Three requests in all
 * (the overview, the recent runs and the agents), however many workspaces there are.
 */
@Injectable()
export class WorkspaceHubBloc extends Bloc<HubEvent, object> {
  private readonly shared = inject(WorkspaceStore);
  private readonly numbersSource = inject(OverviewNumbers);
  private readonly runs = inject(RunsRepository);
  private readonly agents = inject(AgentsRepository);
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
      const [cards, work, agents] = await Promise.all([
        this.numbersSource.load(at),
        this.runs.work(200).catch(() => []),
        this.agents.agents().catch(() => []),
      ]);
      const items = attention(
        [
          signalsOf(cards, params.d.terminalShare),
          runSignals(work, now),
          agentSignals(
            agents.filter((a) => !a.disabled),
            now,
            params.d.agentStaleMinutes * 60,
          ),
        ],
        params.d.overviewMaxItems,
      );
      return { cards, items };
    },
  });

  readonly loading = computed(() => this.numbers.isLoading() && !this.numbers.hasValue());
  readonly failed = computed(() => !!this.numbers.error());
  readonly items = computed(() => (this.numbers.hasValue() ? this.numbers.value().items : []));

  /** One summary per workspace, by slug; empty until the numbers are in. */
  readonly summaries = computed(() => {
    const map = new Map<string, WorkspaceSummary>();
    if (!this.numbers.hasValue()) return map;
    const cards = this.numbers.value().cards;
    for (const ws of this.workspaces())
      map.set(ws.slug, summarize(ws, cards, this.detection.values().terminalShare));
    return map;
  });

  readonly greeting = computed(() => {
    const name = firstName(this.me.userName());
    const hello = greeting(new Date().getHours());
    return name ? `${hello}, ${name}` : hello;
  });

  readonly headline = computed(() =>
    this.numbers.hasValue() ? headline(this.items().length, this.workspaces().length) : '',
  );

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
