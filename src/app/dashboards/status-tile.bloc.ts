// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable, resource } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';
import { DataClock } from '../core/data-clock';
import { Access } from '../core/access';
import { DetectionSettings } from '../core/detection-settings';
import { AgentsRepository } from '../data/agents.repository';
import type { TileSpec } from '../data/dashboard-types';
import { RequestCache } from '../data/request-cache';
import { RunsRepository } from '../data/runs.repository';
import {
  agentSignals,
  ago,
  attention,
  eventSignals,
  isOnline,
  ruleSignals,
  resolveThresholds,
  runSignals,
  Thresholds,
} from '../overview/attention';
import { OverviewNumbers } from '../overview/overview-numbers';
import { workState } from '../runs/status';
import { specWorkflows } from './spec';

export interface StatusTileState {
  spec: TileSpec | null;
  /** Attention thresholds for this tile; they win over each workflow's own. */
  config: Partial<Thresholds>;
}

export type StatusTileEvent = { type: 'opened'; spec: TileSpec; config: Partial<Thresholds> };

export interface Line {
  text: string;
  side: string;
  tone: string;
  path?: string[];
  query?: Record<string, string>;
}

@Injectable()
export class StatusTileBloc extends Bloc<StatusTileEvent, StatusTileState> {
  private readonly access = inject(Access);
  private readonly agents = inject(AgentsRepository);
  private readonly runs = inject(RunsRepository);
  private readonly requestCache = inject(RequestCache);
  private readonly numbers = inject(OverviewNumbers);
  private readonly clock = inject(DataClock);
  private readonly detection = inject(DetectionSettings);

  /** One line per item: a tone dot, the text, a short note on the right, and where it leads. */
  readonly view = resource({
    params: () => {
      const { spec, config } = this.state();
      return !spec || spec.kind === 'note'
        ? undefined
        : {
            kind: spec.kind,
            thresholds: config,
            // All workflows (empty), one, or a set.
            wfs: specWorkflows(spec),
            limit: Number(spec.limit ?? this.detection.values().overviewMaxItems),
            d: this.detection.values(),
            v: this.requestCache.version(),
            at: this.clock.at(),
          };
    },
    loader: async ({ params }): Promise<Line[]> => {
      // Agents and runs are live: the real time. Attention counts back from the newest data.
      const now = Math.floor(Date.now() / 1000);
      const at = Math.min(params.at, now);
      const operations = await this.access.allows('operations.read');
      if (!operations && params.kind !== 'attention')
        return [{ text: 'Only those who run this installation see this.', side: '', tone: '' }];
      if (params.kind === 'agents') {
        const agents = await this.agents.agents();
        return agents
          .filter((a) => !a.disabled)
          .map((a) => {
            const on = isOnline(a, now, params.d.agentStaleMinutes * 60);
            return {
              text: a.displayName || a.id,
              side: on ? 'online' : `seen ${ago(a.lastSeenAt, now)}`,
              tone: on ? 'ok' : 'bad',
              path: ['/administration/agents'],
            };
          })
          .sort((a, b) =>
            a.tone === b.tone ? a.text.localeCompare(b.text) : a.tone === 'bad' ? -1 : 1,
          );
      }
      const work = (operations ? await this.runs.work(200) : []).filter(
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
        operations ? this.agents.agents() : [],
      ]);
      const items = attention(
        [
          ...cards.map((c) =>
            eventSignals(
              { ...c, thresholds: resolveThresholds(c.thresholds, params.thresholds) },
              params.d.terminalShare,
            ),
          ),
          ...cards.flatMap((c) =>
            c.rules.map((r) =>
              ruleSignals({
                ...r,
                thresholds: resolveThresholds(r.thresholds, params.thresholds),
              }),
            ),
          ),
          runSignals(work, now),
          agentSignals(
            agents.filter(
              (a) => !params.wfs.length || a.workflows.some((w) => params.wfs.includes(w)),
            ),
            now,
            params.d.agentStaleMinutes * 60,
          ),
        ],
        params.d.overviewMaxItems,
      );
      return items.slice(0, params.limit).map((i) => ({
        text: i.text,
        side: i.why,
        tone: i.kind === 'slow' ? 'warn' : 'bad',
        path: i.link?.path,
        query: i.link?.query,
      }));
    },
  });

  constructor() {
    super({ spec: null, config: {} });
  }

  protected reduce(state: StatusTileState, event: StatusTileEvent): StatusTileState {
    const { spec, config } = event;
    return spec === state.spec && config === state.config ? state : { spec, config };
  }
}
