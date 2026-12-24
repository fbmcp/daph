// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, DestroyRef, inject, Injectable, resource } from '@angular/core';
import { Router } from '@angular/router';
import { AskPanel, explainQuestion } from '../ai/ask-panel';
import { AssistEvent, AssistService, ChatMessage } from '../ai/assist';
import { withoutNotes } from '../ai/chat-memory';
import { readSaved } from '../ai/saved-questions';
import { scopeOf } from '../ai/scope';
import { Bloc } from '../core/bloc/bloc';
import { DataClock } from '../core/data-clock';
import { iso } from '../dashboards/tile-data';
import { DetectionSettings } from '../core/detection-settings';
import { Me } from '../core/me';
import { AgentsRepository } from '../data/agents.repository';
import { AnalyticsRepository } from '../data/analytics.repository';
import { AssistRepository } from '../data/assist.repository';
import { HousesRepository } from '../data/houses.repository';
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
  executivePrompts,
  latestAutomaticReport,
} from './executive-model';
import type { InlineAnswer } from './executive-overview';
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
import { ruleWorkflowIds } from './shared/workspace-resolver';
import { WorkspaceStore } from './shared/workspace-store';

export interface HubState {
  inlineAnswer: InlineAnswer | null;
  history: ChatMessage[];
  conversationId: string;
  run: number;
}

export type HubEvent =
  | { type: 'explained'; item: AttentionItem }
  | { type: 'asked'; question: string }
  | { type: 'askStopped' }
  | { type: 'askCleared' }
  | { type: 'askEvent'; run: number; event: AssistEvent }
  | { type: 'askEnded'; run: number; failure: string | null }
  | { type: 'askOpenedInChat'; question: string };

interface HomeNumbers {
  cards: WorkflowCard[];
  totals: SummaryTotal[];
  work: WorkItem[];
  agents: Agent[];
  now: number;
}

const EMPTY_INLINE_ANSWER = 'The assistant ended without an answer.';

function initialHubState(): HubState {
  return {
    inlineAnswer: null,
    history: [],
    conversationId: crypto.randomUUID(),
    run: 0,
  };
}

/**
 * The home page: executive overview, what needs a look today, then every workspace with its headline figure.
 * Four core requests (the overview, all-time workflow totals, the recent runs and the agents), plus non-blocking
 * houses summary and automatic reports list.
 */
@Injectable()
export class WorkspaceHubBloc extends Bloc<HubEvent, HubState> {
  private readonly shared = inject(WorkspaceStore);
  private readonly numbersSource = inject(OverviewNumbers);
  private readonly analytics = inject(AnalyticsRepository);
  private readonly runs = inject(RunsRepository);
  private readonly agents = inject(AgentsRepository);
  private readonly houses = inject(HousesRepository);
  private readonly incidents = inject(IncidentsRepository, { optional: true });
  private readonly reportsRepo = inject(ReportDocumentsRepository, { optional: true });
  private readonly assistRepo = inject(AssistRepository, { optional: true });
  private readonly assistService = inject(AssistService);
  private readonly clock = inject(DataClock);
  private readonly detection = inject(DetectionSettings);
  private readonly requestCache = inject(RequestCache);
  private readonly me = inject(Me);
  private readonly router = inject(Router);
  private readonly ask = inject(AskPanel);
  private readonly destroyRef = inject(DestroyRef);

  private askAbort: AbortController | null = null;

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

  /** Non-blocking list of reports so Executive Overview can link to the newest automatic briefing. */
  private readonly reports = resource({
    params: () => (this.reportsRepo ? this.requestCache.version() : undefined),
    loader: () => this.reportsRepo!.list().catch(() => []),
  });

  /** Model provenance for AI-assisted mode on Home; never fetched while AI mode is off. */
  private readonly aiInfoResource = resource({
    params: () => (this.assistService.available() && this.assistRepo ? true : undefined),
    loader: () => this.assistRepo!.info().catch(() => null),
  });

  readonly loading = computed(() => this.numbers.isLoading() && !this.numbers.hasValue());
  readonly failed = computed(() => !!this.numbers.error());

  readonly aiInfo = computed(() =>
    this.aiInfoResource.hasValue() ? (this.aiInfoResource.value() ?? null) : null,
  );

  readonly inlineAnswer = computed(() => this.state().inlineAnswer);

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

  /** Urgent open incidents across Monitoring workspaces, when incident management is opted in. */
  private readonly incidentSummary = resource({
    params: () => (this.incidents?.available && this.hasMonitoring() ? true : undefined),
    loader: async () => {
      const cfg = await this.incidents!.config().catch(() => null);
      if (!cfg?.enabled) return null;
      return this.incidents!.summary().catch(() => null);
    },
  });

  readonly urgentIncidents = computed(() => this.incidentSummary.value()?.urgent ?? []);

