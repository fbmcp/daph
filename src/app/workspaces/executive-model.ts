// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// Pure functions for Home's Executive Overview: cross-workspace KPIs, deterministic quick answers,
// and preset-aware executive prompts. Zero Angular or repository dependencies.

import { compact } from '../charts/format';
import type { DashboardPreset } from '../core/dataset';
import type { Agent } from '../data/models/fleet';
import type { PortfolioSummary } from '../data/models/houses';
import type { ReportSummary } from '../data/models/reports';
import type { WorkItem } from '../data/models/runs';
import { money } from '../houses/houses-model';
import { AttentionItem, compareToUsual, usualDay } from '../overview/attention';
import { workState } from '../runs/status';
import { houseToday, sumAligned, WorkspaceSummary } from './home-model';
import type { WorkspaceDef } from './shared/workspace-resolver';

export type ExecutiveTone = 'neutral' | 'ok' | 'warn' | 'danger';

export interface ExecutiveLink {
  path: string[];
  query?: Record<string, string>;
  fragment?: string;
}

export interface ExecutiveKpi {
  id: string;
  label: string;
  value: string;
  sub: string;
  delta?: string;
  tone: ExecutiveTone;
  spark?: readonly number[];
  link: ExecutiveLink | null;
}

export interface QuickAnswer {
  id: string;
  question: string;
  answer: string;
  detail: string;
  tone: ExecutiveTone;
  link: ExecutiveLink | null;
}

export interface ExecutiveInput {
  workspaces: readonly WorkspaceDef[];
  summaries: ReadonlyMap<string, WorkspaceSummary>;
  items: readonly AttentionItem[];
  work: readonly WorkItem[];
  agents: readonly Agent[];
  portfolio: PortfolioSummary | null;
  realEstate: WorkspaceDef | null;
  latestReport: ReportSummary | null;
  /** Epoch seconds of the newest ingested data (0 when unknown). */
  clockAt: number;
  /** Current wall-clock epoch seconds. */
  now: number;
  dataIsLagging: boolean;
}

const DATE_FMT = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

/** Formats a relative age from epoch seconds, e.g. "Just now", "4 min ago", "2 h ago", "3 days ago". */
export function formatFreshness(clockAt: number, now: number): string {
  if (!Number.isFinite(clockAt) || clockAt <= 0) return '—';
  const diff = Math.max(0, Math.floor(now - clockAt));
  if (diff < 90) return 'Just now';
  if (diff < 3600) return `${Math.round(diff / 60)} min ago`;
  if (diff < 86400) return `${Math.round(diff / 3600)} h ago`;
  const days = Math.round(diff / 86400);
  if (days <= 7) return days === 1 ? '1 day ago' : `${days} days ago`;
  return DATE_FMT.format(new Date(clockAt * 1000));
}

/** The newest automatic report across all workspaces, or null when none exist. */
export function latestAutomaticReport(reports: readonly ReportSummary[]): ReportSummary | null {
  const auto = reports.filter((r) => !!r.automatic && !r.automatic.noData);
  if (!auto.length) return null;
  return (
    [...auto].sort(
      (a, b) =>
        (b.to ?? b.updatedAt).localeCompare(a.to ?? a.updatedAt) || a.id.localeCompare(b.id),
    )[0] ?? null
  );
}

interface OpsStats {
  finished: number;
  succeeded: number;
  failed: number;
  partial: number;
  enabledAgents: number;
  onlineAgents: number;
}

function opsStats(work: readonly WorkItem[], agents: readonly Agent[]): OpsStats {
  let finished = 0;
  let succeeded = 0;
  let failed = 0;
  let partial = 0;
  for (const w of work) {
    const st = workState(w);
    if (st.tone === 'run' || st.tone === 'idle') continue;
    finished++;
    if (st.tone === 'ok') succeeded++;
    else if (st.tone === 'bad') failed++;
    else if (st.tone === 'warn') partial++;
  }
  const enabled = agents.filter((a) => !a.disabled);
  const onlineAgents = enabled.filter((a) => a.online).length;
  return {
    finished,
    succeeded,
    failed,
    partial,
    enabledAgents: enabled.length,
    onlineAgents,
  };
}

