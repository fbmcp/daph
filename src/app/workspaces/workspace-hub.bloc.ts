// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, inject, Injectable, resource } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { DataClock } from '../core/data-clock';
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

export type HubEvent = never;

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
  private readonly requestCache = inject(RequestCache);
  private readonly me = inject(Me);

  readonly workflows = this.shared.list;
  readonly workspaces = this.shared.workspaces;

  private readonly numbers = resource({
    params: () => ({ at: this.clock.at(), v: this.requestCache.version() }),
    loader: async ({ params }): Promise<HomeNumbers> => {
      // Agents and runs are live: the real time. Events count back from the newest data.
      const now = Math.floor(Date.now() / 1000);
      const at = Math.min(params.at, now);
      const [cards, work, agents] = await Promise.all([
        this.numbersSource.load(at),
        this.runs.work(200).catch(() => []),
        this.agents.agents().catch(() => []),
      ]);
      const items = attention([
        signalsOf(cards),
        runSignals(work, now),
        agentSignals(
          agents.filter((a) => !a.disabled),
          now,
        ),
      ]);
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
    for (const ws of this.workspaces()) map.set(ws.slug, summarize(ws, cards));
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
}
