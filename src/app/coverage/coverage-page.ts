// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  resource,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../api/generated/api';
import { listAgents } from '../api/generated/functions';
import { DataService } from '../core/data';
import { WorkflowPicker } from '../ui/workflow-picker';
import { DataClock, last24hName } from '../core/data-clock';
import { isoParam } from '../graphs/view';
import { formatBytes } from '../runs/run-stats';
import {
  agentStorage,
  buildCoverage,
  coverageSummary,
  failureRates,
  gapLabel,
  utcToday,
  WINDOW_DAYS,
  windowStart,
} from './coverage-model';

/** Which sources sent data on which days, how often runs fail, and what the agents keep. */
@Component({
  selector: 'app-coverage-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, WorkflowPicker],
  template: `
    <header class="head">
      <div>
        <h1>Coverage</h1>
        <p class="muted sub">
          Did every source send its data, day by day, over the last {{ days }} days{{ upTo() }}? A
          day counts when a run summarized the source, even if it found nothing.
        </p>
      </div>
      <div class="pick">
        <span class="faint">Workflows</span>
        <app-workflow-picker
          [workflows]="workflowIds()"
          [selected]="pickedWfs()"
          (selectedChange)="pickedWfs.set($event)"
        />
      </div>
    </header>

    @if (totals.error()) {
      <div class="error-box">The coverage could not be loaded.</div>
    } @else if (totals.isLoading() && !totals.hasValue()) {
      <div class="skeleton" style="height: 240px"></div>
    } @else {
      <section class="kpis" aria-label="Summary">
        <div class="kpi">
          <span class="label">Sources</span>
          <span class="value data">{{ summary().terminals }}</span>
        </div>
        <div class="kpi">
          <span class="label">Complete</span>
          <span class="value data">{{ summary().ok }}</span>
        </div>
        <div class="kpi" [class.warn]="summary().gaps > 0">
          <span class="label">With gaps</span>
          <span class="value data">{{ summary().gaps }}</span>
        </div>
        <div class="kpi" [class.bad]="summary().stale > 0">
          <span class="label">No data lately</span>
          <span class="value data">{{ summary().stale }}</span>
        </div>
        <div class="kpi">
          <span class="label">Days covered</span>
          <span class="value data">{{ percent(summary().share) }}</span>
        </div>
      </section>

      <section class="panel">
        <div class="panel-head">
          <h2>Sources that need a look</h2>
          <span class="faint hint">{{ problems().length }} of {{ rows().length }}</span>
        </div>
        <table class="table">
          <thead>
            <tr>
              <th>Source</th>
              <th>State</th>
              <th>Days with data</th>
              <th>Missing</th>
              <th>Last data</th>
            </tr>
          </thead>
          <tbody>
            @for (r of shown(); track r.terminal) {
              <tr
                class="clickable"
                [routerLink]="['/explore']"
                [queryParams]="{ t: r.terminal, wf: workflow() || null, range: '30d' }"
              >
                <td class="mono">{{ r.terminal }}</td>
                <td>
                  <span class="state" [attr.data-state]="r.state">
                    {{
                      r.state === 'stale'
                        ? 'No data for ' + r.daysSince + ' days'
                        : r.state === 'gaps'
                          ? 'Gaps'
                          : 'Complete'
                    }}
                  </span>
                </td>
                <td class="mono">{{ r.covered }} / {{ r.expected }}</td>
                <td class="muted">
                  @for (g of r.gaps; track g.from) {
                    <span class="chip mono">{{ label(g) }}</span>
                  } @empty {
                    <span class="faint">—</span>
                  }
                </td>
                <td class="mono faint">{{ r.lastDay }}</td>
              </tr>
            } @empty {
              <tr>
                <td colspan="5" class="muted none">No source data in this range.</td>
              </tr>
            }
          </tbody>
        </table>
        @if (rows().length > problems().length) {
          <div class="more">
            <button class="btn small" (click)="all.set(!all())">
              {{
                all()
                  ? 'Show only sources that need a look'
                  : 'Show complete sources (' + (rows().length - problems().length) + ')'
              }}
            </button>
          </div>
        }
      </section>
    }

    <section class="panel">
      <div class="panel-head">
        <h2>Failed flows</h2>
        <span class="faint hint">{{ windowName() }}, against the usual day</span>
      </div>
      @if (overview.hasValue()) {
        <table class="table">
          <thead>
            <tr>
              <th>Workflow</th>
              <th>Failed</th>
              <th>Rate</th>
              <th>Usually</th>
            </tr>
          </thead>
          <tbody>
            @for (f of failures(); track f.workflow) {
              <tr
                class="clickable"
                [routerLink]="['/explore']"
                [queryParams]="{ wf: f.workflow, range: '24h', view: 'flows' }"
              >
                <td class="mono">{{ f.workflow }}</td>
                <td class="mono">{{ f.failed }} / {{ f.total }}</td>
                <td class="mono" [class.high]="isHigh(f.rate, f.baselineRate)">
                  {{ f.rate === null ? '—' : percent(f.rate) }}
                </td>
                <td class="mono faint">
                  {{ f.baselineRate === null ? '—' : percent(f.baselineRate) }}
                </td>
              </tr>
            }
          </tbody>
        </table>
      } @else if (overview.error()) {
        <div class="error-box" style="margin: 16px">The failure rates could not be loaded.</div>
      } @else {
        <div style="padding: 16px"><div class="skeleton" style="height: 100px"></div></div>
      }
    </section>

    <section class="panel">
      <div class="panel-head">
        <h2>Retention and storage</h2>
        <span class="faint hint">as each agent reports it</span>
      </div>
      @if (agents.hasValue()) {
        <table class="table">
          <thead>
            <tr>
              <th>Agent</th>
              <th>Keeps archives for</th>
              <th>Archives held</th>
              <th>Storage used</th>
            </tr>
          </thead>
          <tbody>
            @for (s of storage(); track s.agentId) {
              <tr>
                <td>
                  <a class="mono" [routerLink]="['/settings/agents', s.agentId]">{{ s.name }}</a>
                </td>
                <td class="mono">
                  {{ s.retentionDays === null ? '—' : s.retentionDays + ' days' }}
                </td>
                <td class="mono">
                  {{ s.archives === null ? '—' : s.archives.toLocaleString('en-US') }}
                </td>
                <td class="mono">{{ bytes(s.storageBytes) }}</td>
              </tr>
            }
          </tbody>
        </table>
        <p class="faint note">
          A dash means the agent does not report it. Retention and storage are not stored by fbmcp-c
          itself.
        </p>
      } @else if (agents.error()) {
        <div class="error-box" style="margin: 16px">The agents could not be loaded.</div>
      } @else {
        <div style="padding: 16px"><div class="skeleton" style="height: 100px"></div></div>
      }
    </section>
  `,
  styles: `
    .head {
      display: flex;
      align-items: flex-end;
      justify-content: space-between;
      gap: 16px;
      flex-wrap: wrap;
      margin-bottom: 20px;
    }
    .sub {
      margin: 4px 0 0;
      max-width: 62ch;
    }
    .pick {
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: 12.5px;
    }
    .kpis {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
      margin-bottom: 16px;
      border: 1px solid var(--line);
      border-radius: var(--r-md);
      background: var(--surface);
    }
    .kpi {
      display: flex;
      flex-direction: column;
      padding: 14px 20px;
    }
    .kpi + .kpi {
      border-left: 1px solid var(--line);
    }
    .label {
      font-size: 12.5px;
      color: var(--fg-2);
    }
    .value {
      font-size: 26px;
      font-weight: 300;
      font-variant-numeric: tabular-nums;
    }
    .kpi.warn .value {
      color: var(--warn, #d97706);
    }
    .kpi.bad .value {
      color: var(--danger);
    }
    .panel {
      margin-bottom: 16px;
    }
    .state::before {
      content: '';
      display: inline-block;
      width: 7px;
      height: 7px;
      margin-right: 8px;
      border-radius: 50%;
      background: var(--ok);
    }
    .state[data-state='gaps']::before {
      background: var(--warn, #d97706);
    }
    .state[data-state='stale']::before {
      background: var(--danger);
    }
    .chip {
      margin-right: 6px;
    }
    .high {
      color: var(--danger);
    }
    .more,
    .note {
      padding: 10px 16px;
      margin: 0;
    }
    td.none {
      padding: 16px;
    }
  `,
})
export class CoveragePage {
  private readonly data = inject(DataService);
  private readonly clock = inject(DataClock);
  private readonly api = inject(Api);

