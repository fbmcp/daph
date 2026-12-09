// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { OverviewWorkflowDto, SummaryTotalDto } from '../../api/generated/models';
import { ChartData } from '../../charts/time-chart';
import { compareToUsual } from '../../overview/attention';
import { KpiCardItem, KpiTone } from '../shared/kpi-ribbon';
import { listSlot, WorkspaceDef } from '../shared/workspace-resolver';

export type FleetHealthState = 'critical' | 'elevated' | 'quiet' | 'healthy';

export interface FleetTerminalCard {
  terminal: string;
  state: FleetHealthState;
  events24h: number;
  usualDay: number;
  ratio: number | null;
  worstWorkflow: string | null;
  spark: number[];
}

export interface MonitoringVerdict {
  tone: KpiTone;
  headline: string;
  sub: string;
}

const STATE_ORDER: Record<FleetHealthState, number> = {
  critical: 0,
  elevated: 1,
  quiet: 2,
  healthy: 3,
};

const COMPACT = new Intl.NumberFormat(undefined, {
  notation: 'compact',
  maximumFractionDigits: 1,
});

/** Builds the top severity KPI ribbon for a Monitoring workspace. */
export function buildMonitoringKpis(
  ws: WorkspaceDef,
  overviewWfs: readonly OverviewWorkflowDto[],
  activeWfs: readonly string[],
): KpiCardItem[] {
  const byId = new Map(overviewWfs.map((o) => [o.workflow, o]));

  // Group workflows by semantic role (crashes, device-faults, errors, reboots, warnings).
  const roleBuckets = new Map<
    string,
    { label: string; ids: string[]; last24h: number; usual: number; spark: number[] }
  >();
  const roleLabel: Record<string, string> = {
    crashes: 'Crashes / UEH',
    'device-faults': 'Device / XFS Faults',
    errors: 'Errors',
    reboots: 'Reboots',
    warnings: 'Warnings',
    events: 'Events',
  };

  for (const w of ws.workflows) {
    const ov = byId.get(w.dto.id);
    const key = w.role;
    const b = roleBuckets.get(key) ?? {
      label: roleLabel[key] ?? key,
      ids: [],
      last24h: 0,
      usual: 0,
      spark: [],
    };
    b.ids.push(w.dto.id);
    if (ov) {
      b.last24h += Number(ov.last24h ?? 0);
      const days = ov.days ?? [];
      if (days.length) {
        const sumDays = days.reduce((acc, d) => acc + Number(d.matched ?? 0), 0);
        b.usual += sumDays / Math.max(1, days.length);
        days.forEach((d, idx) => {
          b.spark[idx] = (b.spark[idx] ?? 0) + Number(d.matched ?? 0);
        });
      }
    }
    roleBuckets.set(key, b);
  }

  const out: KpiCardItem[] = [];
  for (const [role, b] of roleBuckets.entries()) {
    const cmp = compareToUsual(b.last24h, b.usual);
    const tone: KpiTone =
      cmp?.tone === 'up'
        ? 'danger'
        : role === 'crashes' && b.last24h > 0
          ? 'warn'
          : cmp?.tone === 'down'
            ? 'ok'
            : 'neutral';
    const isActive =
      activeWfs.length > 0 &&
      activeWfs.length === b.ids.length &&
      b.ids.every((id) => activeWfs.includes(id));

    out.push({
      id: `role:${role}`,
      label: b.label,
      value: COMPACT.format(b.last24h),
      delta: b.usual > 0 ? `${(b.last24h / b.usual).toFixed(1)}×` : undefined,
      sub: `${b.ids.length} ${b.ids.length === 1 ? 'signal' : 'signals'} · 24h`,
      tone,
      spark: b.spark.slice(-14),
      active: isActive,
      clickable: true,
    });
  }
  return out;
}

/** Computes per-terminal fleet health cards from overview & daily summaries. */
export function buildFleetCards(
  overviewWfs: readonly OverviewWorkflowDto[],
  dailyTotals: readonly SummaryTotalDto[],
  activeWfs: readonly string[],
): FleetTerminalCard[] {
  const wfFilter = activeWfs.length ? new Set(activeWfs) : null;
  const termMap = new Map<
    string,
    {
      events24h: number;
      usualDay: number;
      worstRatio: number;
      worstWf: string | null;
      byDay: Map<string, number>;
    }
  >();

  const ensure = (t: string) => {
    let e = termMap.get(t);
    if (!e) {
      e = { events24h: 0, usualDay: 0, worstRatio: 0, worstWf: null, byDay: new Map() };
      termMap.set(t, e);
    }
    return e;
  };

  for (const ov of overviewWfs) {
    if (wfFilter && !wfFilter.has(ov.workflow)) continue;
    const baseMap = new Map<string, number>();
    for (const tb of ov.terminalBaseline ?? []) {
      const term = tb.terminal ?? '';
      if (!term) continue;
      baseMap.set(term, Number(tb.count ?? 0));
      ensure(term).usualDay += Number(tb.count ?? 0);
    }
    for (const t24 of ov.terminals24h ?? []) {
      const term = t24.terminal ?? '';
      if (!term) continue;
      const n = Number(t24.count ?? 0);
      const entry = ensure(term);
      entry.events24h += n;
      const base = baseMap.get(term) ?? 0;
      const r = base > 0 ? n / base : n >= 200 ? 10 : 1;
      if (r > entry.worstRatio) {
        entry.worstRatio = r;
        entry.worstWf = ov.workflow;
      }
    }
  }

  const allDays = new Set<string>();
  for (const row of dailyTotals) {
    if (wfFilter && row.workflow && !wfFilter.has(row.workflow)) continue;
    const term = row.terminal;
    const day = row.day;
    if (!term || !day) continue;
    allDays.add(day);
    const e = ensure(term);
    e.byDay.set(day, (e.byDay.get(day) ?? 0) + Number(row.matched ?? 0));
  }
  const sortedDays = [...allDays].sort().slice(-14);

  const cards: FleetTerminalCard[] = [];
  for (const [terminal, e] of termMap.entries()) {
    const ratio = e.usualDay > 0 ? e.events24h / e.usualDay : null;
    const extra = e.events24h - e.usualDay;
    let state: FleetHealthState = 'healthy';
    if ((ratio !== null && ratio >= 4 && extra >= 200) || (e.usualDay === 0 && e.events24h >= 200)) {
      state = 'critical';
    } else if (ratio !== null && ratio >= 2 && extra >= 100) {
      state = 'elevated';
    } else if (e.usualDay >= 200 && e.events24h <= e.usualDay * 0.1) {
      state = 'quiet';
    }
    const spark = sortedDays.map((d) => e.byDay.get(d) ?? 0);
    cards.push({
      terminal,
      state,
      events24h: e.events24h,
      usualDay: e.usualDay,
      ratio,
      worstWorkflow: e.worstWf,
      spark,
    });
  }

  return cards.sort((a, b) => {
    const s = STATE_ORDER[a.state] - STATE_ORDER[b.state];
    if (s !== 0) return s;
    return b.events24h - a.events24h;
  });
}

