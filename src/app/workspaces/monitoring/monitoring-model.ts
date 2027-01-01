// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChartData } from '../../charts/time-chart';
import { plural } from '../../core/dataset';
import type {
  MlAnomalyDetectRequest,
  MlAnomalyPointResult,
  MlAttributionExplainRequest,
  MlAttributionExplainResponse,
  MlDimensionSlice,
  MlForecastPredictRequest,
  MlModelScoreRequest,
} from '../../data/models/ml';
import type { DayTotal, WorkflowOverview } from '../../data/overview';
import type { Run } from '../../data/models/runs';
import type { DrillRange } from '../shared/drill-context';
import type { AnalyticsQuery, AnalyticsResult, QueryFilter } from '../../data/query';
import {
  compareToUsual,
  DEFAULT_THRESHOLDS,
  resolveThresholds,
  Thresholds,
} from '../../overview/attention';
import { FacetRow } from '../../ui/widgets/facet-panel';
import type { FleetHealthState, FleetTerminalCard } from '../../ui/widgets/fleet-grid';
import { KpiCardItem, KpiTone } from '../../ui/widgets/kpi-ribbon';
import { listSlot, WorkspaceDef } from '../shared/workspace-resolver';

export type { FleetHealthState, FleetTerminalCard };

/** The Monitoring dashboard's tunable values. */
export interface MonitoringConfig {
  /** The portal-wide thresholds (Administration › Detection): under each workflow's own. */
  baseThresholds: Thresholds;
  /** Wins over each workflow's own attention thresholds. */
  thresholds: Partial<Thresholds>;
  /** A source is quiet when its usual day has at least this many events… */
  quietMinUsual: number;
  /** …and the last 24 hours hold at most this share of them. */
  quietShare: number;
  /** The most values the subsystem and facet breakdowns list. */
  subsystemLimit: number;
  facetLimit: number;
  /** The most time buckets the rule charts read. */
}

export const DEFAULT_MONITORING_CONFIG: MonitoringConfig = {
  baseThresholds: DEFAULT_THRESHOLDS,
  thresholds: {},
  quietMinUsual: 200,
  quietShare: 0.1,
  subsystemLimit: 25,
  facetLimit: 30,
};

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

export interface MonitoringKpiWindow {
  /** Short label shown in the KPI card subtitle (e.g. '24h', '7d', '30d', '90d', 'custom'). */
  label: string;
  /** Window duration in days (used to compare daily average against the 14-day baseline). */
  days: number;
  /** Use overview.last24h directly (true only for the unfiltered 24h preset). */
  useLive24h: boolean;
  /** Optional selected entity/terminal to scope baseline comparison. */
  entity?: string;
}

