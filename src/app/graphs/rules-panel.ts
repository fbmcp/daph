// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  output,
  resource,
  signal,
} from '@angular/core';
import { RuleDto } from '../api/generated/models';
import { formatShare } from '../charts/format';
import { DurationChart } from '../charts/duration-chart';
import { ChartData, TimeChart, TimeRange } from '../charts/time-chart';
import { sumCounts, usualBand, usualOfEarlierDays, UsualSeries } from '../charts/usual';
import { DataService } from '../core/data';
import { plural } from '../core/dataset';
import { SegPill } from '../ui/seg-pill';
import {
  dailyOutcomeChart,
  failures,
  DurationData,
  durationData,
  formatDuration,
  histogramOutcomeChart,
  Outcome,
  OUTCOME_TOKEN,
  RuleCard,
  ruleCards,
  RulePick,
  RuleRow,
  ruleRows,
  TerminalRank,
  terminalRanks,
} from './rules';
import { isoParam, Range } from './view';

/** Buckets of the rule charts: they are at least a minute wide anyway (docs/features/rules.md). */
const RULE_BUCKETS = 160;
/** The most terminals in each ranking. */
const RANK_TOP = 10;

const numberFormat = new Intl.NumberFormat();

/** What the panel asks the page for: a rule, and optionally its flows (of one outcome or one terminal). */
export interface RuleFilter {
  rule: RulePick;
  outcome?: Outcome;
  terminal?: string;
  /** Open the rule's flows. An outcome or a terminal opens them too. */
  list?: boolean;
}

/**
 * Explore's Flows view (docs/features/rules.md), in the drill-down's shape: a sentence, one chart, one list.
 * - No rule open: one list of the rules, the ones that got worse than the period before first.
 * - A rule open (picked, or the only one): its numbers against the period before, one measure over time (Outcomes,
 *   or Duration with p95 only unless asked), and "Break down by Outcomes | Sources". Picking an outcome or a source,
 *   or "Flows ›", opens the rule's flows below.
 * Workflows without rules show nothing here.
 */