/** Four headline executive KPIs computed purely from Home's already-loaded aggregates. */
export function buildExecutiveKpis(input: ExecutiveInput): ExecutiveKpi[] {
  const { workspaces, summaries, items, work, agents, portfolio, realEstate, clockAt, now } = input;
  const totalWs = workspaces.length;
  if (totalWs === 0) return [];

  const todayHouses = portfolio && realEstate ? houseToday(portfolio) : [];
  const totalIssues = items.length + todayHouses.length;
  const healthyWs = workspaces.filter((ws) => (summaries.get(ws.slug)?.issues.length ?? 0) === 0);
  const firstUnhealthy = workspaces.find((ws) => (summaries.get(ws.slug)?.issues.length ?? 0) > 0);

  // 1. Workspace health
  const healthTone: ExecutiveTone =
    totalIssues === 0
      ? 'ok'
      : items.some((i) => i.kind !== 'slow') || todayHouses.some((h) => h.overdue)
        ? 'danger'
        : 'warn';
  const healthKpi: ExecutiveKpi = {
    id: 'health',
    label: 'Workspace health',
    value: totalIssues === 0 && totalWs === 1 ? 'Healthy' : `${healthyWs.length} / ${totalWs}`,
    sub:
      totalIssues === 0
        ? totalWs === 1
          ? 'Everything looks clear'
          : 'All workspaces clear'
        : totalIssues === 1
          ? '1 item needs a look'
          : `${totalIssues} items need a look`,
    tone: healthTone,
    link:
      totalIssues > 0
        ? firstUnhealthy
          ? { path: ['/w', firstUnhealthy.slug] }
          : items[0]?.link ?? (realEstate ? { path: ['/w', realEstate.slug, 'houses'] } : null)
        : null,
  };

  // 2. Activity / Volume
  const liveMonitoring = workspaces
    .filter((ws) => ws.preset === 'monitoring')
    .map((ws) => ({ ws, sum: summaries.get(ws.slug) }))
    .filter((x): x is { ws: WorkspaceDef; sum: WorkspaceSummary } => !!x.sum && x.sum.spark.length > 0);

  let activityKpi: ExecutiveKpi;
  if (liveMonitoring.length > 0) {
    const total24h = liveMonitoring.reduce((n, x) => n + (x.sum.figure ?? 0), 0);
    const baselineSeries = sumAligned(liveMonitoring.map((x) => x.sum.spark.slice(0, -1)));
    const usual = usualDay(baselineSeries);
    const cmp = compareToUsual(total24h, usual);
    const topMon = [...liveMonitoring].sort((a, b) => (b.sum.figure ?? 0) - (a.sum.figure ?? 0))[0]!;
    activityKpi = {
      id: 'activity',
      label: '24h activity',
      value: compact(total24h),
      delta: cmp?.label,
      sub:
        liveMonitoring.length === 1
          ? `${topMon.ws.title} vs. usual day`
          : `Across ${liveMonitoring.length} monitoring workspaces`,
      tone: cmp?.tone === 'up' ? 'warn' : 'neutral',
      spark: [...baselineSeries, total24h],
      link: { path: ['/w', topMon.ws.slug] },
    };
  } else {
    let totalRows = 0;
    let busiest: WorkspaceDef | null = null;
    let busiestRows = -1;
    for (const ws of workspaces) {
      const fig = summaries.get(ws.slug)?.figure ?? 0;
      totalRows += fig;
      if (fig > busiestRows) {
        busiestRows = fig;
        busiest = ws;
      }
    }
    activityKpi = {
      id: 'activity',
      label: 'Records tracked',
      value: totalRows > 0 ? compact(totalRows) : '—',
      sub:
        totalWs === 1
          ? summaries.get(workspaces[0]!.slug)?.figureLabel || workspaces[0]!.title
          : `Across ${totalWs} workspaces`,
      tone: 'neutral',
      link: busiest ? { path: ['/w', busiest.slug] } : null,
    };
  }

  // 3. Operations (runs & agents)
  const ops = opsStats(work, agents);
  const offlineAgents = ops.enabledAgents - ops.onlineAgents;
  let opsKpi: ExecutiveKpi;
  if (ops.finished > 0) {
    const passRate = Math.round((ops.succeeded / ops.finished) * 100);
    const opsTone: ExecutiveTone =
      ops.failed > 0 ? 'danger' : ops.partial > 0 || offlineAgents > 0 ? 'warn' : 'ok';
    const agentPart =
      ops.enabledAgents > 0 ? ` · ${ops.onlineAgents}/${ops.enabledAgents} agents online` : '';
    opsKpi = {
      id: 'ops',
      label: 'Operations',
      value: `${passRate}%`,
      sub: `${ops.succeeded}/${ops.finished} runs ok${agentPart}`,
      tone: opsTone,
      link:
        ops.failed > 0
          ? { path: ['/settings/runs'] }
          : offlineAgents > 0
            ? { path: ['/settings/agents'] }
            : { path: ['/settings/runs'] },
    };
  } else if (ops.enabledAgents > 0) {
    opsKpi = {
      id: 'ops',
      label: 'Operations',
      value: `${ops.onlineAgents} / ${ops.enabledAgents}`,
      sub: offlineAgents > 0 ? `${offlineAgents} offline` : 'All agents online',
      tone: offlineAgents > 0 ? 'warn' : 'ok',
      link: { path: ['/settings/agents'] },
    };
  } else {
    opsKpi = {
      id: 'ops',
      label: 'Operations',
      value: 'Ready',
      sub: 'No recent runs recorded',
      tone: 'neutral',
      link: { path: ['/settings/runs'] },
    };
  }

  // 4. Portfolio income (when user has houses) OR Data freshness
  let fourthKpi: ExecutiveKpi;
  if (portfolio && realEstate && portfolio.houseCount > 0) {
    const cur = realEstate.currency ?? 'GBP';
    fourthKpi = {
      id: 'portfolio',
      label: 'Monthly income',
      value: money(portfolio.incomeMonth, cur),
      sub:
        portfolio.overdueTasks > 0
          ? `${portfolio.overdueTasks} overdue maintenance ${portfolio.overdueTasks === 1 ? 'task' : 'tasks'}`
          : `${portfolio.checkInsWeek} ${portfolio.checkInsWeek === 1 ? 'arrival' : 'arrivals'} this week`,
      tone: portfolio.overdueTasks > 0 ? 'warn' : 'ok',
      link: { path: ['/w', realEstate.slug, 'houses'] },
    };
  } else {
    const hasClock = Number.isFinite(clockAt) && clockAt > 0;
    fourthKpi = {
      id: 'freshness',
      label: 'Data freshness',
      value: hasClock ? formatFreshness(clockAt, now) : '—',
      sub: !hasClock
        ? 'Waiting for first ingest'
        : input.dataIsLagging
          ? 'Latest batch window'
          : 'Live ingestion window',
      tone: !hasClock ? 'neutral' : input.dataIsLagging ? 'warn' : 'ok',
      link: workspaces[0] ? { path: ['/w', workspaces[0].slug] } : null,
    };
  }

  return [healthKpi, activityKpi, opsKpi, fourthKpi];
}