  protected readonly days = WINDOW_DAYS;
  /**
   * The day the window ends before: today, or, when the newest data is older, the day after its last day, so that
   * day counts as a whole one.
   */
  private readonly today = computed(() => {
    const now = Math.floor(Date.now() / 1000);
    const at = this.clock.at(now);
    return at < now ? utcToday((at - 1) * 1000 + 86_400_000) : utcToday(now * 1000);
  });
  /** "the last 24 hours", or "the 24 hours up to 31 Dec 2025" for older data. */
  protected readonly windowName = computed(() => {
    const now = Math.floor(Date.now() / 1000);
    return last24hName(this.clock.at(now), now);
  });
  /** " up to 31 Dec 2025" when the window ends at older data; empty while data comes in. */
  protected readonly upTo = computed(() => {
    const now = Math.floor(Date.now() / 1000);
    const at = this.clock.at(now);
    if (at >= now) return '';
    const day = new Date((at - 1) * 1000).toLocaleDateString(undefined, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      timeZone: 'UTC',
    });
    return ` up to ${day}`;
  });
  protected readonly label = gapLabel;
  protected readonly bytes = formatBytes;

  /** The picked workflows; empty for all. */
  protected readonly pickedWfs = signal<string[]>([]);
  /** The same as a URL value: comma-separated, empty for all. */
  protected readonly workflow = computed(() => this.pickedWfs().join(','));
  protected readonly all = signal(false);

  protected readonly workflows = resource({ loader: () => this.data.workflows() });
  protected readonly workflowIds = computed(() =>
    (this.workflows.value() ?? []).map((w) => w.id).sort((a, b) => a.localeCompare(b)),
  );
  protected readonly agents = resource({ loader: () => this.api.invoke(listAgents) });
  protected readonly storage = computed(() =>
    this.agents.hasValue() ? this.agents.value().map(agentStorage) : [],
  );

  protected readonly totals = resource({
    params: () => ({ wfs: this.pickedWfs(), v: this.data.version(), today: this.today() }),
    loader: ({ params }) => {
      const today = params.today;
      return this.data.totalsOf(
        {
          By: 'terminal,day',
          From: `${windowStart(today)}T00:00:00Z`,
          To: `${today}T00:00:00Z`,
        },
        params.wfs,
      );
    },
  });

  protected readonly rows = computed(() =>
    this.totals.hasValue() ? buildCoverage(this.totals.value(), this.today()) : [],
  );
  protected readonly problems = computed(() => this.rows().filter((r) => r.state !== 'ok'));
  protected readonly shown = computed(() => (this.all() ? this.rows() : this.problems()));
  protected readonly summary = computed(() => coverageSummary(this.rows()));

  /** The failure rates of the 24 hours up to the newest data, against its usual day. */
  protected readonly overview = resource({
    params: () => ({ v: this.data.version(), at: this.clock.at() }),
    loader: ({ params }) => this.data.overview({ at: isoParam(params.at) }),
  });
  protected readonly failures = computed(() =>
    this.overview.hasValue() ? failureRates(this.overview.value().workflows) : [],
  );

  protected percent(share: number): string {
    return `${Math.round(share * 1000) / 10}%`;
  }

  /** A failure rate well above its usual one (twice, and at least a point more). */
  protected isHigh(rate: number | null, usual: number | null): boolean {
    return rate !== null && rate >= 0.01 && rate > (usual ?? 0) * 2;
  }
}