@Component({
  selector: 'app-rules-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TimeChart, DurationChart, SegPill],
  template: `
    @if (shown() && visible()) {
      <div class="fade-in">
        <div class="explain-row">
          <p class="lead">
            @if (openCard(); as c) {
              <b class="data">{{ fmt(c.count) }}</b> flows of
              <span class="mono">{{ c.rule.name }}</span>
              @if (c.count) {
                , <b class="data">{{ pct(failShare(c)) }}</b> failed or timed out
              }
              @if (openCmp()?.fails; as x) {
                &nbsp;<span
                  class="change"
                  [class.up]="x.tone === 'up'"
                  [class.down]="x.tone === 'down'"
                  [title]="x.title"
                  >{{ x.label }}</span
                >
              }
              @if (c.durations) {
                , 95% took up to <b class="data">{{ dur(c.durations.p95) }}</b>
              }
              @if (openCmp()?.slow; as x) {
                &nbsp;<span
                  class="change"
                  [class.up]="x.tone === 'up'"
                  [class.down]="x.tone === 'down'"
                  [title]="x.title"
                  >{{ x.label }}</span
                >
              }
              @if (openCmp()?.fails || openCmp()?.slow) {
                , against {{ previousText() }}
              }
              .
            } @else if (!answered()) {
              <span class="faint">Reading the rules…</span>
            } @else if (!compared()) {
              {{ rows().length }} {{ rows().length === 1 ? 'rule' : 'rules' }}; there were no flows
              {{ previousText() }} to compare with.
            } @else if (worse().length === 1) {
              <span class="mono">{{ worse()[0].card.rule.name }}</span> got worse than
              {{ previousText() }}; the other rules look as before.
            } @else if (worse().length) {
              <b>{{ worse().length }}</b> of {{ rows().length }} rules got worse than
              {{ previousText() }}.
            } @else {
              All {{ rows().length }} rules look as before.
            }
          </p>
          <ng-content />
        </div>

        @if (openCard(); as c) {
          <section class="panel chart">
            <div class="panel-head">
              <div class="seg" appSegPill role="group" aria-label="Metric">
                <button type="button" (click)="showEvents.emit()">Events</button>
                <button
                  type="button"
                  [class.on]="!byDuration()"
                  (click)="measureChange.emit('outcomes')"
                >
                  Outcomes
                </button>
                <button
                  type="button"
                  [class.on]="byDuration()"
                  (click)="measureChange.emit('duration')"
                >
                  Duration
                </button>
              </div>
              <span class="faint hint">Click a bar to drill in · drag to zoom</span>
            </div>
            <div class="body">
              @if (!byDuration()) {
                @if (outcomeChart(); as oc) {
                  @if (oc.series.length === 0) {
                    <p class="muted empty">No flows in this range.</p>
                  } @else {
                    <app-time-chart
                      [data]="oc"
                      [height]="220"
                      [usual]="usual()"
                      [scale]="scale()"
                      (bucketClick)="drill.emit($event)"
                      (rangeSelect)="zoom.emit($event)"
                    />
                    <div class="legend">
                      @for (s of oc.series; track s.label) {
                        <button
                          class="item"
                          [class.off]="!!outcome() && outcome() !== s.label"
                          [title]="'Show the ' + s.label + ' flows'"
                          (click)="pickOutcome($any(s.label))"
                        >
                          <span class="dot" [style.background]="color($any(s.label))"></span
                          >{{ s.label }}
                        </button>
                      }
                    </div>
                  }
                } @else if (outcomes.error()) {
                  <div class="error-box">The rule's outcomes could not be loaded.</div>
                } @else {
                  <div class="skeleton" style="height: 220px"></div>
                }
              } @else {
                @if (durationChart(); as dc) {
                  @if (!hasDurations(dc)) {
                    <p class="muted empty">No timed flows in this range.</p>
                  } @else {
                    <app-duration-chart
                      [data]="dc"
                      [height]="220"
                      [lines]="allLines() ? 'all' : 'p95'"
                      (bucketClick)="drill.emit($event)"
                      (rangeSelect)="zoom.emit($event)"
                    />
                    <div class="legend static">
                      @if (allLines()) {
                        <span class="item"><span class="swatch band"></span>min–max</span>
                        <span class="item"
                          ><span class="swatch" style="background: var(--danger)"></span>p99</span
                        >
                      }
                      <span class="item"
                        ><span class="swatch" style="background: var(--s5)"></span>p95: 95% of flows
                        took up to this</span
                      >
                      @if (allLines()) {
                        <span class="item"
                          ><span class="swatch" style="background: var(--fg)"></span>p50</span
                        >
                        <span class="item"
                          ><span class="swatch" style="background: var(--fg-3)"></span>avg</span
                        >
                      }
                      <button class="text-btn more" (click)="allLines.set(!allLines())">
                        {{ allLines() ? 'p95 only' : 'All percentiles' }}
                      </button>
                    </div>
                  }
                } @else if (durations.error()) {
                  <div class="error-box">The rule's durations could not be loaded.</div>
                } @else {
                  <div class="skeleton" style="height: 220px"></div>
                }
              }
              <p class="caption faint">{{ caption(c) }}</p>
            </div>
          </section>

          @if (flowsOpen()) {
            <h2 class="level">Flows</h2>
          } @else {
            <div class="breakdown">
              <span class="muted">Break down by</span>
              <div class="seg" appSegPill role="tablist" aria-label="Break down by">
                <button
                  role="tab"
                  [class.on]="by() === 'outcomes'"
                  [attr.aria-selected]="by() === 'outcomes'"
                  (click)="by.set('outcomes')"
                >
                  Outcomes
                </button>
                <button
                  role="tab"
                  [class.on]="by() === 'sources'"
                  [attr.aria-selected]="by() === 'sources'"
                  (click)="by.set('sources')"
                >
                  {{ plural(sourceLabel()) }}
                </button>
              </div>
              <button class="text-btn to-rows" (click)="showFlows()">Flows ›</button>
            </div>
            <section class="panel list">
              @if (by() === 'outcomes') {
                <ol class="rank">
                  @for (o of shownOutcomes(c); track o.outcome) {
                    <li>
                      <button
                        [class.on]="outcome() === o.outcome"
                        [title]="'Show the ' + o.outcome + ' flows'"
                        (click)="pickOutcome(o.outcome)"
                      >
                        <span class="name"
                          ><span class="dot" [style.background]="color(o.outcome)"></span
                          >{{ title(o.outcome) }}</span
                        >
                        <span class="mono num"
                          >{{ fmt(o.count) }} <span class="faint">{{ pct(o.share) }}</span></span
                        >
                        <span class="bar"
                          ><span
                            [style.width.%]="o.share * 100"
                            [style.background]="color(o.outcome)"
                          ></span
                        ></span>
                      </button>
                    </li>
                  } @empty {
                    <li class="muted empty">No flows in this range.</li>
                  }
                </ol>
              } @else if (byDuration()) {
                <p class="faint hint list-hint">Slowest first, by p95</p>
                <ol class="rank">
                  @for (r of slowest(); track r.terminal) {
                    <li>
                      <button
                        [class.on]="terminal() === r.terminal"
                        [title]="'Show the flows on ' + r.terminal"
                        (click)="pickTerminal(r.terminal)"
                      >
                        <span class="name">{{ r.terminal }}</span>
                        <span class="mono num">{{ dur(r.p95) }}</span>
                        <span class="bar"
                          ><span
                            [style.width.%]="(r.p95! / slowestMax()) * 100"
                            style="background: var(--s5)"
                          ></span
                        ></span>
                      </button>
                    </li>
                  } @empty {
                    <li class="muted empty">
                      {{ ranks.isLoading() ? 'Loading…' : 'No timed flows.' }}
                    </li>
                  }
                </ol>
              } @else {
                <p class="faint hint list-hint">Most failed flows first</p>
                <ol class="rank">
                  @for (r of mostFailed(); track r.terminal) {
                    <li>
                      <button
                        [class.on]="terminal() === r.terminal && outcome() === 'failed'"
                        [title]="'Show the failed flows on ' + r.terminal"
                        (click)="pickTerminal(r.terminal, 'failed')"
                      >
                        <span class="name">{{ r.terminal }}</span>
                        <span class="mono num"
                          >{{ fmt(r.failed) }} <span class="faint">/ {{ fmt(r.count) }}</span></span
                        >
                        <span class="bar"
                          ><span
                            [style.width.%]="(r.failed / failedMax()) * 100"
                            style="background: var(--danger)"
                          ></span
                        ></span>
                      </button>
                    </li>
                  } @empty {
                    <li class="muted empty">
                      {{ ranks.isLoading() ? 'Loading…' : 'No failed flows.' }}
                    </li>
                  }
                </ol>
              }
            </section>
          }
        } @else if (cards.error()) {
          <div class="error-box">The rules could not be loaded.</div>
        } @else {
          <section class="panel list">
            <div class="panel-head">
              <h2>Rules <span class="faint hint">worse first, then by flows</span></h2>
            </div>
            <ol class="rules">
              @for (r of rows(); track key(r.card.rule)) {
                <li>
                  <button
                    [title]="r.card.rule.description || 'Show ' + r.card.rule.name"
                    (click)="openRule(r.card.rule)"
                  >
                    <span class="r-name">
                      <span class="mono">{{ r.card.rule.name }}</span>
                      <span class="faint small"
                        >{{ multiWorkflow() ? r.card.rule.workflow + ' · ' : ''
                        }}{{ r.card.rule.kind || 'removed' }}</span
                      >
                    </span>
                    <span class="r-num"
                      ><b class="data">{{ fmt(r.card.count) }}</b>
                      <span class="faint">flows</span></span
                    >
                    <span class="r-num">
                      @if (r.card.count) {
                        <b class="data">{{ pct(failShare(r.card)) }}</b>
                        <span class="faint">failed</span>
                      }
                      @if (r.fails; as x) {
                        <span
                          class="change"
                          [class.up]="x.tone === 'up'"
                          [class.down]="x.tone === 'down'"
                          [title]="x.title"
                          >{{ x.label }}</span
                        >
                      }
                    </span>
                    <span class="r-num">
                      @if (r.card.durations) {
                        <span class="faint">p95</span>
                        <b class="data">{{ dur(r.card.durations.p95) }}</b>
                      }
                      @if (r.slow; as x) {
                        <span
                          class="change"
                          [class.up]="x.tone === 'up'"
                          [class.down]="x.tone === 'down'"
                          [title]="x.title"
                          >{{ x.label }}</span
                        >
                      }
                    </span>
                  </button>
                </li>
              }
            </ol>
            <p class="caption faint pad">
              A flow is one pass through a rule's steps, such as one request from start to end. It
              ends completed, failed, timed out or abandoned, and it takes some time.
            </p>
          </section>
        }
      </div>
    }
  `,
  styles: `
    .chart,
    .list {
      margin-top: 12px;
    }
    .body {
      padding: 12px 16px 14px;
    }
    .empty {
      margin: 0;
      padding: 16px;
    }
    .legend.static .item {
      cursor: default;
    }
    .more {
      margin-left: auto;
      font-size: 12px;
    }
    .swatch {
      display: inline-block;
      width: 14px;
      height: 3px;
      border-radius: 2px;
    }
    .swatch.band {
      height: 10px;
      background: color-mix(in srgb, var(--s1) 22%, transparent);
    }
    .list-hint {
      margin: 0;
      padding: 10px 16px 0;
      font-size: 12px;
    }
    .rules {
      list-style: none;
      margin: 0;
      padding: 6px 0;
    }
    .rules button {
      display: grid;
      grid-template-columns: minmax(0, 1fr) 110px 150px 150px;
      align-items: center;
      gap: 12px;
      width: 100%;
      padding: 8px 16px;
      border: 0;
      background: none;
      color: inherit;
      font: inherit;
      font-size: 13px;
      text-align: left;
      cursor: pointer;
    }
    .rules button:hover {
      background: var(--hover);
    }
    .r-name {
      display: flex;
      flex-direction: column;
      min-width: 0;
    }
    .r-num {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      white-space: nowrap;
    }
    .small {
      font-size: 11.5px;
    }
    .pad {
      padding: 0 16px 12px;
    }
    @media (max-width: 640px) {
      .rules button {
        grid-template-columns: minmax(0, 1fr) auto;
      }
      .r-num:nth-child(2) {
        display: none;
      }
    }
  `,
})
export class RulesPanel {
  /** The picked workflows; empty means all. */
  readonly workflows = input.required<readonly string[]>();
  readonly range = input.required<Range>();
  /** The range is long enough for daily bars (the page's summaries threshold). */
  readonly daily = input.required<boolean>();
  /** The rule in the URL, if any; the panel shows the first rule otherwise. */
  readonly rule = input<RulePick>();
  readonly outcome = input<Outcome>();
  readonly terminal = input<string>();
  readonly sourceLabel = input('Source');
  readonly scale = input<'linear' | 'log'>('linear');
  /** The chart's measure: the outcomes over time, or the durations. */
  readonly measure = input<'outcomes' | 'duration'>('outcomes');
  /** "the 30 days before": what the comparisons are against. */
  readonly previousText = input('the period before');
  /** The rule's flows are open below (`tab=rows`): the list gives way to their heading. */
  readonly flowsOpen = input(false);
  /** Its tab is the open one. */
  readonly shown = input(false);
  /** There are rules to show; null until the first answer, so the page does not say "none" too early. */
  readonly available = output<boolean | null>();
  /** The open rule (the picked one, or the first), so the page can list its flows. */
  readonly opened = output<RulePick | undefined>();