  /** Whether "Today" has something to say: non-monitoring deployments without houses or alerts skip it. */
  readonly showToday = computed(
    () =>
      this.failed() ||
      this.loading() ||
      !!this.ownHouses() ||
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
    const portfolio = this.portfolio.hasValue() ? (this.portfolio.value() ?? null) : null;
    const latestReport = this.reports.hasValue()
      ? latestAutomaticReport(this.reports.value())
      : null;
    return {
      workspaces: this.workspaces(),
      summaries: this.summaries(),
      items: this.items(),
      work,
      agents,
      portfolio,
      realEstate: this.realEstate(),
      latestReport,
      clockAt: this.clock.at(),
      now,
      dataIsLagging: this.dataIsLagging(),
    };
  });

  readonly executiveKpis = computed(() => {
    const inp = this.executiveInput();
    return inp ? buildExecutiveKpis(inp) : [];
  });

  readonly quickAnswers = computed(() => {
    const inp = this.executiveInput();
    return inp ? buildQuickAnswers(inp) : [];
  });

  readonly executivePrompts = computed(() => executivePrompts(this.workspaces(), readSaved()));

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

  /** True when ingested data is older than the live slack window (archive / lagging batch). */
  readonly dataIsLagging = computed(() => {
    const at = this.clock.at();
    const now = Math.floor(Date.now() / 1000);
    return at > 0 && at < now - 3600;
  });

  /** Heading for Needs a look: "Today" for live data or houses, or the newest ingested data date when lagging. */
  readonly lookTitle = computed(() => {
    if (this.ownHouses() || !this.dataIsLagging()) return 'Today';
    const label = new Date(this.clock.at() * 1000).toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
    return `Latest data (${label})`;
  });

  constructor() {
    super(initialHubState());
    this.shared.refresh();
    this.destroyRef.onDestroy(() => this.askAbort?.abort());
  }

  protected reduce(state: HubState, event: HubEvent): HubState {
    switch (event.type) {
      case 'explained':
      case 'askOpenedInChat':
        return state;

      case 'asked': {
        const q = event.question.trim();
        if (!q) return state;
        return {
          ...state,
          run: state.run + 1,
          inlineAnswer: {
            question: q,
            steps: [],
            text: '',
            tiles: [],
            busy: true,
            error: null,
          },
        };
      }

      case 'askStopped': {
        if (!state.inlineAnswer) return state;
        return {
          ...state,
          run: state.run + 1,
          inlineAnswer: { ...state.inlineAnswer, busy: false },
        };
      }

      case 'askCleared':
        return {
          ...state,
          run: state.run + 1,
          inlineAnswer: null,
          history: [],
          conversationId: crypto.randomUUID(),
        };

      case 'askEvent': {
        if (event.run !== state.run || !state.inlineAnswer) return state;
        const ans = state.inlineAnswer;
        const ev = event.event;
        switch (ev.type) {
          case 'step':
            return { ...state, inlineAnswer: { ...ans, steps: [...ans.steps, ev.text] } };
          case 'text':
            return { ...state, inlineAnswer: { ...ans, text: ans.text + ev.delta } };
          case 'tile':
            return { ...state, inlineAnswer: { ...ans, tiles: [...ans.tiles, ev.tile] } };
          case 'error':
            return { ...state, inlineAnswer: { ...ans, error: ev.message, busy: false } };
          case 'done':
            return { ...state, inlineAnswer: { ...ans, busy: false } };
          default:
            return state;
        }
      }

      case 'askEnded': {
        if (event.run !== state.run || !state.inlineAnswer) return state;
        const ans = state.inlineAnswer;
        const clean = withoutNotes(ans.text);
        const failure =
          event.failure ??
          (!ans.error && !clean && !ans.tiles.length ? EMPTY_INLINE_ANSWER : ans.error);
        const nextHistory =
          !failure && clean
            ? [
                ...state.history.slice(-6),
                { role: 'user' as const, content: ans.question },
                { role: 'assistant' as const, content: clean.slice(0, 2000) },
              ]
            : state.history;
        return {
          ...state,
          history: nextHistory,
          inlineAnswer: { ...ans, busy: false, error: failure },
        };
      }
    }
  }

  protected override handle(event: HubEvent): void {
    switch (event.type) {
      case 'explained':
        void this.explain(event.item);
        break;
      case 'asked':
        void this.runInlineAsk(event.question.trim());
        break;
      case 'askStopped':
      case 'askCleared':
        this.askAbort?.abort();
        this.askAbort = null;
        break;
      case 'askOpenedInChat':
        void this.openInFullChat(event.question);
        break;
    }
  }

  private async runInlineAsk(question: string): Promise<void> {
    if (!question || !this.assistRepo) return;
    this.askAbort?.abort();
    const controller = new AbortController();
    this.askAbort = controller;
    const { run, conversationId, history } = this.state();
    const messages: ChatMessage[] = [...history, { role: 'user', content: question }];
    const wsList = this.workspaces();
    const single = wsList.length === 1 ? wsList[0]! : null;
    const at = this.clock.at();
    const scope = single
      ? scopeOf(
          { title: single.title, preset: single.preset, workflowIds: ruleWorkflowIds(single) },
          { range: single.defaultRange, workflows: [], filters: [] },
          at,
        )
      : null;

    let failure: string | null = null;
    try {
      for await (const ev of this.assistRepo.chat(
        messages,
        null,
        conversationId,
        controller.signal,
        { scope, dataClock: iso(at) },
      )) {
        if (controller.signal.aborted) return;
        this.add({ type: 'askEvent', run, event: ev });
      }
    } catch (err) {
      if (controller.signal.aborted) return;
      failure = err instanceof Error ? err.message : 'Could not reach the assistant.';
    } finally {
      if (this.askAbort === controller) this.askAbort = null;
    }
    if (!controller.signal.aborted) {
      this.add({ type: 'askEnded', run, failure });
    }
  }

  private async openInFullChat(question: string): Promise<void> {
    const wsList = this.workspaces();
    if (wsList.length === 1) {
      const ws = wsList[0]!;
      await this.router.navigate(['/w', ws.slug]);
      await this.ask.ask(
        question,
        scopeOf(
          { title: ws.title, preset: ws.preset, workflowIds: ruleWorkflowIds(ws) },
          { range: ws.defaultRange, workflows: [], filters: [] },
          this.clock.at(),
        ),
      );
      return;
    }
    await this.ask.askOnBoards(question);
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
        this.clock.at(),
      ),
    );
  }
}
