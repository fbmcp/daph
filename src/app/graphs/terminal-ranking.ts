// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, linkedSignal, resource, Signal } from '@angular/core';
import { DataService } from '../core/data';
import { compareToUsual } from '../overview/attention';
import { Ranked } from './terminals-panel';
import { isoParam } from './view';

const numberFormat = new Intl.NumberFormat();

/** What Explore's Events view knows, for ranking its sources. */
export interface RankingInputs {
  /** The range is long enough for daily summaries (and not histograms). */
  daily: Signal<boolean>;
  /** The workflows picked in the URL (none: all of them). */
  selectedWorkflows: Signal<string[]>;
  /** The source picked, if any. */
  t: Signal<string | undefined>;
  range: Signal<{ from: number; to: number }>;
  /** The period right before `range`, of the same length. */
  previousRange: Signal<{ from: number; to: number }>;
  /** The Events view is the one on screen. */
  events: Signal<boolean>;
  /** The all-workflows heatmap is showing, and it has no source list. */
  heatMode: Signal<boolean>;
}

/**
 * The Sources list of Explore's Events view: every source's events in the range (from the summaries on long ranges,
 * from one histogram bucket on short ones) and in the period before, ranked unusual first (docs/features/graphs.md).
 * Call it where a component's fields are created: it makes resources.
 */
export function terminalRanking(data: DataService, d: RankingInputs) {
  /** Per terminal, from the summaries (long ranges), for the side list. */
  const terminalTotals = resource({
    params: () =>
      d.daily()
        ? { wfs: d.selectedWorkflows(), t: d.t(), v: data.version(), ...d.range() }
        : undefined,
    loader: async ({ params }) => {
      if (params.wfs.length <= 1) {
        return data.totals({
          Workflow: params.wfs[0],
          Terminal: params.t,
          From: isoParam(params.from),
          To: isoParam(params.to),
          By: 'terminal',
        });
      }
      // One request for all workflows; the selected ones are added up here.
      const rows = (
        await data.totals({
          Terminal: params.t,
          From: isoParam(params.from),
          To: isoParam(params.to),
          By: 'workflow,terminal',
        })
      ).filter((r) => params.wfs.includes(r.workflow ?? ''));
      const byTerminal = new Map<string, number>();
      for (const r of rows) {
        const key = r.terminal ?? '';
        byTerminal.set(key, (byTerminal.get(key) ?? 0) + Number(r.matched));
      }
      return Array.from(byTerminal, ([terminal, matched]) => ({ terminal, matched, runs: 0 }));
    },
  });

  /** Every terminal's total for the side list (short ranges): the histogram can only hold a few series. */
  const ranking = resource({
    params: () =>
      d.daily()
        ? undefined
        : { wfs: d.selectedWorkflows(), t: d.t(), v: data.version(), ...d.range() },
    loader: async ({ params }) => {
      const base = {
        Terminal: params.t,
        From: isoParam(params.from),
        To: isoParam(params.to),
        Buckets: 1,
        By: 'terminal' as const,
        MaxSeries: 20,
      };
      // fbmcp-c adds up the picked workflows: one request, whatever their number.
      return data.histogram({ ...base, Workflow: params.wfs.join(',') || undefined });
    },
  });

  /** Each source's events in the period before, to rank the sources by how far they moved. */
  const previousTerminals = resource({
    params: () =>
      d.events() && !d.heatMode()
        ? {
            wfs: d.selectedWorkflows(),
            daily: d.daily(),
            t: d.t(),
            v: data.version(),
            ...d.previousRange(),
          }
        : undefined,
    loader: async ({ params }) => {
      const base = { Terminal: params.t, From: isoParam(params.from), To: isoParam(params.to) };
      const out = new Map<string, number>();
      const add = (key: string, n: number) => out.set(key, (out.get(key) ?? 0) + n);
      // Under 3 days only the 20 biggest sources are listed: one missing from the list may still have had events.
      let complete = true;
      if (params.daily) {
        // One request for all workflows; the picked ones (all, when none) are added up here.
        const rows = await data.totals({ ...base, By: 'workflow,terminal' });
        for (const r of rows)
          if (!params.wfs.length || params.wfs.includes(r.workflow ?? ''))
            add(r.terminal ?? '', Number(r.matched));
      } else {
        const h = await data.histogram({
          ...base,
          Workflow: params.wfs.join(',') || undefined,
          Buckets: 1,
          By: 'terminal',
          MaxSeries: 20,
        });
        for (const x of h.series) {
          if (x.key) add(x.key, x.total);
          else if (x.total > 0) complete = false;
        }
      }
      return { by: out, complete };
    },
  });
  const previousTerminalsKept = linkedSignal<
    { by: Map<string, number>; complete: boolean } | undefined,
    { by: Map<string, number>; complete: boolean } | null
  >({
    source: () => (previousTerminals.hasValue() ? previousTerminals.value() : undefined),
    computation: (next, prev) => next ?? prev?.value ?? null,
  });
  const ranked = computed<Ranked[]>(() => {
    let list: { label: string; total: number }[] = [];
    if (d.daily() && terminalTotals.hasValue()) {
      list = terminalTotals
        .value()
        .map((r) => ({ label: r.terminal ?? '', total: Number(r.matched) }));
    } else if (!d.daily() && ranking.hasValue()) {
      list = ranking.value().series.map((s) => ({ label: s.key ?? 'Other', total: s.total }));
    }
    const before = previousTerminalsKept();
    const withCmp = list
      .filter((x) => x.total > 0)
      .map((x) => {
        const b = before?.by.get(x.label);
        const known = !!before && x.label !== 'Other' && (b !== undefined || before.complete);
        const cmp = known ? compareToUsual(x.total, b ?? 0) : null;
        // How far above the period before, for sorting: only a change past the thresholds counts.
        return { ...x, cmp, lift: cmp?.tone !== 'up' ? 0 : b ? x.total / b : Infinity };
      });
    // Far above the period before first (the furthest first), then the biggest; "Other" (sources past the
    // histogram's series limit) always last.
    withCmp.sort(
      (a, b) =>
        Number(a.label === 'Other') - Number(b.label === 'Other') ||
        b.lift - a.lift ||
        b.total - a.total ||
        a.label.localeCompare(b.label),
    );
    const max = Math.max(1, ...withCmp.map((x) => x.total));
    return withCmp.map(({ lift: _, ...x }) => ({
      ...x,
      share: x.total / max,
      color:
        x.cmp?.tone === 'up'
          ? 'var(--danger)'
          : x.label === 'Other'
            ? 'var(--s-other)'
            : 'var(--fg)',
    }));
  });

  const hasOtherTerminals = computed(() => ranked().some((r) => r.label === 'Other'));
  const terminalsLoading = computed(() =>
    d.daily() ? terminalTotals.isLoading() : ranking.isLoading(),
  );

  const knownTerminals = computed(() =>
    ranked()
      .map((r) => r.label)
      .filter((l) => l && l !== 'Other'),
  );

  /** With "Other" in the list (the histogram's series limit), the count is a lower bound. */
  const terminalsWithMatches = computed(() => {
    const list = ranked();
    if (!list.length) return null;
    const named = list.filter((r) => r.label !== 'Other').length;
    return named === list.length ? numberFormat.format(named) : `${named}+`;
  });

  return {
    ranked,
    hasOther: hasOtherTerminals,
    loading: terminalsLoading,
    known: knownTerminals,
    withMatches: terminalsWithMatches,
  };
}