  /** A rule to open, or a rule's rows to list. */
  readonly pick = output<RuleFilter>();
  readonly drill = output<TimeRange>();
  readonly zoom = output<TimeRange>();
  readonly measureChange = output<'outcomes' | 'duration'>();
  /** Switch back to the Events trend chart from the shared metric switch. */
  readonly showEvents = output<void>();

  protected readonly byDuration = computed(() => this.measure() === 'duration');
  protected readonly plural = plural;
  /** What the open rule's list breaks the flows down by. */
  protected readonly by = signal<'outcomes' | 'sources'>('outcomes');
  /** The duration chart shows every percentile and the min–max band, not only p95. */
  protected readonly allLines = signal(false);

  private readonly data = inject(DataService);

  /** The rules of the shown workflows, with their numbers in the range. */
  protected readonly cards = resource({
    params: () => ({
      wfs: this.workflows(),
      t: this.terminal(),
      v: this.data.version(),
      ...this.range(),
    }),
    loader: ({ params }) => this.loadCards(params.wfs, params.t, params.from, params.to),
  });

  /** The same numbers in the same length of time just before, for "× before". */
  private readonly previousCards = resource({
    params: () => {
      const { from, to } = this.range();
      return {
        wfs: this.workflows(),
        t: this.terminal(),
        v: this.data.version(),
        from: from - (to - from),
        to: from,
      };
    },
    loader: ({ params }) => this.loadCards(params.wfs, params.t, params.from, params.to),
  });

