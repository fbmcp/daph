// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { DetectionSettings } from '../core/detection-settings';
import { inject, Injectable } from '@angular/core';
import type { OverviewRuleWindow } from '../data/models/rules';
import type { Workflow } from '../data/models/workflows';
import { Dataset, datasetOf, isTimed } from '../core/dataset';
import { AnalyticsRepository } from '../data/analytics.repository';
import { WorkflowsRepository } from '../data/workflows.repository';
import { isoParam } from '../graphs/view';
import { RuleNumbers, RuleWindow, thresholdsOf, usualDay, WorkflowNumbers } from './attention';

/** One workflow's numbers on the Overview: the last 24 hours against the usual day, and its rules. */
export interface WorkflowCard extends WorkflowNumbers {
  description: string | null;
  usual: number;
  /** The newest data of the workflow, for "Data: 4 min ago". */
  lastTs: string | null;
  rules: RuleNumbers[];
  dataset: Dataset;
  /** A dedupe workflow's last deduped run and the rows stored now. */
  dedupe: Workflow['dedupe'];
}

/**
 * Reads the Overview's numbers: per workflow, the baseline days, the last 24 hours, its terminals and its rules
 * Used by the Overview page and the dashboards' "attention" tile.
 */
@Injectable({ providedIn: 'root' })
export class OverviewNumbers {
  private readonly analyticsRepo = inject(AnalyticsRepository);
  private readonly workflowsRepo = inject(WorkflowsRepository);
  private readonly detection = inject(DetectionSettings);

  /** Every workflow's numbers at `now` (epoch seconds), or only those of `only`: one request to fbmcp-c. */
  async load(now: number, only?: string): Promise<WorkflowCard[]> {
    const [o, list] = await Promise.all([
      this.analyticsRepo.overview({ at: isoParam(now), workflow: only }),
      this.workflowsRepo.workflows(),
    ]);
    const byId = new Map(list.map((w) => [w.id, w]));
    return o.workflows
      .map((w): WorkflowCard => {
        const daily = w.days.map((d) => Number(d.matched));
        const thresholds = thresholdsOf(w.thresholds, this.detection.thresholds());
        const dataset = datasetOf(byId.get(w.workflow));
        return {
          dataset,
          dedupe: byId.get(w.workflow)?.dedupe ?? null,
          timed: isTimed(dataset),
          id: w.workflow,
          description: w.description,
          days: daily,
          last24h: Number(w.last24h),
          terminals24h: w.terminals24h.map((t) => ({
            terminal: t.terminal,
            count: Number(t.count),
          })),
          terminalBaseline: Object.fromEntries(
            w.terminalBaseline.map((t) => [t.terminal, Number(t.count)]),
          ),
          thresholds,
          usual: usualDay(daily),
          lastTs: w.lastTs,
          rules: w.rules.map((r) => ({
            workflow: w.workflow,
            name: r.rule,
            kind: r.kind,
            last24h: ruleWindow(r.last24h),
            baseline: ruleWindow(r.baseline),
            baselineDays: Number(o.baselineDays),
            display: r.display,
            thresholds,
          })),
        };
      })
      .sort((a, b) => a.id.localeCompare(b.id));
  }
}

/** The server's numbers for one rule in one window, as plain numbers. */
function ruleWindow(w: OverviewRuleWindow): RuleWindow {
  return {
    count: Number(w.count),
    completed: Number(w.completed),
    failures: Number(w.failures),
    badMs: Number(w.badMs),
    timed: Number(w.timed),
    p95: w.p95 === null || w.p95 === undefined ? null : Number(w.p95),
  };
}