/** Builds the top severity KPI ribbon for a Monitoring workspace. */
export function buildMonitoringKpis(
  ws: WorkspaceDef,
  overviewWfs: readonly WorkflowOverview[],
  activeWfs: readonly string[],
  dailyTotals?: readonly DayTotal[],
  window?: MonitoringKpiWindow,
  config: MonitoringConfig = DEFAULT_MONITORING_CONFIG,
): KpiCardItem[] {
  const byId = new Map(overviewWfs.map((o) => [o.workflow, o]));
  const useLive24h = window ? window.useLive24h : true;
  const winLabel = window?.label ?? '24h';
  const entity = window?.entity;

  // Pre-aggregate dailyTotals per workflow & day when reflecting the active window.
  const allDaysSet = new Set<string>();
  const totalsByWfDay = new Map<string, Map<string, number>>();
  const totalByWf = new Map<string, number>();
  if (!useLive24h && dailyTotals) {
    for (const r of dailyTotals) {
      if (!r.workflow || !r.day) continue;
      const n = Number(r.matched ?? 0);
      allDaysSet.add(r.day);
      let m = totalsByWfDay.get(r.workflow);
      if (!m) totalsByWfDay.set(r.workflow, (m = new Map()));
      m.set(r.day, (m.get(r.day) ?? 0) + n);
      totalByWf.set(r.workflow, (totalByWf.get(r.workflow) ?? 0) + n);
    }
  }
  const sortedDays = [...allDaysSet].sort();
  const effectiveDays = Math.max(1, window?.days ?? (sortedDays.length || 1));

  // Group workflows by semantic role (crashes, device-faults, errors, reboots, warnings).
  const roleBuckets = new Map<
    string,
    { label: string; ids: string[]; count: number; usual: number; spark: number[] }
  >();
  const roleLabel: Record<string, string> = {
    crashes: 'Crashes',
    'device-faults': 'Device / Hardware Faults',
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
      count: 0,
      usual: 0,
      spark: [],
    };
    b.ids.push(w.dto.id);

    if (ov) {
      if (entity) {
        const tb = (ov.terminalBaseline ?? []).find((t) => t.terminal === entity);
        if (tb) b.usual += Number(tb.count ?? 0) / baselineDays(ov);
      } else {
        const days = ov.days ?? [];
        if (days.length) {
          const sumDays = days.reduce((acc, d) => acc + Number(d.matched ?? 0), 0);
          b.usual += sumDays / Math.max(1, days.length);
        }
      }
    }

    if (useLive24h) {
      if (ov) {
        b.count += Number(ov.last24h ?? 0);
        const days = ov.days ?? [];
        days.forEach((d, idx) => {
          b.spark[idx] = (b.spark[idx] ?? 0) + Number(d.matched ?? 0);
        });
      }
    } else {
      b.count += totalByWf.get(w.dto.id) ?? 0;
      const wfDays = totalsByWfDay.get(w.dto.id);
      if (sortedDays.length) {
        sortedDays.forEach((day, idx) => {
          b.spark[idx] = (b.spark[idx] ?? 0) + (wfDays?.get(day) ?? 0);
        });
      }
    }
    roleBuckets.set(key, b);
  }

  const out: KpiCardItem[] = [];
  for (const [role, b] of roleBuckets.entries()) {
    const perDay = useLive24h ? b.count : b.count / effectiveDays;
    // A card of one workflow takes that workflow's thresholds.
    const only = b.ids.length === 1 ? ws.workflows.find((w) => w.dto.id === b.ids[0]) : undefined;
    const cmp = compareToUsual(
      perDay,
      b.usual,
      resolveThresholds(only?.dto.thresholds, config.thresholds, config.baseThresholds),
    );
    const tone: KpiTone =
      cmp?.tone === 'up'
        ? 'danger'
        : role === 'crashes' && b.count > 0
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
      value: COMPACT.format(b.count),
      delta: b.usual > 0 ? `${(perDay / b.usual).toFixed(1)}×` : undefined,
      sub: `${b.ids.length} ${b.ids.length === 1 ? 'signal' : 'signals'} · ${winLabel}`,
      tone,
      spark: b.spark.slice(-14),
      active: isActive,
      clickable: true,
    });
  }
  return out;
}

/** A source's baseline is its total over the workflow's baseline days, so a usual day is that total per day. */
function baselineDays(ov: WorkflowOverview): number {
  return Math.max(1, ov.days?.length ?? 0);
}