  private async loadCards(
    wfs: readonly string[],
    t: string | undefined,
    from: number,
    to: number,
  ): Promise<RuleCard[]> {
    // One request for the rules of every workflow and two for their totals, split by workflow on the server;
    // a picked subset is cut out here. A single workflow is asked for by name: it keeps the answer small.
    const only = wfs.length === 1 ? wfs[0] : undefined;
    const picked = (w: string) => !wfs.length || wfs.includes(w);
    const list = (await this.data.rules(only)).filter((r) => picked(r.workflow));
    const base = { Workflow: only, Terminal: t, From: isoParam(from), To: isoParam(to) };
    const [perRule, perOutcome] = await Promise.all([
      this.data.ruleTotals({ ...base, By: 'workflow' }),
      this.data.ruleTotals({ ...base, By: 'workflow,outcome' }),
    ]);
    // Two workflows may have rules of the same name: each card reads the totals of its own workflow.
    const byWorkflow = new Map<string, RuleDto[]>();
    for (const r of list) byWorkflow.set(r.workflow, [...(byWorkflow.get(r.workflow) ?? []), r]);
    return [...byWorkflow].flatMap(([wf, rules]) =>
      ruleCards(
        rules,
        perRule.filter((x) => x.workflow === wf),
        perOutcome.filter((x) => x.workflow === wf),
      ),
    );
  }