/** Summarizes the overall fleet verdict in one crisp NOC sentence. */
export function buildMonitoringVerdict(
  ws: WorkspaceDef,
  cards: readonly FleetTerminalCard[],
): MonitoringVerdict {
  const crit = cards.filter((c) => c.state === 'critical');
  const elev = cards.filter((c) => c.state === 'elevated');
  const quiet = cards.filter((c) => c.state === 'quiet');
  const unit = ws.entityLabel;

  if (crit.length) {
    const top = crit[0]!;
    return {
      tone: 'danger',
      headline: `${crit.length} of ${cards.length} ${unit}s critical — ${top.terminal} at ${top.ratio ? top.ratio.toFixed(1) + '×' : top.events24h + ' events'}`,
      sub: top.worstWorkflow
        ? `Primary anomaly signal: ${top.worstWorkflow}. Click a ${unit} or spike to drill down to log lines.`
        : `Click a ${unit} tile to isolate its timeline, facets, and raw logs.`,
    };
  }
  if (elev.length || quiet.length) {
    return {
      tone: 'warn',
      headline: `${elev.length + quiet.length} of ${cards.length} ${unit}s need a look (${elev.length} elevated, ${quiet.length} quiet)`,
      sub: `Compare against the 14-day baseline and click any dimension to cross-filter.`,
    };
  }
  return {
    tone: 'ok',
    headline: cards.length
      ? `All ${cards.length} ${unit}s operating within usual baseline`
      : `Monitoring ${ws.workflows.length} signals`,
    sub: 'Drag across the timeline to zoom or pick any facet below to inspect raw log lines.',
  };
}

/** Returns technical facet tabs adapted to the active monitoring workflows. */
export function adaptiveMonitoringFacets(
  ws: WorkspaceDef,
  activeWfs: readonly string[],
): { field: string; label: string }[] {
  const target = activeWfs.length
    ? ws.workflows.filter((w) => activeWfs.includes(w.dto.id))
    : ws.workflows;
  const seen = new Set<string>();
  const out: { field: string; label: string }[] = [];

  for (const w of target) {
    const configured = listSlot(w, 'facets', [
      'fault_class',
      'module',
      'component',
      'function',
    ]);
    for (const f of configured) {
      if (f === 'area' || seen.has(f)) continue;
      if (!w.dataset.fields[f]) continue;
      seen.add(f);
      out.push({ field: f, label: w.dataset.fieldMeta[f]?.label ?? f });
    }
  }
  return out.slice(0, 8);
}

/** Shapes daily summary totals into uPlot `ChartData` for the multi-signal timeline. */
export function buildMonitoringTimeline(
  totals: readonly SummaryTotalDto[],
  workflowIds: readonly string[],
): ChartData | null {
  const daysSet = new Set<string>();
  const byWfDay = new Map<string, Map<string, number>>();
  for (const r of totals) {
    if (!r.day || !r.workflow) continue;
    if (workflowIds.length && !workflowIds.includes(r.workflow)) continue;
    daysSet.add(r.day);
    let m = byWfDay.get(r.workflow);
    if (!m) byWfDay.set(r.workflow, (m = new Map()));
    m.set(r.day, (m.get(r.day) ?? 0) + Number(r.matched ?? 0));
  }
  const days = [...daysSet].sort();
  if (!days.length) return null;

  const x = Float64Array.from(
    days.map((d) => Math.floor(Date.parse(d + 'T00:00:00Z') / 1000)),
  );
  const seriesWfs = workflowIds.length
    ? workflowIds.filter((id) => byWfDay.has(id))
    : [...byWfDay.keys()].sort();
  if (!seriesWfs.length) return null;

  return {
    x,
    bucketSeconds: 86_400,
    series: seriesWfs.map((wf) => ({
      label: wf,
      counts: Float64Array.from(days.map((d) => byWfDay.get(wf)?.get(d) ?? 0)),
    })),
  };
}