/** Computes per-terminal fleet health cards from overview & daily summaries. */
export function buildFleetCards(
  overviewWfs: readonly WorkflowOverview[],
  dailyTotals: readonly DayTotal[],
  activeWfs: readonly string[],
  config: MonitoringConfig = DEFAULT_MONITORING_CONFIG,
  /** A workflow's own thresholds, as its config holds them. */
  overridesOf: (workflow: string) => object | null | undefined = () => null,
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
      const perDay = Number(tb.count ?? 0) / baselineDays(ov);
      baseMap.set(term, perDay);
      ensure(term).usualDay += perDay;
    }
    for (const t24 of ov.terminals24h ?? []) {
      const term = t24.terminal ?? '';
      if (!term) continue;
      const n = Number(t24.count ?? 0);
      const entry = ensure(term);
      entry.events24h += n;
      const base = baseMap.get(term) ?? 0;
      const t = resolveThresholds(
        overridesOf(ov.workflow),
        config.thresholds,
        config.baseThresholds,
      );
      const r = base > 0 ? n / base : n >= t.terminalMinExtra ? 10 : 1;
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
    // The thresholds of the workflow that stands out most on this source, else the portal's.
    const t = resolveThresholds(
      e.worstWf ? overridesOf(e.worstWf) : null,
      config.thresholds,
      config.baseThresholds,
    );
    let state: FleetHealthState = 'healthy';
    if (
      (ratio !== null && ratio >= t.terminalRatio && extra >= t.terminalMinExtra) ||
      (e.usualDay === 0 && e.events24h >= t.terminalMinExtra)
    ) {
      state = 'critical';
    } else if (ratio !== null && ratio >= t.eventsRatio && extra >= t.eventsMinExtra) {
      state = 'elevated';
    } else if (
      e.usualDay >= config.quietMinUsual &&
      e.events24h <= e.usualDay * config.quietShare
    ) {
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

/** Summarizes the overall fleet verdict in one crisp NOC sentence, aware of window anomalies & cold-start baselines. */
export function buildMonitoringVerdict(
  ws: WorkspaceDef,
  cards: readonly FleetTerminalCard[],
  mlAnomalies: readonly MlAnomalyPointResult[] = [],
  baselineDaysCount?: number,
): MonitoringVerdict {
  const crit = cards.filter((c) => c.state === 'critical');
  const elev = cards.filter((c) => c.state === 'elevated');
  const quiet = cards.filter((c) => c.state === 'quiet');
  const unit = ws.entityLabel;
  const units = plural(unit);

  if (crit.length) {
    const top = crit[0]!;
    return {
      tone: 'danger',
      headline: `${crit.length} of ${cards.length} ${units} critical — ${top.terminal} at ${top.ratio ? top.ratio.toFixed(1) + '×' : top.events24h + ' events'}`,
      sub: top.worstWorkflow
        ? `Primary anomaly signal: ${top.worstWorkflow}. Click a ${unit} or spike to drill down to log lines.`
        : `Click a ${unit} tile to isolate its timeline, facets, and raw logs.`,
    };
  }
  if (elev.length || quiet.length) {
    return {
      tone: 'warn',
      headline: `${elev.length + quiet.length} of ${cards.length} ${units} need a look (${elev.length} elevated, ${quiet.length} quiet)`,
      sub: `Compare against the 14-day baseline and click any dimension to cross-filter.`,
    };
  }

  const windowAnomalies = mlAnomalies.filter((p) => p.is_anomaly && p.direction !== 'normal');
  if (windowAnomalies.length) {
    const worst = [...windowAnomalies].sort((a, b) => Math.abs(b.score) - Math.abs(a.score))[0]!;
    const peakDay = worst.ts.slice(0, 10);
    return {
      tone: 'warn',
      headline: `Latest day within baseline — ${windowAnomalies.length} seasonal ${windowAnomalies.length === 1 ? 'anomaly' : 'anomalies'} in this window`,
      sub: `Strongest shift on ${peakDay}. Click an anomaly chip below the chart to zoom straight to that day.`,
    };
  }

  if (baselineDaysCount !== undefined && baselineDaysCount < 3 && cards.length > 0) {
    return {
      tone: 'ok',
      headline: `Baseline building (${baselineDaysCount === 0 ? 'initial' : baselineDaysCount + 'd'} history across ${cards.length} ${units})`,
      sub: 'More days of data are needed before baseline comparisons are reliable. Click any tile to inspect raw logs.',
    };
  }

  return {
    tone: 'ok',
    headline: cards.length
      ? `All ${cards.length} ${units} operating within usual baseline`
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
    const configured = listSlot(w, 'facets', ['fault_class', 'module', 'component', 'function']);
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
  totals: readonly DayTotal[],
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

  const x = Float64Array.from(days.map((d) => Math.floor(Date.parse(d + 'T00:00:00Z') / 1000)));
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

/** What of the URL the dashboard's reads depend on. */
export interface MonitoringScope {
  from?: string;
  to?: string;
  entity?: string;
  filters: QueryFilter[];
}

/** The window the KPI cards describe. */
export function kpiWindow(
  bounds: { from?: string; to?: string; range: string; seconds: number; custom: boolean },
  entity: string | undefined,
): MonitoringKpiWindow {
  let label = bounds.range;
  if (bounds.custom && bounds.from && bounds.to) {
    const day = (ms: number) =>
      new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
    const a = Date.parse(bounds.from);
    const b = Date.parse(bounds.to) - 1;
    label = Number.isFinite(a) && Number.isFinite(b) ? `${day(a)} – ${day(b)}` : 'custom';
  }
  return {
    label,
    days: Math.max(1, Math.round(bounds.seconds / 86_400)),
    useLive24h: !bounds.custom && bounds.range === '24h' && !entity,
    entity,
  };
}

/** The picked facet while the active workflows have it, else the one most of them share. */
export function activeFacetField(
  ws: WorkspaceDef,
  activeWfs: readonly string[],
  facets: readonly { field: string }[],
  picked: string | null,
): string {
  if (picked && facets.some((f) => f.field === picked)) return picked;
  if (activeWfs.length > 1 && facets.length > 1) {
    const active = ws.workflows.filter((w) => activeWfs.includes(w.dto.id));
    const coverage = (field: string) => active.filter((w) => !!w.dataset.fields[field]).length;
    return facets.reduce((best, f) => (coverage(f.field) > coverage(best.field) ? f : best)).field;
  }
  return facets[0]?.field ?? 'fault_class';
}

/** Event counts per value of `field`, in the active workflows. The field's own filter is left out. */
export function facetQuery(
  workflows: readonly string[],
  field: string,
  scope: MonitoringScope,
  limit: number,
): AnalyticsQuery | null {
  if (!workflows[0] || !field) return null;
  const entity: QueryFilter[] = scope.entity
    ? [{ field: '@source', op: 'eq', value: scope.entity }]
    : [];
  return {
    workflow: workflows[0],
    ...(workflows.length > 1 ? { workflows: [...workflows] } : {}),
    from: scope.from,
    to: scope.to,
    filters: [...entity, ...scope.filters.filter((f) => f.field !== field)],
    groupBy: [{ field }],
    metrics: [{ agg: 'count', alias: 'n' }],
    sortBy: 'n',
    desc: true,
    pageSize: limit,
  };
}

const COUNT = new Intl.NumberFormat();
const countOf = (r: AnalyticsResult['rows'][number]) => r.values['n'] ?? r.count;

export function facetRows(
  res: AnalyticsResult | undefined,
  field: string,
  filters: readonly QueryFilter[],
): FacetRow[] {
  const active = new Set(filters.filter((f) => f.field === field).map((f) => f.value ?? ''));
  return (res?.rows ?? [])
    .filter((r) => !!r.keys[0]?.trim())
    .map((r) => {
      const key = r.keys[0]!;
      const value = countOf(r);
      return { key, value, formatted: COUNT.format(value), active: active.has(key) };
    });
}

/** Says how many events have no value, when some do not. */
export function facetFootnote(res: AnalyticsResult | undefined, label: string): string | undefined {
  const missing = (res?.rows ?? [])
    .filter((r) => !r.keys[0]?.trim())
    .reduce((sum, r) => sum + countOf(r), 0);
  return missing > 0
    ? `${COUNT.format(missing)} events without ${label.toLowerCase()} (not shown)`
    : undefined;
}

/**
 * Builds a domain-agnostic attribution request anchored to the ingested data dates (not wall-clock time).
 * - On the default window: compares the latest data day (`terminals24h`, anchored to DataClock) vs. `terminalBaseline`.
 * - On a custom/zoomed window: compares the selected window's per-day average (`fleetDaily`) vs. `terminalBaseline`.
 */
export function buildMonitoringAttributionRequest(
  overviews: readonly WorkflowOverview[],
  activeIds: readonly string[],
  fleetDaily: readonly DayTotal[] = [],
  customRange?: { fromIso?: string; toIso?: string; custom: boolean },
): MlAttributionExplainRequest | null {
  const active = new Set(activeIds);
  const baseline: MlDimensionSlice[] = [];
  const current: MlDimensionSlice[] = [];

  for (const ov of overviews) {
    if (!active.has(ov.workflow)) continue;
    const daysDivisor = baselineDays(ov);
    for (const t of ov.terminalBaseline) {
      if (t.count > 0) {
        baseline.push({
          dimensions: { workflow: ov.workflow, terminal: t.terminal },
          value: t.count / daysDivisor,
        });
      }
    }
  }

  if (customRange?.custom && fleetDaily.length) {
    const days = new Set<string>();
    const sums = new Map<string, { workflow: string; terminal: string; total: number }>();
    for (const row of fleetDaily) {
      if (!row.workflow || !row.terminal || !active.has(row.workflow)) continue;
      if (row.day) days.add(row.day);
      const key = `${row.workflow}\0${row.terminal}`;
      const entry = sums.get(key) ?? { workflow: row.workflow, terminal: row.terminal, total: 0 };
      entry.total += Number(row.matched ?? 0);
      sums.set(key, entry);
    }
    const numDays = Math.max(1, days.size);
    for (const entry of sums.values()) {
      if (entry.total > 0) {
        current.push({
          dimensions: { workflow: entry.workflow, terminal: entry.terminal },
          value: entry.total / numDays,
        });
      }
    }
  } else {
    for (const ov of overviews) {
      if (!active.has(ov.workflow)) continue;
      for (const t of ov.terminals24h) {
        if (t.count > 0) {
          current.push({
            dimensions: { workflow: ov.workflow, terminal: t.terminal },
            value: t.count,
          });
        }
      }
    }
  }

  if (!baseline.length && !current.length) return null;
  return {
    baseline,
    current,
    max_combination_size: 2,
    min_support: 5,
    top_k: 6,
    deduplicate_redundant: true,
  };
}

/** Formats a data-anchored title for the ML attribution card (using ingested data dates, never wall-clock). */
export function formatMonitoringAttributionTitle(
  dailyTotals: readonly DayTotal[],
  customRange?: { fromIso?: string; toIso?: string; custom: boolean },
  dataClockSec?: number,
): string {
  if (customRange?.custom && customRange.fromIso && customRange.toIso) {
    const fromDay = customRange.fromIso.slice(0, 10);
    const toDay = customRange.toIso.slice(0, 10);
    const span = fromDay === toDay ? fromDay : `${fromDay} – ${toDay}`;
    return `Statistical drivers (${span} vs. usual day)`;
  }
  let latestDay = '';
  for (const row of dailyTotals) {
    if (row.day && row.day > latestDay) latestDay = row.day;
  }
  if (!latestDay && dataClockSec) {
    latestDay = new Date(dataClockSec * 1000).toISOString().slice(0, 10);
  }
  return latestDay
    ? `Statistical drivers (${latestDay} vs. usual day)`
    : 'Statistical drivers (latest data day vs. usual day)';
}

/** Formats a short summary line for the ML attribution card header. */
export function formatMonitoringAttributionSubtitle(
  res: MlAttributionExplainResponse | null | undefined,
): string {
  if (!res || res.status !== 'ok') return '';
  const sign = res.total_delta >= 0 ? '+' : '';
  const delta = `${sign}${COMPACT.format(Math.round(res.total_delta))} vs. usual day`;
  if (res.relative_change === null) return delta;
  const pct = Math.round(res.relative_change * 100);
  return `${delta} (${pct >= 0 ? '+' : ''}${pct}%)`;
}

/** Aggregates daily totals across the active workflows into sorted ISO time-series points. */
function aggregateDailyPoints(
  dailyTotals: readonly DayTotal[],
  activeIds: readonly string[],
): { ts: string; value: number }[] {
  const active = new Set(activeIds);
  const byDay = new Map<string, number>();
  for (const row of dailyTotals) {
    if (!row.day || (row.workflow && !active.has(row.workflow))) continue;
    byDay.set(row.day, (byDay.get(row.day) ?? 0) + Number(row.matched ?? 0));
  }
  return [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, value]) => ({
      ts: day.includes('T') ? day : `${day}T00:00:00Z`,
      value,
    }));
}

/** Builds a seasonality-aware anomaly detection request from the Monitoring daily totals. */
export function buildMonitoringAnomalyRequest(
  dailyTotals: readonly DayTotal[],
  activeIds: readonly string[],
): MlAnomalyDetectRequest | null {
  const points = aggregateDailyPoints(dailyTotals, activeIds);
  if (points.length < 8) return null;
  return { points, method: 'auto', sensitivity: 3.5 };
}

/** Builds a 7-day volume forecast request from the Monitoring daily totals. */
export function buildMonitoringForecastRequest(
  dailyTotals: readonly DayTotal[],
  activeIds: readonly string[],
): MlForecastPredictRequest | null {
  const points = aggregateDailyPoints(dailyTotals, activeIds);
  if (points.length < 10) return null;
  return { points, horizon: 7, method: 'auto', non_negative: true };
}

/** Builds a generic scoring payload from live fleet cards for any trained monitoring.* risk model. */
export function buildMonitoringFleetScoreRequest(
  fleet: readonly FleetTerminalCard[],
): MlModelScoreRequest | null {
  if (!fleet.length) return null;
  return {
    rows: fleet.map((c) => ({
      entity_id: c.terminal,
      features: {
        events_24h: c.events24h,
        usual_day: c.usualDay,
        ratio: c.ratio ?? 0,
        state: c.state,
        worst_workflow: c.worstWorkflow ?? 'none',
      },
    })),
    top_reasons: 3,
  };
}

export interface LatestBatchWindow {
  from: string;
  to: string;
  label: string;
}

const DAY_MS = 86_400_000;

/**
 * Resolves the latest advancing ingest batch window `[from, to]` for a workspace's workflows.
 * Ignores empty runs and older historical backfills (`lastEventAt` behind the high-water mark),
 * and enforces a 24h minimum floor so frequent live runs stay stable.
 */
export function resolveLatestAdvancingBatch(
  runs: readonly Run[],
  workflowIds: readonly string[],
): LatestBatchWindow | null {
  const wfSet = new Set(workflowIds);
  const valid = runs
    .filter((r) => {
      if (!wfSet.has(r.workflowId)) return false;
      const st = r.status.toLowerCase();
      if (st !== 'succeeded' && st !== 'completed') return false;
      if (Number(r.rowCount ?? 0) <= 0) return false;
      return !!(r.firstEventAt && r.lastEventAt);
    })
    .map((r) => ({
      firstMs: Date.parse(r.firstEventAt!),
      lastMs: Date.parse(r.lastEventAt!),
    }))
    .filter(
      (r) => Number.isFinite(r.firstMs) && Number.isFinite(r.lastMs) && r.lastMs >= r.firstMs,
    );

  if (!valid.length) return null;

  const highWaterMs = Math.max(...valid.map((r) => r.lastMs));
  // Include runs at the high-water mark (within 24h so multi-workflow cycles group together)
  const advancing = valid.filter((r) => r.lastMs >= highWaterMs - DAY_MS);
  const minFirstMs = Math.min(...advancing.map((r) => r.firstMs));
  const fromMs = Math.min(minFirstMs, highWaterMs - DAY_MS);

  const fromIso = new Date(fromMs).toISOString();
  const toIso = new Date(highWaterMs + 1000).toISOString();
  const fromDay = fromIso.slice(0, 10);
  const toDay = new Date(highWaterMs).toISOString().slice(0, 10);
  const span = fromDay === toDay ? fromDay : `${fromDay} – ${toDay}`;

  return {
    from: fromIso,
    to: toIso,
    label: `Latest batch (${span})`,
  };
}

const TONE_RANK: Record<'ok' | 'warn' | 'danger', number> = { ok: 0, warn: 1, danger: 2 };
const maxTone = (a: 'ok' | 'warn' | 'danger', b: 'ok' | 'warn' | 'danger') =>
  TONE_RANK[a] >= TONE_RANK[b] ? a : b;

/**
 * Computes subtle status dots for each Monitoring range preset (`batch`, `24h`, `7d`, `30d`, `90d`)
 * so an anomaly earlier in the month is visible even while viewing a calm 24h slice.
 */
export function buildMonitoringRangeTones(
  fleet: readonly FleetTerminalCard[],
  mlAnomalies: readonly MlAnomalyPointResult[],
  latestBatch: LatestBatchWindow | null,
  dataClockSec: number,
): Partial<Record<DrillRange | 'batch', 'ok' | 'warn' | 'danger'>> {
  const tone24h: 'ok' | 'warn' | 'danger' = fleet.some((c) => c.state === 'critical')
    ? 'danger'
    : fleet.some((c) => c.state === 'elevated' || c.state === 'quiet')
      ? 'warn'
      : 'ok';

  const anoms = mlAnomalies
    .filter((p) => p.is_anomaly && p.direction !== 'normal')
    .map((p) => ({
      ms: Date.parse(p.ts),
      tone: (Math.abs(p.score) >= 5 ? 'danger' : 'warn') as 'warn' | 'danger',
    }))
    .filter((a) => Number.isFinite(a.ms));

  const toneIn = (fromMs: number, toMs: number, base: 'ok' | 'warn' | 'danger') => {
    let t = base;
    for (const a of anoms) {
      if (a.ms >= fromMs && a.ms <= toMs) t = maxTone(t, a.tone);
    }
    return t;
  };

  const nowMs = dataClockSec * 1000;
  const tones: Partial<Record<DrillRange | 'batch', 'ok' | 'warn' | 'danger'>> = {
    '24h': tone24h,
    '7d': toneIn(nowMs - 7 * DAY_MS, nowMs, tone24h),
    '30d': toneIn(nowMs - 30 * DAY_MS, nowMs, tone24h),
    '90d': toneIn(nowMs - 90 * DAY_MS, nowMs, tone24h),
  };

  if (latestBatch) {
    tones.batch = toneIn(Date.parse(latestBatch.from), Date.parse(latestBatch.to), tone24h);
  }
  return tones;
}
