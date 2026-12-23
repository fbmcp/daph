// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { formatFieldValue } from '../../charts/format';
import type { ChartData } from '../../charts/time-chart';
import type { QueryFilter } from '../../data/query';
import type { Rule, RuleCase, RuleDisplay, RuleGroup, RuleResult } from '../../data/models/rules';

/*
 * A rule's section on a dashboard: the pure parts. The rule's config says what is asked, how a case is called, what each
 * outcome means and how it is drawn; nothing here knows a particular rule.
 */

export type RuleLayout = 'periods' | 'groups' | 'trend' | 'change';

/** Fewer cases than this show as counts only: a share of a handful says little. */
export const MIN_FOR_SHARE = 20;

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const BUCKET_SECONDS: Record<string, number> = {
  hour: 3600,
  day: 86_400,
  week: 7 * 86_400,
  month: 30 * 86_400,
  year: 365 * 86_400,
};
const NUM = new Intl.NumberFormat();

const num = (v: number | string | null | undefined): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const zero = (v: number | string | null | undefined) => num(v) ?? 0;

export function layoutOf(display: RuleDisplay): RuleLayout {
  const l = display.layout;
  return l === 'groups' || l === 'trend' || l === 'change' ? l : 'periods';
}

/** A length as people say it: "45 min", "6 h 30 min", "12 days". */
export function lengthText(ms: number | string | null | undefined): string {
  const v = num(ms);
  if (v === null) return '—';
  if (v < 1000) return `${Math.round(v)} ms`;
  if (v < MINUTE) return `${+(v / 1000).toFixed(1)} s`;
  if (v < HOUR) return `${Math.round(v / MINUTE)} min`;
  if (v < 2 * DAY) {
    const m = Math.round(v / MINUTE);
    return m % 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m / 60} h`;
  }
  return `${NUM.format(Math.round(v / DAY))} days`;
}

/** Hours for a total that is compared with others: "123 h". */
export function totalText(ms: number | string | null | undefined): string {
  const v = num(ms);
  if (v === null) return '—';
  return v >= 2 * HOUR && v < 60 * DAY ? `${NUM.format(Math.round(v / HOUR))} h` : lengthText(v);
}

/** The length of a case: whole buckets of a rule about a value, else the time. */
export function caseLength(c: RuleCase, rule: Rule): string {
  const n = num(c.buckets);
  if (n === null || !rule.condition) return lengthText(c.durationMs);
  return bucketsText(n, rule.condition.bucket);
}

function bucketsText(n: number, bucket: string): string {
  return `${NUM.format(n)} ${n === 1 ? bucket : bucket + 's'}`;
}

export function impactText(value: number | string | null | undefined, unit: string | null): string {
  const v = num(value);
  if (v === null) return '—';
  if (unit === '%') return `${+v.toFixed(1)}%`;
  const currency = !!unit && /^[A-Z]{3}$/.test(unit);
  return formatFieldValue(Math.abs(v) >= 1000 ? Math.round(v) : v, {
    role: 'measure',
    format: currency ? 'currency' : 'plain',
    unit: unit ?? undefined,
  });
}

/** A share as a signed percentage: "+9.9%", "−12%". */
export function changeText(share: number | null): string {
  if (share === null) return '—';
  const p = share * 100;
  const text = Math.abs(p).toFixed(Math.abs(p) < 10 ? 1 : 0);
  return Number(text) === 0 ? '0%' : `${p < 0 ? '−' : '+'}${text}%`;
}

const shareText = (part: number, all: number) => {
  const p = (part / all) * 100;
  return p > 0 && p < 0.1 ? 'under 0.1%' : `${p.toFixed(p < 10 || p > 99 ? 1 : 0)}%`;
};

export function countText(n: number, display: RuleDisplay): string {
  return `${NUM.format(n)} ${n === 1 ? display.caseOne : display.caseMany}`;
}

/** What the period's cases say, in one sentence. `null` when there is nothing to say yet. */
export function ruleAnswer(rule: Rule, r: RuleResult): string {
  const d = rule.display;
  const t = r.total;
  const cases = zero(t.cases);
  if (!cases) {
    if (!rule.hasResults && !rule.condition) {
      return 'No results yet. The rule runs when files are read. For earlier files, start a run of its workflow in Settings, Runs.';
    }
    return `No ${d.caseMany} in this period.`;
  }
  switch (layoutOf(d)) {
    case 'periods':
      return periodsAnswer(rule, r);
    case 'change': {
      const parts = [`${countText(cases, d)}`];
      const pct = num(t.impact?.medianPct);
      if (pct !== null) {
        const what = d.impact?.label.toLowerCase() ?? 'value';
        parts.push(`the middle ${what} change is ${changeText(pct)}`);
      }
      if (num(t.medianMs) !== null) parts.push(`after ${lengthText(t.medianMs)}`);
      const known = zero(t.impact?.count);
      const below = known ? `${belowText(zero(t.impact?.below), known)} went down.` : '';
      return `${parts.join(', ')}. ${below}`.trim();
    }
    default: {
      const said = visibleOutcomes(d)
        .map((o) => ({ ...o, n: zero(t.outcomes[o.key]) }))
        .filter((o) => o.n > 0);
      const bad = said.filter((o) => o.tone === 'bad');
      const lead = bad.length ? bad : said;
      // Cases nobody can judge yet are said apart: they are in the total, not in the result.
      const open = bad.length ? said.find((o) => o.key === 'open' && o.tone !== 'bad') : undefined;
      return (
        `Of ${countText(cases, d)}: ` +
        lead
          .map(
            (o) =>
              `${NUM.format(o.n)} ${o.label.toLowerCase()}` +
              (cases >= MIN_FOR_SHARE ? ` (${shareText(o.n, cases)})` : ''),
          )
          .join(', ') +
        '.' +
        (open ? ` ${open.label}: ${NUM.format(open.n)}.` : '')
      );
    }
  }
}

const belowText = (n: number, all: number) =>
  all >= MIN_FOR_SHARE ? shareText(n, all) : `${n} of ${all}`;

function periodsAnswer(rule: Rule, r: RuleResult): string {
  const d = rule.display;
  const t = r.total;
  const out: string[] = [];
  const buckets = num(t.caseBuckets);
  const watchedBuckets = num(t.watchedBuckets);
  if (rule.condition && buckets !== null) {
    const all = watchedBuckets ? ` of ${bucketsText(watchedBuckets, rule.condition.bucket)}` : '';
    out.push(
      `${countText(zero(t.cases), d)}, ${all ? NUM.format(buckets) + all : bucketsText(buckets, rule.condition.bucket)} in total`,
    );
  } else {
    out.push(`${countText(zero(t.cases), d)}, ${totalText(t.totalMs)} in total`);
    const watched = num(t.watchedMs);
    if (watched && rule.display.caseIsProblem) {
      out[0] += ` (${shareText(Math.min(zero(t.badMs), watched), watched)} of the time)`;
    }
  }
  const longest = r.items[0];
  if (longest && zero(t.cases) > 1) {
    const where = longest.group ? ` at ${longest.group}` : '';
    out.push(`The longest lasted ${caseLength(longest, rule)}${where}`);
  }
  const i = t.impact;
  if (d.impact && i && zero(i.count)) {
    const before = num(i.before);
    const against =
      before && before > 0
        ? `, ${changeText(zero(i.sum) / before - 1)} against the same dates last year`
        : '';
    if (d.impact.unit !== '%') {
      out.push(`${d.impact.label}: ${impactText(i.sum, d.impact.unit)}${against}`);
    }
  }
  return out.join('. ') + '.';
}

export interface OutcomeView {
  key: string;
  label: string;
  tone: string;
  token: string;
}

/** The outcomes to show, bad ones first, each with its colour. Two of one tone get their own shade of it. */
export function visibleOutcomes(display: RuleDisplay): OutcomeView[] {
  const order = ['bad', 'neutral', 'good'];
  return Object.entries(display.outcomes)
    .filter(([, o]) => !o.hide)
    .map(([key, o]) => ({ key, label: o.label, tone: o.tone, token: outcomeToken(key, o.tone) }))
    .sort((a, b) => order.indexOf(a.tone) - order.indexOf(b.tone));
}

export function outcomeToken(outcome: string, tone: string): string {
  if (tone === 'good') return '--ok';
  if (tone === 'bad') return outcome === 'abandoned' ? '--warn' : '--danger';
  return outcome === 'completed' ? '--s1' : '--s-other';
}

/** One group's line of the timeline: when it was watched is the line, the cases are the marks. */
export interface Lane {
  name: string;
  note: string;
  marks: { left: number; width: number; token: string; title: string; item: RuleCase }[];
}

/** The cases on a common time line, one lane per group, the groups with the most time in cases first. */
export function lanes(rule: Rule, r: RuleResult, max: number): Lane[] {
  const from = r.from ? Date.parse(r.from) : NaN;
  const to = r.to ? Date.parse(r.to) : NaN;
  if (!(to > from)) return [];
  const d = rule.display;
  const groups: RuleGroup[] = d.splitBy ? r.groups : [r.total];
  const ranked = [...groups].sort((a, b) => zero(b.totalMs) - zero(a.totalMs)).slice(0, max);
  return ranked.map((g) => {
    const mine = r.items.filter((c) => !d.splitBy || c.group === g.key);
    return {
      name: g.key ?? (d.splitBy ? 'Not set' : 'All'),
      note: laneNote(rule, g),
      marks: mine.map((c) => {
        const a = Math.max(from, Date.parse(c.start));
        const end = c.end ? Date.parse(c.end) : a;
        const b = Math.min(to, Math.max(a, end));
        const o = d.outcomes[c.outcome];
        return {
          left: ((a - from) / (to - from)) * 100,
          width: ((b - a) / (to - from)) * 100,
          token: outcomeToken(c.outcome, o?.tone ?? 'neutral'),
          title: `${o?.label ?? c.outcome}: ${caseLength(c, rule)} from ${timeText(c.start, rule)}`,
          item: c,
        };
      }),
    };
  });
}

function laneNote(rule: Rule, g: RuleGroup): string {
  const n = num(g.caseBuckets);
  if (rule.condition && n !== null) {
    const all = num(g.watchedBuckets);
    return all
      ? `${NUM.format(n)} of ${bucketsText(all, rule.condition.bucket)}`
      : bucketsText(n, rule.condition.bucket);
  }
  const watched = num(g.watchedMs);
  const total = totalText(g.totalMs);
  return watched && rule.display.caseIsProblem
    ? `${total} · ${shareText(Math.min(zero(g.badMs), watched), watched)}`
    : total;
}

/** A case's start: the day, and the time when the rule has one. */
export function timeText(iso: string, rule: Rule): string {
  const t = new Date(iso).toISOString();
  const bucket = rule.condition?.bucket;
  if (bucket === 'month') return t.slice(0, 7);
  if (bucket === 'day' || bucket === 'week' || t.endsWith('T00:00:00.000Z')) return t.slice(0, 10);
  return t.slice(0, 16).replace('T', ' ');
}

/** One group in the "results by group" layout. */
export interface GroupRow {
  key: string | null;
  name: string;
  cases: number;
  parts: { key: string; label: string; token: string; n: number; width: number }[];
  /** "7 of 58", with the share when there are enough cases. */
  text: string;
}

export function groupRows(display: RuleDisplay, r: RuleResult): GroupRow[] {
  const outcomes = visibleOutcomes(display);
  const lead = outcomes[0];
  return r.groups
    .filter((g) => zero(g.cases) > 0)
    .map((g) => {
      const cases = zero(g.cases);
      const n = lead ? zero(g.outcomes[lead.key]) : cases;
      return {
        key: g.key,
        name: g.key ?? 'Not set',
        cases,
        parts: outcomes
          .map((o) => {
            const count = zero(g.outcomes[o.key]);
            return { ...o, n: count, width: (count / cases) * 100 };
          })
          .filter((p) => p.n > 0),
        text:
          `${NUM.format(n)} of ${NUM.format(cases)}` +
          (cases >= MIN_FOR_SHARE ? ` · ${shareText(n, cases)}` : ''),
      };
    });
}

/** One group in the "before and after" layout. */
export interface ChangeRow {
  key: string | null;
  name: string;
  cases: number;
  length: string;
  change: number | null;
  changeText: string;
  /** The bar from the middle line, in percent of half the width. */
  bar: number;
  below: string;
}

export function changeRows(r: RuleResult): ChangeRow[] {
  const groups = r.groups.filter((g) => zero(g.cases) > 0);
  // The scale follows the groups with enough cases, so one odd sale does not flatten the rest.
  const steady = groups.filter((g) => zero(g.cases) >= 5);
  const top = Math.max(
    0.01,
    ...(steady.length ? steady : groups).map((g) => Math.abs(zero(g.impact?.medianPct))),
  );
  return groups.map((g) => {
    const change = num(g.impact?.medianPct);
    const known = zero(g.impact?.count);
    return {
      key: g.key,
      name: g.key ?? 'Not set',
      cases: zero(g.cases),
      length: lengthText(g.medianMs),
      change,
      changeText: changeText(change),
      bar: change === null ? 0 : Math.min(100, (Math.abs(change) / top) * 100),
      below: known ? belowText(zero(g.impact?.below), known) : '—',
    };
  });
}

/** How often each outcome happened, over time. */
export function trendChart(display: RuleDisplay, r: RuleResult): ChartData | null {
  if (!r.trend.length) return null;
  const x = Float64Array.from(r.trend, (p) => Date.parse(p.start) / 1000);
  const series = visibleOutcomes(display)
    .map((o) => ({
      label: o.label,
      counts: Float64Array.from(r.trend, (p) => zero(p.outcomes[o.key])),
      colorToken: o.token,
    }))
    .filter((s) => s.counts.some((c) => c > 0));
  return series.length
    ? { x, bucketSeconds: BUCKET_SECONDS[r.trendBucket] ?? 86_400, series }
    : null;
}

/** Whether a rule has a section: `show` can keep it away, always or while nothing is wrong. */
export function isShown(display: RuleDisplay, r: RuleResult): boolean {
  if (display.show === 'never') return false;
  if (display.show !== 'problems') return true;
  return Object.entries(r.total.outcomes).some(
    ([o, n]) => zero(n) > 0 && display.outcomes[o]?.tone === 'bad' && !display.outcomes[o]?.hide,
  );
}

/** The dashboard's filters that a rule can follow, and the names of the ones it cannot. */
export function ruleFilters(
  rule: Rule,
  filters: readonly QueryFilter[],
  entity: { field: string; value: string } | null,
): { apply: QueryFilter[]; ignored: string[] } {
  const all: QueryFilter[] = entity
    ? [...filters, { field: entity.field, op: 'eq', value: entity.value }]
    : [...filters];
  const can = (f: QueryFilter) =>
    rule.filterFields.includes(f.field) && (!f.workflow || f.workflow === rule.workflow);
  return {
    apply: all.filter(can),
    ignored: [...new Set(all.filter((f) => !can(f)).map((f) => f.field))],
  };
}

/** The captured values of a case that are not already in a column. */
export function caseValues(c: RuleCase, rule: Rule): string[] {
  return Object.entries(c.values)
    .filter(([k, v]) => v && k !== rule.display.splitBy && v !== c.group)
    .slice(0, 4)
    .map(([, v]) => v);
}