  /** The cards of the view, kept while the next ones load so the tab does not come and go. */
  protected readonly cardList = linkedSignal<RuleCard[] | undefined, RuleCard[]>({
    source: () =>
      this.cards.hasValue() ? this.cards.value() : this.cards.error() ? [] : undefined,
    computation: (next, prev) => next ?? prev?.value ?? [],
  });

  protected readonly visible = computed(() => this.cardList().length > 0 || !!this.rule());
  protected readonly multiWorkflow = computed(
    () => new Set(this.cardList().map((c) => c.rule.workflow)).size > 1,
  );

  /** The rules with their comparisons, the ones that got worse first. */
  protected readonly rows = computed<RuleRow[]>(() =>
    ruleRows(this.cardList(), this.previousList()),
  );
  /** The period before, kept while the next one loads, so the comparisons do not blink on each live refresh. */
  private readonly previousList = linkedSignal<RuleCard[] | undefined, RuleCard[] | null>({
    source: () => (this.previousCards.hasValue() ? this.previousCards.value() : undefined),
    computation: (next, prev) => next ?? prev?.value ?? null,
  });
  protected readonly worse = computed(() => this.rows().filter((r) => r.score > 0));
  /** Some rule has a comparison: there were flows in the period before. */
  protected readonly compared = computed(() => this.rows().some((r) => r.fails || r.slow));

  /** The open rule: the one in the URL, or the only one. With several and none picked, the list shows. */
  protected readonly openCard = computed(() => {
    const list = this.cardList();
    const r = this.rule();
    if (r) return list.find((c) => c.rule.workflow === r.workflow && c.rule.name === r.name);
    return list.length === 1 ? list[0] : undefined;
  });
  protected readonly openCmp = computed(() => {
    const c = this.openCard();
    return c ? this.rows().find((r) => r.card === c) : undefined;
  });
  private readonly open = computed(() => {
    const c = this.openCard();
    return c ? { workflow: c.rule.workflow, name: c.rule.name } : undefined;
  });

