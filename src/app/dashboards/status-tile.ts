// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  resource,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../api/generated/api';
import { listAgents, listWork } from '../api/generated/functions';
import { TileSpec } from '../api/generated/models';
import { DataService } from '../core/data';
import { DataClock } from '../core/data-clock';
import {
  agentSignals,
  ago,
  attention,
  eventSignals,
  isOnline,
  ruleSignals,
  runSignals,
} from '../overview/attention';
import { buildCoverage, coverageText, utcToday, windowStart } from '../coverage/coverage-model';
import { OverviewNumbers } from '../overview/overview-numbers';
import { workState } from '../runs/status';
import { specWorkflows } from './spec';

/**
 * The status tiles: what needs attention, the newest runs, the agents, and a note (docs/features/dashboards.md).
 * They show the present, so they take no range; attention and runs may be narrowed to one workflow.
 */
@Component({
  selector: 'app-status-tile',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    @switch (spec().kind) {
      @case ('note') {
        <p class="note">{{ spec().note }}</p>
      }
      @default {
        @if (view.isLoading() && !view.hasValue()) {
          <div class="skeleton skel"></div>
        } @else if (view.error()) {
          <p class="muted">Could not read this tile's data.</p>
        } @else if (view.value(); as v) {
          @if (!v.length) {
            <p class="muted empty">{{ emptyText() }}</p>
          }
          <ul class="list">
            @for (i of v; track $index) {
              <li>
                <a [routerLink]="i.path" [queryParams]="i.query">
                  <i class="dot" [attr.data-tone]="i.tone"></i>
                  <span class="text">{{ i.text }}</span>
                  <span class="faint side">{{ i.side }}</span>
                </a>
              </li>
            }
          </ul>
        }
      }
    }
  `,
  styles: `
    :host {
      display: block;
      min-height: 0;
    }
    .note {
      margin: 0;
      white-space: pre-wrap;
      font-size: 13.5px;
      line-height: 1.5;
    }
    .skel {
      height: 120px;
    }
    .empty {
      margin: 0 0 4px;
      font-size: 13px;
    }
    .list {
      margin: 0;
      padding: 0;
      list-style: none;
    }
    a {
      display: grid;
      grid-template-columns: 10px minmax(0, 1fr) auto;
      align-items: baseline;
      gap: 8px;
      padding: 5px 2px;
      border-bottom: 1px solid var(--line);
      color: inherit;
      font-size: 13px;
      text-decoration: none;
    }
    li:last-child a {
      border-bottom: 0;
    }
    a:hover .text {
      text-decoration: underline;
    }
    .text {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .side {
      font-size: 12px;
      white-space: nowrap;
    }
    .dot {
      width: 7px;
      height: 7px;
      border-radius: 50%;
      background: var(--fg-3);
    }
    .dot[data-tone='bad'] {
      background: var(--danger);
    }
    .dot[data-tone='warn'] {
      background: var(--warn, #d97706);
    }
    .dot[data-tone='ok'] {
      background: var(--ok);
    }
    .dot[data-tone='run'] {
      background: var(--accent);
    }
  `,
})
export class StatusTile {
  readonly spec = input.required<TileSpec>();

  private readonly api = inject(Api);
  private readonly data = inject(DataService);
  private readonly numbers = inject(OverviewNumbers);
  private readonly clock = inject(DataClock);

  protected readonly emptyText = computed(() => {
    switch (this.spec().kind) {
      case 'attention':
        return 'Nothing unusual in the last 24 hours.';
      case 'runs':
        return 'No runs yet.';
      case 'coverage':
        return 'Every source sent its data on every day.';
      default:
        return 'No agents registered.';
    }
  });

  /** One line per item: a tone dot, the text, a short note on the right, and where it leads. */
  protected readonly view = resource({
    params: () =>
      this.spec().kind === 'note'
        ? undefined
        : {
            kind: this.spec().kind,
            // All workflows (empty), one, or a set.
            wfs: specWorkflows(this.spec()),
            limit: Number(this.spec().limit ?? 8),
            v: this.data.version(),
            at: this.clock.at(),
          },
    loader: async ({ params }): Promise<Line[]> => {
      // Agents and runs are live: the real time. Coverage and attention count back from the newest data.
      const now = Math.floor(Date.now() / 1000);
      const at = Math.min(params.at, now);
      if (params.kind === 'coverage') {
        const today = at < now ? utcToday((at - 1) * 1000 + 86_400_000) : utcToday(now * 1000);
        const totals = await this.data.totalsOf(
          {
            By: 'terminal,day',
            From: `${windowStart(today)}T00:00:00Z`,
            To: `${today}T00:00:00Z`,
            PageSize: 5000,
          },
          params.wfs,
        );
        return buildCoverage(totals, today)
          .filter((r) => r.state !== 'ok')
          .slice(0, params.limit)
          .map((r) => ({
            text: coverageText(r),
            side: r.state === 'stale' ? `last ${r.lastDay}` : `${r.covered}/${r.expected} days`,
            tone: r.state === 'stale' ? 'bad' : 'warn',
            path: ['/explore'],
            query: {
              t: r.terminal,
              ...(params.wfs.length ? { wf: params.wfs.join(',') } : {}),
              range: '30d',
            },
          }));
      }
      if (params.kind === 'agents') {
        const agents = await this.api.invoke(listAgents);
        return agents
          .filter((a) => !a.disabled)
          .map((a) => {
            const on = isOnline(a, now);
            return {
              text: a.displayName || a.id,
              side: on ? 'online' : `seen ${ago(a.lastSeenAt, now)}`,
              tone: on ? 'ok' : 'bad',
              path: ['/settings/agents'],
            };
          })
          .sort((a, b) =>
            a.tone === b.tone ? a.text.localeCompare(b.text) : a.tone === 'bad' ? -1 : 1,
          );
      }
      const work = (await this.api.invoke(listWork, { PageSize: 200 })).items.filter(
        (w) => !params.wfs.length || params.wfs.includes(w.workflowId),
      );
      if (params.kind === 'runs') {
        return work
          .slice()
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .slice(0, params.limit)
          .map((w) => {
            const s = workState(w);
            return {
              text: `${w.workflowId} · ${s.label}`,
              side: ago(w.finishedAt ?? w.claimedAt ?? w.createdAt, now),
              tone: s.tone,
              path: ['/runs', w.workId],
            };
          });
      }
      // attention: the Overview's list, for one workflow or all.
      const [cards, agents] = await Promise.all([
        this.numbers
          .load(at, params.wfs.length === 1 ? params.wfs[0] : undefined)
          .then((cards) =>
            params.wfs.length > 1 ? cards.filter((c) => params.wfs.includes(c.id)) : cards,
          ),
        this.api.invoke(listAgents),
      ]);
      const items = attention([
        ...cards.map((c) => eventSignals(c)),
        ...cards.flatMap((c) => c.rules.map((r) => ruleSignals(r))),
        runSignals(work, now),
        agentSignals(
          agents.filter(
            (a) => !params.wfs.length || a.workflows.some((w) => params.wfs.includes(w)),
          ),
          now,
        ),
      ]);
      return items.slice(0, params.limit).map((i) => ({
        text: i.text,
        side: i.why,
        tone: i.kind === 'slow' ? 'warn' : 'bad',
        path: i.link.path,
        query: i.link.query,
      }));
    },
  });
}

interface Line {
  text: string;
  side: string;
  tone: string;
  path: string[];
  query?: Record<string, string>;
}
