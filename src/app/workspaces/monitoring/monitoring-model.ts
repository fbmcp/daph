// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChartData } from '../../charts/time-chart';
import { plural } from '../../core/dataset';
import type { DayTotal, WorkflowOverview } from '../../data/overview';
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
  /** The portal-wide thresholds (Settings › Detection): under each workflow's own. */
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
  ruleBuckets: number;
}

export const DEFAULT_MONITORING_CONFIG: MonitoringConfig = {
  baseThresholds: DEFAULT_THRESHOLDS,
  thresholds: {},
  quietMinUsual: 200,
  quietShare: 0.1,
  subsystemLimit: 25,
  facetLimit: 30,
  ruleBuckets: 120,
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

/** Summarizes the overall fleet verdict in one crisp NOC sentence. */
export function buildMonitoringVerdict(
  ws: WorkspaceDef,
  cards: readonly FleetTerminalCard[],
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

/** The rule a URL focus names (`rule:<workflow>:<name>`), if it names one. */
export function ruleFocus(focus: string | undefined) {
  const [kind, workflow, ...name] = focus?.split(':') ?? [];
  if (kind !== 'rule') return null;
  return { key: focus!, workflow, rule: name.length ? name.join(':') : undefined };
}

/** The exact-match picks the log stream can filter by. */
export function rowAttrs(filters: readonly QueryFilter[]): Record<string, string> | undefined {
  const attrs: Record<string, string> = {};
  for (const f of filters) {
    if (f.op === 'eq' && f.value !== undefined && !f.field.startsWith('@'))
      attrs[f.field] = f.value;
  }
  return Object.keys(attrs).length ? attrs : undefined;
}
