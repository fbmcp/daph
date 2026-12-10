// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import {
  AttentionItem,
  DEFAULT_THRESHOLDS,
  Link,
  RuleNumbers,
  ruleSignals,
  WorkflowNumbers,
} from './attention';

/** What the map's cells are: where events come from, which rule of a workflow, or dataset dimensions. */
export type MapLens = 'sources' | 'rules' | 'dimensions';

/**
 * hot: unusual, look here. silent: usually busy, now quiet. calm: as usual. empty: nothing here.
 * The same meaning everywhere, so color always says "look here" (docs/features/overview.md).
 */
export type CellTone = 'hot' | 'silent' | 'calm' | 'empty';

export interface MapCell {
  /** The area: a source name, or a rule name. */
  key: string;
  tone: CellTone;
  /** How far from usual; 0 when calm. Cells are ordered by it, worst first. */
  score: number;
  /** The short number printed in the cell: "×4.2", "silent", "3.1%". */
  text: string;
  /** The full sentence, for a tooltip. */
  title: string;
  /** Where a click leads: Explore with the workflow and the area already in scope. */
  link: Link;
  /** How big it is now, for the cell's depth of grey. */
  now: number;
}

export interface MapRow {
  id: string;
  description: string | null;
  /** The worst cell's score; 0 when every cell is calm. */
  score: number;
  /** This workflow's own areas, worst first. */
  cells: MapCell[];
  /** Hot areas that did not fit the row. */
  hiddenHot: number;
  link: Link;
}

export interface ProblemMap {
  lens: MapLens;
  rows: MapRow[];
}

/** At most this many rules per row. */
export const MAP_ROW_CELLS = 10;

const fmt = (n: number) => Math.round(n).toLocaleString('en-US');
const times = (r: number) => `×${r.toFixed(r < 10 ? 1 : 0)}`;

function explore(workflow: string, extra: Record<string, string> = {}): Link {
  return { path: ['/explore'], query: { wf: workflow, range: '24h', ...extra } };
}

/** fbmcp-c lists this many sources at most for the last 24 hours (the busiest), so a source missing from a full list is not necessarily quiet. */
export const SOURCES_LISTED = 20;

/**
 * A source's events in the last 24 hours against its own usual day: the Overview's terminal rule.
 * `atMost` is given for a source missing from a full list: its count is unknown but no more than the smallest one
 * listed, so it can only be called quiet when even that much would be quiet.
 */
export function sourceCell(
  workflow: string,
  source: string,
  now: number,
  usual: number,
  t = DEFAULT_THRESHOLDS,
  atMost?: number,
): MapCell {
  const link = explore(workflow, { t: source });
  const base = { key: source, link, now: atMost === undefined ? now : 0 };
  const bound = atMost === undefined ? '' : 'fewer than ';
  if (atMost !== undefined) now = atMost;
  const extra = now - usual;
  if (
    atMost === undefined &&
    extra >= t.terminalMinExtra &&
    (usual === 0 || now >= t.terminalRatio * usual)
  ) {
    const ratio = usual > 0 ? now / usual : t.terminalRatio * 2;
    return {
      ...base,
      tone: 'hot',
      score: ratio,
      text: usual > 0 ? times(ratio) : 'new',
      title:
        usual > 0
          ? `${source}: ${fmt(now)} events in the last 24 hours, usually ${fmt(usual)} a day`
          : `${source}: ${fmt(now)} events, where there usually are none`,
    };
  }
  if (-extra >= t.terminalMinExtra && now <= usual / t.terminalRatio) {
    return {
      ...base,
      tone: 'silent',
      // Never above a hot cell: a source gone quiet is worth a look, but a source on fire comes first.
      score: Math.min(usual / Math.max(now, 1) / 2, t.terminalRatio - 0.01),
      text: now === 0 ? 'silent' : times(now / usual),
      title: `${source}: ${bound}${fmt(now)} events in the last 24 hours, usually ${fmt(usual)} a day`,
    };
  }
  return {
    ...base,
    tone: 'calm',
    score: 0,
    text: '',
    title: `${source}: ${bound}${fmt(now)} events in the last 24 hours (usually ${fmt(usual)} a day)`,
  };
}

/** At most this many sources per workflow in its strip; the rest are counted. */
export const MAP_ROW_SOURCES = 40;

/**
 * Each timed workflow's sources as one strip, the unusual ones first. Sources belong to a workflow (a source is not
 * shared across workflows), so rows have their own cells rather than shared columns, which would be mostly empty.
 */