  private readonly chartParams = computed(() => {
    const r = this.open();
    if (!this.shown() || !r) return undefined;
    return {
      ...r,
      t: this.terminal(),
      daily: this.daily(),
      v: this.data.version(),
      ...this.range(),
    };
  });

  /** Instances per outcome over time: per UTC day from the summaries on long ranges, per bucket otherwise. */
  protected readonly outcomes = resource({
    params: () => this.chartParams(),
    loader: async ({ params: p }): Promise<ChartData> => {
      const base = {
        Workflow: p.workflow,
        Rule: p.name,
        Terminal: p.t,
        From: isoParam(p.from),
        To: isoParam(p.to),
      };
      if (p.daily) {
        const totals = await this.data.ruleTotals({ ...base, By: 'day,outcome' });
        return dailyOutcomeChart(totals, { from: p.from, to: p.to });
      }
      const h = await this.data.ruleHistogram({ ...base, By: 'outcome', Buckets: RULE_BUCKETS });
      return histogramOutcomeChart(h);
    },
  });

  protected readonly durations = resource({
    params: () => this.chartParams(),
    loader: async ({ params: p }): Promise<DurationData> =>
      durationData(
        await this.data.ruleDurations({
          Workflow: p.workflow,
          Rule: p.name,
          Terminal: p.t,
          From: isoParam(p.from),
          To: isoParam(p.to),
          Buckets: RULE_BUCKETS,
        }),
      ),
  });

  /** The terminals of the open rule: totals by terminal, and by terminal and outcome. */
  protected readonly ranks = resource({
    params: () => this.chartParams(),
    loader: async ({ params: p }) => {
      const base = {
        Workflow: p.workflow,
        Rule: p.name,
        Terminal: p.t,
        From: isoParam(p.from),
        To: isoParam(p.to),
      };
      const [perTerminal, perOutcome] = await Promise.all([
        this.data.ruleTotals({ ...base, By: 'terminal' }),
        this.data.ruleTotals({ ...base, By: 'terminal,outcome' }),
      ]);
      return {
        slowest: terminalRanks(perTerminal, perOutcome, false).slice(0, RANK_TOP),
        failed: terminalRanks(perTerminal, perOutcome, true).slice(0, RANK_TOP),
      };
    },
  });

  /** Charts kept while the next view loads, like the main chart. */
  protected readonly outcomeChart = linkedSignal<ChartData | undefined, ChartData | undefined>({
    source: () => (this.outcomes.hasValue() ? this.outcomes.value() : undefined),
    computation: (next, prev) => next ?? prev?.value,
  });
  /** Under 3 days: the flows per bucket at the same time of day over the last week (charts/usual.ts). */
  private readonly usualShort = resource({
    params: () => {
      const p = this.chartParams();
      return p && !p.daily ? p : undefined;
    },
    loader: ({ params: p }): Promise<UsualSeries | null> =>
      usualOfEarlierDays(async (shift) => {
        const h = await this.data.ruleHistogram({
          Workflow: p.workflow,
          Rule: p.name,
          Terminal: p.t,
          From: isoParam(p.from - shift),
          To: isoParam(p.to - shift),
          Buckets: RULE_BUCKETS,
        });
        return sumCounts(h.series.map((s) => s.counts));
      }),
  });

  /** The usual number of flows, behind the outcomes: per day on long ranges, per time of day on short ones. */
  protected readonly usual = computed(() => {
    const c = this.outcomeChart();
    if (!c || c.series.length === 0) return null;
    const total = sumCounts(c.series.map((s) => s.counts));
    if (this.daily()) return usualBand(total);
    const u = this.usualShort.hasValue() ? this.usualShort.value() : null;
    return u && u.mid.length === c.x.length ? u : null;
  });
  protected readonly durationChart = linkedSignal<
    DurationData | undefined,
    DurationData | undefined
  >({
    source: () => (this.durations.hasValue() ? this.durations.value() : undefined),
    computation: (next, prev) => next ?? prev?.value,
  });

