// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { RuleTotalDto } from '../api/generated/models';
import { DataService } from '../core/data';
import { DAY, isoParam } from '../graphs/view';
import { BASELINE_DAYS, RuleNumbers, RuleWindow, usualDay, WorkflowNumbers } from './attention';

/** One workflow's numbers on the Overview: the last 24 hours against the usual day, and its rules. */
export interface WorkflowCard extends WorkflowNumbers {
  description: string | null;
  usual: number;
  /** The newest data of the workflow, for "Data: 4 min ago". */
  lastTs: string | null;
  rules: RuleNumbers[];
}

/**
 * Reads the Overview's numbers: per workflow, the baseline days, the last 24 hours, its terminals and its rules
 * (docs/features/overview.md). Used by the Overview page and the dashboards' "attention" tile.
 */
@Injectable({ providedIn: 'root' })
export class OverviewNumbers {
  private readonly data = inject(DataService);

  /** Every workflow's numbers at `now` (epoch seconds), or only those of `only`. */
  async load(now: number, only?: string): Promise<WorkflowCard[]> {
    const [workflows, rules] = await Promise.all([this.data.workflows(), this.data.rules()]);
    const ids = workflows.map((w) => w.id).sort((a, b) => a.localeCompare(b));
    const today = Math.floor(now / DAY) * DAY;
    const baseFrom = isoParam(today - BASELINE_DAYS * DAY);
    const baseTo = isoParam(today);
    const dayFrom = isoParam(now - DAY);
    const dayTo = isoParam(now);
    return Promise.all(
      (only ? ids.filter((id) => id === only) : ids).map(async (id): Promise<WorkflowCard> => {
        const wfRules = rules.filter((r) => r.workflow === id && r.inConfig !== false);
        const [days, ranking, terminalBase, ruleNumbers] = await Promise.all([
          this.data.totals({ Workflow: id, From: baseFrom, To: dayTo, By: 'day' }),
          this.data.histogram({
            Workflow: id,
            From: dayFrom,
            To: dayTo,
            Buckets: 1,
            By: 'terminal',
            MaxSeries: 20,
          }),
          this.data.totals({ Workflow: id, From: baseFrom, To: baseTo, By: 'terminal' }),
          wfRules.length
            ? this.ruleNumbers(id, { baseFrom, baseTo, dayFrom, dayTo })
            : Promise.resolve([]),
        ]);
        const todayKey = baseTo.slice(0, 10);
        const daily = days
          .filter((d) => d.day && d.day.slice(0, 10) < todayKey)
          .sort((a, b) => a.day!.localeCompare(b.day!))
          .map((d) => Number(d.matched));
        const terminals24h = ranking.series
          .filter((s) => s.key)
          .map((s) => ({ terminal: s.key!, count: s.total }))
          .sort((a, b) => b.count - a.count);
        const terminalBaseline: Record<string, number> = {};
        for (const t of terminalBase)
          if (t.terminal) terminalBaseline[t.terminal] = Number(t.matched);
        const usual = usualDay(daily);
        const lastTs = days.reduce<string | null>(
          (m, d) => (d.lastTs && (!m || d.lastTs > m) ? d.lastTs : m),
          null,
        );
        return {
          id,
          description: workflows.find((w) => w.id === id)?.description ?? null,
          days: daily,
          last24h: ranking.total,
          terminals24h,
          terminalBaseline,
          usual,
          lastTs,
          rules: ruleNumbers
            .filter((r) => wfRules.some((x) => x.name === r.name))
            .map((r) => ({
              ...r,
              kind: wfRules.find((x) => x.name === r.name)?.kind ?? null,
            })),
        };
      }),
    );
  }

  /** One workflow's rules: outcomes and durations, in the last 24 hours and over the baseline days. */
  private async ruleNumbers(
    workflow: string,
    r: { baseFrom: string; baseTo: string; dayFrom: string; dayTo: string },
  ): Promise<RuleNumbers[]> {
    const [dayPlain, dayOut, basePlain, baseOut] = await Promise.all([
      this.data.ruleTotals({ Workflow: workflow, From: r.dayFrom, To: r.dayTo }),
      this.data.ruleTotals({ Workflow: workflow, From: r.dayFrom, To: r.dayTo, By: 'outcome' }),
      this.data.ruleTotals({ Workflow: workflow, From: r.baseFrom, To: r.baseTo }),
      this.data.ruleTotals({ Workflow: workflow, From: r.baseFrom, To: r.baseTo, By: 'outcome' }),
    ]);
    const names = [...new Set([...dayPlain, ...basePlain].map((t) => t.rule))].sort();
    return names.map((name) => ({
      workflow,
      name,
      kind: null,
      last24h: ruleWindow(name, dayPlain, dayOut),
      baseline: ruleWindow(name, basePlain, baseOut),
    }));
  }
}

/** One rule's numbers in one window, from the plain and the per-outcome totals. */
function ruleWindow(name: string, plain: RuleTotalDto[], byOutcome: RuleTotalDto[]): RuleWindow {
  const p = plain.find((t) => t.rule === name);
  const of = (o: string) =>
    byOutcome
      .filter((t) => t.rule === name && t.outcome === o)
      .reduce((s, t) => s + Number(t.count), 0);
  const p95 = p?.durations.p95;
  return {
    count: p ? Number(p.count) : 0,
    completed: of('completed'),
    failures: of('failed') + of('timeout'),
    failed: of('failed'),
    timed: p ? Number(p.durations.count) : 0,
    p95: p95 === null || p95 === undefined ? null : Number(p95),
  };
}