/** Deterministic quick answers for executives — always available without an LLM. */
export function buildQuickAnswers(input: ExecutiveInput): QuickAnswer[] {
  const { workspaces, summaries, items, work, agents, portfolio, realEstate, latestReport } = input;
  if (workspaces.length === 0) return [];

  const out: QuickAnswer[] = [];

  // 1. What needs attention right now?
  const todayHouses = portfolio && realEstate ? houseToday(portfolio) : [];
  if (items.length > 0) {
    const top = items[0]!;
    out.push({
      id: 'attention',
      question: 'What needs attention?',
      answer: top.text,
      detail: items.length > 1 ? `${top.why} (+${items.length - 1} more)` : top.why,
      tone: top.kind === 'slow' ? 'warn' : 'danger',
      link: top.link ?? null,
    });
  } else if (todayHouses.length > 0 && realEstate) {
    const first = todayHouses.find((h) => h.overdue) ?? todayHouses[0]!;
    out.push({
      id: 'attention',
      question: 'What needs attention?',
      answer: `${first.title} · ${first.houseName}`,
      detail:
        todayHouses.length > 1
          ? `${first.overdue ? 'Overdue' : 'Due today'} (+${todayHouses.length - 1} more on your houses)`
          : first.overdue
            ? 'Overdue on your houses'
            : 'Scheduled for today',
      tone: first.overdue ? 'danger' : 'warn',
      link: { path: ['/w', realEstate.slug, 'houses', first.houseId] },
    });
  } else {
    out.push({
      id: 'attention',
      question: 'What needs attention?',
      answer: 'All clear',
      detail:
        workspaces.length === 1
          ? `No rule alerts or failed runs in ${workspaces[0]!.title}.`
          : `No alerts or failed runs across ${workspaces.length} workspaces.`,
      tone: 'ok',
      link: null,
    });
  }

  // 2. Where is the biggest activity / movement?
  const withSum = workspaces
    .map((ws) => ({ ws, sum: summaries.get(ws.slug) }))
    .filter((x): x is { ws: WorkspaceDef; sum: WorkspaceSummary } => !!x.sum && x.sum.figure !== null);

  if (withSum.length > 0) {
    const movers = withSum.filter((x) => x.sum.change !== null);
    const moverScore = (c: NonNullable<WorkspaceSummary['change']>): number => {
      const m = parseFloat(c.label);
      const dist = Number.isFinite(m) ? Math.abs(m - 1) : 1;
      return (c.tone !== 'none' ? 100 : 0) + dist;
    };
    const chosen =
      movers.length > 0
        ? [...movers].sort(
            (a, b) =>
              moverScore(b.sum.change!) - moverScore(a.sum.change!) ||
              (b.sum.figure ?? 0) - (a.sum.figure ?? 0),
          )[0]!
        : [...withSum].sort((a, b) => (b.sum.figure ?? 0) - (a.sum.figure ?? 0))[0]!;

    const figText = chosen.sum.change
      ? `${compact(chosen.sum.figure!)} (${chosen.sum.change.label})`
      : compact(chosen.sum.figure!);
    out.push({
      id: 'mover',
      question: movers.length > 0 ? 'Biggest movement' : 'Largest dataset',
      answer: `${chosen.ws.title} · ${figText}`,
      detail: chosen.sum.figureLabel || `${chosen.ws.workflows.length} workflows`,
      tone: chosen.sum.issues.length > 0 ? 'warn' : 'neutral',
      link: { path: ['/w', chosen.ws.slug] },
    });
  }

  // 3. Are pipelines & agents healthy?
  const ops = opsStats(work, agents);
  const offline = ops.enabledAgents - ops.onlineAgents;
  if (ops.finished > 0 || ops.enabledAgents > 0) {
    const allGood = ops.failed === 0 && ops.partial === 0 && offline === 0;
    const answer = allGood
      ? 'Running smoothly'
      : ops.failed > 0
        ? `${ops.failed} failed ${ops.failed === 1 ? 'run' : 'runs'}`
        : offline > 0
          ? `${offline} ${offline === 1 ? 'agent' : 'agents'} offline`
          : `${ops.partial} partial ${ops.partial === 1 ? 'run' : 'runs'}`;
    const parts: string[] = [];
    if (ops.finished > 0) parts.push(`${ops.succeeded} of ${ops.finished} recent runs succeeded`);
    if (ops.enabledAgents > 0) parts.push(`${ops.onlineAgents} of ${ops.enabledAgents} agents online`);
    out.push({
      id: 'pipelines',
      question: 'Are pipelines healthy?',
      answer,
      detail: parts.join(' · '),
      tone: ops.failed > 0 ? 'danger' : offline > 0 || ops.partial > 0 ? 'warn' : 'ok',
      link:
        ops.failed > 0 || ops.partial > 0
          ? { path: ['/settings/runs'] }
          : offline > 0
            ? { path: ['/settings/agents'] }
            : { path: ['/settings/runs'] },
    });
  }

  // 4. Latest automatic briefing (when present)
  if (latestReport) {
    const cadence = latestReport.automatic?.cadence;
    const cadenceLabel = cadence ? cadence[0]!.toUpperCase() + cadence.slice(1) : 'Automatic';
    const period =
      latestReport.from && latestReport.to
        ? `${latestReport.from} – ${latestReport.to}`
        : latestReport.to ?? '';
    out.push({
      id: 'briefing',
      question: 'Latest briefing',
      answer: latestReport.title,
      detail: period ? `${cadenceLabel} report · ${period}` : `${cadenceLabel} report`,
      tone: 'neutral',
      link: { path: ['/reports', latestReport.id] },
    });
  }

  return out;
}