  protected readonly slowest = computed<TerminalRank[]>(() =>
    this.ranks.hasValue() ? this.ranks.value().slowest : [],
  );
  protected readonly mostFailed = computed<TerminalRank[]>(() =>
    this.ranks.hasValue() ? this.ranks.value().failed : [],
  );
  protected readonly slowestMax = computed(() =>
    Math.max(1, ...this.slowest().map((r) => r.p95 ?? 0)),
  );
  protected readonly failedMax = computed(() =>
    Math.max(1, ...this.mostFailed().map((r) => r.failed)),
  );

  /** The first answer came (rules or an error); stays true while later views load. */
  protected readonly answered = linkedSignal<boolean, boolean>({
    source: () => this.cards.hasValue() || !!this.cards.error(),
    computation: (next, prev) => next || (prev?.value ?? false),
  });

  constructor() {
    effect(() => this.available.emit(this.answered() || this.rule() ? this.visible() : null));
    effect(() => this.opened.emit(this.open()));
  }

  protected key(r: RuleDto): string {
    return `${r.workflow}:${r.name}`;
  }

  protected isOpen(r: RuleDto): boolean {
    const o = this.open();
    return !!o && o.workflow === r.workflow && o.name === r.name;
  }

  protected openRule(r: RuleDto): void {
    this.pick.emit({ rule: { workflow: r.workflow, name: r.name } });
  }

  /** An outcome's rows; picking the picked outcome again drops it. */
  protected pickOutcome(o: Outcome): void {
    const r = this.open();
    if (!r) return;
    this.pick.emit({ rule: r, outcome: this.outcome() === o ? undefined : o });
  }

  protected pickTerminal(terminal: string, outcome?: Outcome): void {
    const r = this.open();
    if (r) this.pick.emit({ rule: r, terminal, outcome });
  }

  /** The outcomes that happened; a duration rule has no forbidden step, so it never fails. */
  protected shownOutcomes(c: RuleCard): RuleCard['outcomes'] {
    return c.outcomes.filter(
      (o) => o.count > 0 && !(o.outcome === 'failed' && c.rule.kind === 'duration'),
    );
  }

  /** The share of the flows that failed or timed out. */
  protected failShare(c: RuleCard): number {
    return c.count ? failures(c) / c.count : 0;
  }

  /** Under the chart: what the rule is, and what one bar is. */
  protected caption(c: RuleCard): string {
    const what = c.rule.description ? `${c.rule.description.replace(/\.$/, '')}. ` : '';
    const within = c.rule.within ? ` A flow has ${c.rule.within} to complete.` : '';
    return this.byDuration()
      ? `${what}Each point is how long the flows that started then took.${within}`
      : `${what}Each bar counts the flows that started then, by how they ended.${within}${this.usual() ? this.usualText() : ''}`;
  }

  /** The caption's sentence on the grey band: per day on long ranges, per time of day on short ones. */
  private usualText(): string {
    return this.daily()
      ? ' The grey band is the usual day: the middle half of the days shown, the dashed line their median.'
      : ' The grey band is the usual for that time of day: the middle half of the last 7 days, the dashed line their median.';
  }

  /** The rule's flows, of the picked outcome and source if any. */
  protected showFlows(): void {
    const r = this.open();
    if (r) this.pick.emit({ rule: r, outcome: this.outcome(), list: true });
  }

  protected hasDurations(d: DurationData): boolean {
    return d.count.some((c) => c > 0);
  }

  protected color(o: Outcome): string {
    return `var(${OUTCOME_TOKEN[o]})`;
  }

  protected title(o: string): string {
    return o.charAt(0).toUpperCase() + o.slice(1);
  }

  protected dur(v: number | string | null | undefined): string {
    return formatDuration(v);
  }

  protected pct(v: number): string {
    return formatShare(v);
  }

  protected fmt(n: number): string {
    return numberFormat.format(n);
  }
}