export function sourcesMap(
  workflows: readonly (WorkflowNumbers & { description?: string | null })[],
  maxCells = MAP_ROW_SOURCES,
): ProblemMap {
  const rows = workflows
    .filter((w) => w.timed !== false)
    .map((w): MapRow => {
      const days = Math.max(1, w.days.length);
      const t = w.thresholds ?? DEFAULT_THRESHOLDS;
      const names = new Set([
        ...w.terminals24h.map((x) => x.terminal),
        ...Object.keys(w.terminalBaseline),
      ]);
      const now = new Map(w.terminals24h.map((x) => [x.terminal, x.count]));
      // A full list is cut off: what it leaves out is no bigger than its smallest entry.
      const cutOff =
        w.terminals24h.length >= SOURCES_LISTED
          ? Math.min(...w.terminals24h.map((x) => x.count))
          : undefined;
      const all = [...names]
        .map((name) => {
          const seen = now.get(name);
          return sourceCell(
            w.id,
            name,
            seen ?? 0,
            (w.terminalBaseline[name] ?? 0) / days,
            t,
            seen === undefined ? cutOff : undefined,
          );
        })
        .sort((a, b) => b.score - a.score || b.now - a.now || a.key.localeCompare(b.key));
      return {
        id: w.id,
        description: w.description ?? null,
        score: all[0]?.score ?? 0,
        cells: all.slice(0, maxCells),
        hiddenHot: all.slice(maxCells).filter((c) => c.tone === 'hot').length,
        link: explore(w.id),
      };
    })
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  return { lens: 'sources', rows };
}

/** One rule as a cell: hot when its flows fail more often or run slower than usual. */
export function ruleCell(r: RuleNumbers): MapCell {
  const signals = ruleSignals(r).sort((a, b) => b.score - a.score);
  const top = signals[0];
  const now = r.last24h.count;
  if (!top) {
    return {
      key: r.name,
      tone: now > 0 ? 'calm' : 'empty',
      score: 0,
      text: '',
      title: `${r.name}: ${fmt(now)} flows in the last 24 hours`,
      link: explore(r.workflow, { view: 'flows', rule: `${r.workflow}:${r.name}` }),
      now,
    };
  }
  const share = r.last24h.count > 0 ? r.last24h.failures / r.last24h.count : 0;
  return {
    key: r.name,
    tone: 'hot',
    score: top.score,
    text: top.kind === 'failures' ? `${(share * 100).toFixed(share < 0.1 ? 1 : 0)}%` : 'slow',
    title: `${r.name}: ${top.short}`,
    link: top.link,
    now,
  };
}

/** Each workflow's rules, the worst first. Workflows with no rules have no row. */
export function rulesMap(
  workflows: readonly (WorkflowNumbers & { description?: string | null; rules: RuleNumbers[] })[],
  maxCells = MAP_ROW_CELLS,
): ProblemMap {
  const rows = workflows
    .filter((w) => w.rules.length > 0)
    .map((w): MapRow => {
      const all = w.rules
        .map(ruleCell)
        .sort((a, b) => b.score - a.score || b.now - a.now || a.key.localeCompare(b.key));
      return {
        id: w.id,
        description: w.description ?? null,
        score: all[0]?.score ?? 0,
        cells: all.slice(0, maxCells),
        hiddenHot: all.slice(maxCells).filter((c) => c.tone === 'hot').length,
        link: explore(w.id, { view: 'flows' }),
      };
    })
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  return { lens: 'rules', rows };
}

export interface DatasetMapInput {
  id: string;
  description?: string | null;
  signals: readonly AttentionItem[];
  extra?: string;
}

/**
 * Dataset workflows on the problem map (peer signals and export changes from `overview/datasets.ts`):
 * each flagged dimension value or export change becomes a hot cell opening Explore pre-scoped to it.
 */
export function dimensionsMap(
  datasets: readonly DatasetMapInput[],
  maxCells = MAP_ROW_CELLS,
): ProblemMap {
  const rows = datasets
    .map((d): MapRow => {
      const sorted = [...d.signals].sort((a, b) => b.score - a.score);
      const cells: MapCell[] = sorted.slice(0, maxCells).map((s) => {
        const val = s.link.query?.['val'];
        const dim = s.link.query?.['dim'];
        const key = val ? (dim ? `${dim}: ${val}` : val) : s.short;
        return {
          key,
          tone: 'hot',
          score: s.score,
          text: val ? s.short : '',
          title: `${s.text} · ${s.why}`,
          link: s.link,
          now: s.score,
        };
      });
      if (!cells.length) {
        cells.push({
          key: d.extra || 'as usual',
          tone: 'calm',
          score: 0,
          text: '',
          title: `${d.id}: no unusual dimension values or export changes`,
          link: { path: ['/explore'], query: { wf: d.id } },
          now: 0,
        });
      }
      return {
        id: d.id,
        description: d.description ?? null,
        score: sorted[0]?.score ?? 0,
        cells,
        hiddenHot: Math.max(0, sorted.length - maxCells),
        link: { path: ['/explore'], query: { wf: d.id } },
      };
    })
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  return { lens: 'dimensions', rows };
}

/** The lenses that have something to show, so the map never offers an empty choice. */
export function availableLenses(
  workflows: readonly (WorkflowNumbers & { rules: RuleNumbers[] })[],
  datasets: readonly DatasetMapInput[] = [],
): MapLens[] {
  const out: MapLens[] = [];
  if (
    workflows.some(
      (w) => w.timed !== false && (w.terminals24h.length || Object.keys(w.terminalBaseline).length),
    )
  )
    out.push('sources');
  if (workflows.some((w) => w.rules.length)) out.push('rules');
  if (datasets.length > 0) out.push('dimensions');
  return out;
}