const PRESET_EXECUTIVE_PROMPTS: Record<DashboardPreset, string> = {
  monitoring: 'Summarize the last 24 hours of activity and any anomalies.',
  hotels: 'Summarize occupancy, revenue highlights, and standout properties.',
  schools: 'Which subjects or cohorts need attention right now?',
  financial: 'Summarize the largest recent market moves and volume changes.',
  'real-estate': 'Summarize recent transaction trends and median price shifts.',
};

/** Preset-aware 1-click executive starter prompts, merged with up to 2 saved user questions. */
export function executivePrompts(
  workspaces: readonly WorkspaceDef[],
  savedQuestions: readonly string[] = [],
): string[] {
  const out: string[] = [];
  const push = (q: string) => {
    const trimmed = q.trim();
    if (trimmed && !out.includes(trimmed)) out.push(trimmed);
  };

  if (workspaces.length > 1) {
    push('Give me a 3-bullet executive summary across all workspaces.');
  }
  const seenPresets = new Set<DashboardPreset>();
  for (const ws of workspaces) {
    if (seenPresets.has(ws.preset)) continue;
    seenPresets.add(ws.preset);
    push(PRESET_EXECUTIVE_PROMPTS[ws.preset]);
    if (out.length >= 3) break;
  }
  if (out.length < 3) {
    push('What changed most recently and what should I check first?');
  }
  if (out.length < 4) {
    push('Are there any emerging risks or rule failures?');
  }
  for (const q of savedQuestions.slice(0, 2)) {
    push(q);
  }
  return out.slice(0, 6);
}
