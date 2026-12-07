// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  resource,
  signal,
} from '@angular/core';
import { ChartData } from '../charts/time-chart';
import { DataService } from '../core/data';
import {
  againstDayBefore,
  bestLag,
  coOccurrence,
  daysOf,
  spearman,
  strengthWord,
  together,
  UNUSUAL_LIFT,
  UNUSUAL_MIN,
} from './correlate';
import { DAY, isoParam, widthLabel } from './view';

const numberFormat = new Intl.NumberFormat();
const percent = new Intl.NumberFormat(undefined, { style: 'percent', maximumFractionDigits: 0 });
/** How two workflows move, in words. */
const PHRASES = {
  strongly: 'rise and fall together strongly',
  somewhat: 'rise and fall together somewhat',
  hardly: 'hardly rise and fall together',
  opposite: 'move in opposite directions',
} as const;
/** Source-days listed before "Show all". */
const TOP = 8;

/**
 * "How they relate", under Explore's chart when exactly two workflows are picked (docs/features/graphs.md): whether
 * they rise and fall together over time, whether one follows the other, and which sources and days both were
 * unusually high on. It reads only summaries and the chart the page already has.
 */
@Component({
  selector: 'app-together-panel',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel together" aria-label="How the two workflows relate">
      <div class="panel-head">
        <h2>How they relate</h2>
      </div>
      <div class="body">
        @if (overTime(); as o) {
          <p>
            Over time ({{ o.width }} buckets{{
              o.dayBefore ? ', each against the same time the day before' : ''
            }}),
            <b class="data"><span class="dot" [style.background]="colorA()"></span>{{ a() }}</b>
            and
            <b class="data"><span class="dot" [style.background]="colorB()"></span>{{ b() }}</b>
            {{ o.phrase }}
            <span class="faint mono" title="Spearman's rank correlation, −1 to 1"
              >(ρ {{ o.r }})</span
            >.
            @if (o.lead) {
              <b class="data">{{ o.lead.second }}</b> tends to follow
              <b class="data">{{ o.lead.first }}</b> by about {{ o.lead.by }}.
            }
          </p>
        } @else if (!daily() && dayBefore.isLoading()) {
          <div class="skeleton" style="height: 24px"></div>
        } @else {
          <p class="muted">
            Too few time buckets, or one workflow has no events, to say how they move together.
          </p>
        }

        @if (!daily()) {
          <p class="muted">
            Pick 3 days or more to see the sources and days both were unusually high on.
          </p>
        } @else if (cells.error()) {
          <div class="error-box">The daily numbers could not be loaded.</div>
        } @else if (result(); as t) {
          @if (t.co; as c) {
            <p>
              On <b class="data">{{ fmt(t.both.length) }}</b> of the
              <b class="data">{{ fmt(t.unusualA) }}</b> source-days when
              <b class="data">{{ a() }}</b> was unusually high, <b class="data">{{ b() }}</b> was
              too (<b>{{ pct(c.withA) }}</b
              >, against {{ pct(c.otherwise) }} on the other source-days).
            </p>
          } @else {
            <p class="muted">
              <span class="data">{{ a() }}</span> was not unusually high on any source-day in this
              range.
            </p>
          }
          @if (t.both.length) {
            <table class="table">
              <thead>
                <tr>
                  <th>Source</th>
                  <th>Day</th>
                  <th class="num">{{ a() }}</th>
                  <th class="num">{{ b() }}</th>
                </tr>
              </thead>
              <tbody>
                @for (c of shown(); track c.terminal + c.day) {
                  <tr
                    tabindex="0"
                    [title]="'Open ' + c.terminal + ' on ' + c.day"
                    (click)="pick.emit({ terminal: c.terminal, day: c.day })"
                    (keydown.enter)="pick.emit({ terminal: c.terminal, day: c.day })"
                  >
                    <td class="mono">{{ c.terminal }}</td>
                    <td class="mono">{{ c.day }}</td>
                    <td class="num mono">
                      {{ fmt(c.a) }} <span class="lift">{{ lift(c.liftA) }}</span>
                    </td>
                    <td class="num mono">
                      {{ fmt(c.b) }} <span class="lift">{{ lift(c.liftB) }}</span>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
            @if (t.both.length > top) {
              <button class="btn small more" (click)="all.set(!all())">
                {{ all() ? 'Show top ' + top : 'Show all ' + t.both.length }}
              </button>
            }
          }
          <p class="caption faint">
            Unusual: at least {{ unusualLift }}× the workflow's usual day on that source (its median
            over the range) and {{ unusualMin }} events or more. Each workflow is measured against
            itself, so busy sources do not look linked just for being busy.
          </p>
        } @else {
          <div class="skeleton" style="height: 120px"></div>
        }
      </div>
    </section>
  `,
  styles: `
    .together {
      margin-top: 16px;
    }
    .body {
      padding: 4px 16px 16px;
    }
    p {
      margin: 8px 0;
      line-height: 1.6;
    }
    .dot {
      display: inline-block;
      width: 8px;
      height: 8px;
      border-radius: 50%;
      margin-right: 6px;
      vertical-align: 1px;
    }
    table {
      width: 100%;
      margin-top: 8px;
    }
    tbody tr {
      cursor: pointer;
    }
    tbody tr:hover {
      background: color-mix(in srgb, var(--fg) 4%, transparent);
    }
    .num {
      text-align: right;
    }
    .lift {
      color: var(--danger);
      font-size: 11px;
    }
    .more {
      margin-top: 8px;
    }
    .caption {
      margin-top: 12px;
      font-size: 12px;
    }
  `,
})
export class TogetherPanel {
  readonly a = input.required<string>();
  readonly b = input.required<string>();
  readonly colorA = input('var(--fg)');
  readonly colorB = input('var(--fg)');
  /** The page's chart, with one series per workflow labeled by its id. */
  readonly chart = input.required<ChartData>();
  readonly range = input.required<{ from: number; to: number }>();
  /** 3 days or more: the summaries have one row per source and day. */
  readonly daily = input.required<boolean>();
  readonly terminal = input<string>();
  readonly pick = output<{ terminal: string; day: string }>();

  private readonly data = inject(DataService);
  protected readonly top = TOP;
  protected readonly unusualLift = UNUSUAL_LIFT;
  protected readonly unusualMin = UNUSUAL_MIN;
  protected readonly all = signal(false);

  protected readonly overTime = computed(() => {
    const c = this.chart();
    const ca = c.series.find((s) => s.label === this.a())?.counts;
    const cb = c.series.find((s) => s.label === this.b())?.counts;
    if (!ca || !cb) return null;
    let sa: ArrayLike<number> = ca;
    let sb: ArrayLike<number> = cb;
    if (!this.daily()) {
      // Under 3 days, compare what differs from the same time the day before, not the time of day itself.
      const before = this.dayBefore.hasValue() ? this.dayBefore.value() : null;
      if (!before || before[0].histogram.bucketSeconds !== c.bucketSeconds) return null;
      const prev = (i: number) => ({
        x: before[i].histogram.x,
        counts:
          before[i].histogram.series[0]?.counts ?? new Float64Array(before[i].histogram.x.length),
      });
      sa = againstDayBefore(c.x, ca, prev(0));
      sb = againstDayBefore(c.x, cb, prev(1));
    }
    const r = spearman(sa, sb);
    if (r === null) return null;
    const lag = bestLag(sa, sb);
    return {
      r: r.toFixed(2).replace('-', '−'),
      phrase: PHRASES[strengthWord(r)],
      width: widthLabel(c.bucketSeconds),
      dayBefore: !this.daily(),
      lead: lag
        ? {
            first: lag.lag > 0 ? this.a() : this.b(),
            second: lag.lag > 0 ? this.b() : this.a(),
            by: widthLabel(Math.abs(lag.lag) * c.bucketSeconds),
          }
        : null,
    };
  });

  /** Under 3 days: both workflows a day earlier, on the chart's buckets, to take out the time of day. */
  protected readonly dayBefore = resource({
    params: () => {
      if (this.daily()) return undefined;
      const c = this.chart();
      return {
        a: this.a(),
        b: this.b(),
        t: this.terminal(),
        v: this.data.version(),
        // Enough buckets for the chart's width, and too few for the next narrower one.
        buckets: c.x.length + 1,
        ...this.range(),
      };
    },
    loader: ({ params }) =>
      this.data.workflowHistograms(
        {
          Terminal: params.t,
          From: isoParam(params.from - DAY),
          To: isoParam(params.to - DAY),
          Buckets: params.buckets,
        },
        [params.a, params.b],
      ),
  });

  /** Each workflow's events per source and day, from the summaries. */
  protected readonly cells = resource({
    params: () =>
      this.daily()
        ? {
            a: this.a(),
            b: this.b(),
            t: this.terminal(),
            v: this.data.version(),
            ...this.range(),
          }
        : undefined,
    loader: ({ params }) => {
      const base = {
        Terminal: params.t,
        From: isoParam(params.from),
        To: isoParam(params.to),
        By: 'terminal,day',
      };
      return Promise.all([
        this.data.totals({ ...base, Workflow: params.a }),
        this.data.totals({ ...base, Workflow: params.b }),
      ]);
    },
  });

  protected readonly result = computed(() => {
    if (!this.cells.hasValue()) return null;
    const [ra, rb] = this.cells.value();
    const t = together(ra, rb, daysOf(this.range()));
    return { ...t, co: coOccurrence(t) };
  });

  protected shown() {
    const both = this.result()?.both ?? [];
    return this.all() ? both : both.slice(0, TOP);
  }

  protected fmt(n: number): string {
    return numberFormat.format(n);
  }

  protected pct(x: number): string {
    return percent.format(x);
  }

  protected lift(x: number): string {
    return `${x >= 10 ? Math.round(x) : x.toFixed(1)}×`;
  }
}
