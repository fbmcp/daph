// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { type Dataset, datasetOf, isDated, isRulesOnly, personalFields } from '../core/dataset';
import type { JsonObject, Workflow } from '../data/models/workflows';
import type { Look } from '../look/look';
import { fieldWords } from '../look/words';

/*
 * A rule as the form edits it, and the way to and from a workflow's config. What the form has no field for is kept as it
 * is stored, so a rule written by hand can still get a new question or limit here.
 */

type Json = Record<string, unknown>;

export type RuleKind = 'condition' | 'event';
export type Tone = 'good' | 'bad' | 'neutral';
export type StepOp = 'contains' | 'equals' | 'prefix';
export type Unit = 'm' | 'h' | 'd';

export interface StepDraft {
  /** The field looked at; '' is the whole line. */
  field: string;
  op: StepOp;
  text: string;
}

export interface RuleDraft {
  kind: RuleKind;
  workflow: string;
  /** The rule being edited; null for a new one. */
  name: string | null;
  question: string;
  description: string;
  caseOne: string;
  caseMany: string;
  completedLabel: string;
  completedTone: Tone;
  layout: string;
  show: string;

  // A value past its limits.
  field: string;
  agg: string;
  by: string;
  bucket: string;
  op: 'below' | 'above';
  /** As typed: a percentage where the field or the comparison is one. */
  value: string;
  compareTo: 'fixed' | 'usual' | 'lastYear';
  /** Where a case ends; '' ends it as soon as the value is back over the limit. */
  endValue: string;
  endCompareTo: 'fixed' | 'usual' | 'lastYear';
  minBuckets: string;
  where: Record<string, string>;
  impactField: string;

  // From one event to another.
  start: StepDraft;
  finish: StepDraft;
  /** The steps say more than the form can show, so they stay as they are. */
  keepSteps: boolean;
  within: string;
  withinUnit: Unit;
  follow: string;
  onRestart: string;
  splitBy: string;
  minLength: string;
  minLengthUnit: Unit;
  lateLabel: string;
  lateTone: Tone;
  /** A number compared between the two events; '' for none. */
  change: string;

  // Server-side alerting (optional).
  alertEnabled: boolean;
  alertSeverity: 'critical' | 'warning' | 'info';
  alertForMinutes: string;
  alertRecoveryMinutes: string;
  alertAutoIncident: boolean;
}

const NO_STEP: StepDraft = { field: '', op: 'contains', text: '' };

export function newDraft(kind: RuleKind, workflow: string): RuleDraft {
  return {
    kind,
    workflow,
    name: null,
    question: '',
    description: '',
    caseOne: '',
    caseMany: '',
    completedLabel: '',
    completedTone: 'bad',
    layout: '',
    show: 'always',
    field: '',
    agg: 'avg',
    by: '',
    bucket: 'day',
    op: 'below',
    value: '',
    compareTo: 'fixed',
    endValue: '',
    endCompareTo: 'fixed',
    minBuckets: '1',
    where: {},
    impactField: '',
    start: NO_STEP,
    finish: NO_STEP,
    keepSteps: false,
    within: '',
    withinUnit: 'h',
    follow: 'terminal',
    onRestart: 'ignore',
    splitBy: 'terminal',
    minLength: '',
    minLengthUnit: 'm',
    lateLabel: '',
    lateTone: 'neutral',
    change: '',
    alertEnabled: false,
    alertSeverity: 'warning',
    alertForMinutes: '5',
    alertRecoveryMinutes: '2',
    alertAutoIncident: false,
  };
}

export interface FieldOption {
  id: string;
  label: string;
}

/** What a rule of a workflow can use, from its config: only fields it already reads. */
export interface RuleFields {
  measures: FieldOption[];
  /** Numbers that add up, for what a case cost. */
  amounts: FieldOption[];
  groups: FieldOption[];
  /** Fields an event can be recognised by. */
  events: FieldOption[];
  /** Fields that can tell one thing from another, personal ones included: they are followed, never shown. */
  follow: FieldOption[];
  dataset: Dataset;
}

const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const obj = (v: unknown): Json =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Json) : {};
const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const names = (v: unknown) =>
  list(v)
    .map((e) => str(obj(e)['name']))
    .filter(Boolean);

/** The attributes a config's filters name: some are read and matched without being stored. */
function filtered(node: unknown, out: Set<string>): Set<string> {
  if (Array.isArray(node)) node.forEach((n) => filtered(n, out));
  else if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node)) {
      if (k === 'attribute' && typeof v === 'string') out.add(v);
      else filtered(v, out);
    }
  }
  return out;
}

export function fieldsOf(config: JsonObject): RuleFields {
  const c = config as unknown as Json;
  const dataset = datasetOf({ dataset: (c['dataset'] ?? null) as Workflow['dataset'] });
  const personal = personalFields([dataset]);
  const attributes = list(obj(c['report'])['attributes']).filter(
    (a): a is string => typeof a === 'string',
  );
  const made = new Set([...names(obj(c['categories'])['entries']), ...names(c['derive'])]);
  const stored = [...new Set([...attributes, ...made])].filter((f) => !personal.has(f));
  const option = (id: string): FieldOption => ({ id, label: fieldWords(id, dataset.fieldMeta) });
  const measures = stored.filter((f) => dataset.fields[f] === 'measure');
  const read = [...filtered([c['parse'], c['rules']], new Set(attributes))].filter(
    (f) => !made.has(f),
  );
  const source: FieldOption = { id: '@source', label: dataset.sourceLabel ?? 'Source' };
  return {
    measures: measures.map(option),
    amounts: measures.filter((f) => dataset.fieldMeta[f]?.format !== 'percent').map(option),
    groups: [source, ...stored.filter((f) => dataset.fields[f] === 'dimension').map(option)],
    events: read.filter((f) => !personal.has(f)).map(option),
    follow: [{ id: 'terminal', label: source.label }, ...read.map(option)],
    dataset,
  };
}

/** The workflows a rule of a kind can be added to: a value is watched in stored rows, events in the files read. */
export function canHold(kind: RuleKind, w: Workflow): boolean {
  const ds = datasetOf(w);
  if (kind === 'condition') return isDated(ds);
  return isDated(ds) || isRulesOnly(ds);
}

/** True when a limit is typed as a percentage: a share of the usual value, or a field that is one. */
export function isPercent(d: RuleDraft, compareTo: string, dataset: Dataset | undefined): boolean {
  if (compareTo !== 'fixed') return true;
  return d.agg !== 'count' && dataset?.fieldMeta[d.field]?.format === 'percent';
}

/** True when what is typed is a hundred times what is stored: 40% for 0.4. */
function scaled(d: RuleDraft, compareTo: string, dataset: Dataset | undefined): boolean {
  if (compareTo !== 'fixed') return true;
  return isPercent(d, compareTo, dataset) && dataset?.fieldMeta[d.field]?.unit === 'ratio';
}

const round = (n: number) => Number(n.toPrecision(12));
const typed = (v: unknown, percent: boolean): string => {
  const n = typeof v === 'number' ? v : Number.NaN;
  return Number.isFinite(n) ? String(percent ? round(n * 100) : n) : '';
};
const parsed = (text: string): number | null => {
  const t = text.trim().replace(',', '.');
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

// ---- lengths of time

/** A length for the config, which has no days. */
function span(n: string, unit: Unit): string | undefined {
  const v = parsed(n);
  if (v === null) return undefined;
  return unit === 'd' ? `${round(v * 24)}h` : `${v}${unit}`;
}

function readSpan(text: unknown): { n: string; unit: Unit } | null {
  const m = /^(\d+(?:\.\d+)?)(ms|s|m|h)$/.exec(str(text));
  if (!m) return null;
  const v = Number(m[1]);
  if (m[2] === 'h')
    return v >= 48 && v % 24 === 0 ? { n: `${v / 24}`, unit: 'd' } : { n: m[1], unit: 'h' };
  if (m[2] === 'm') return { n: m[1], unit: 'm' };
  return { n: String(round(v / (m[2] === 's' ? 60 : 60_000))), unit: 'm' };
}

// ---- from the config

const STEP_OPS: readonly StepOp[] = ['contains', 'equals', 'prefix'];

/** A step the form can show: one condition on one field, or on the line. */
function readStep(step: unknown): StepDraft | null {
  const s = obj(step);
  const filter = obj(s['filter']);
  if (str(s['mode']) && s['mode'] !== 'required') return null;
  const ops = Object.keys(filter).filter((k) => k !== 'attribute');
  const op = STEP_OPS.find((o) => o === ops[0]);
  if (ops.length !== 1 || !op || typeof filter[op] !== 'string') return null;
  return { field: str(filter['attribute']), op, text: filter[op] };
}

/** The stored rule of a name and which list it is in. */
export function findRule(config: JsonObject, name: string): { kind: RuleKind; rule: Json } | null {
  const rules = obj((config as unknown as Json)['rules']);
  for (const [kind, key] of KINDS) {
    const rule = list(rules[key])
      .map(obj)
      .find((r) => r['name'] === name);
    if (rule) return { kind, rule };
  }
  return null;
}

const KINDS: readonly [RuleKind, string][] = [
  ['condition', 'conditions'],
  ['event', 'entries'],
];
const tone = (v: unknown, or: Tone): Tone =>
  v === 'good' || v === 'bad' || v === 'neutral' ? v : or;
const base = (v: unknown): RuleDraft['compareTo'] =>
  v === 'usual' || v === 'lastYear' ? v : 'fixed';

export function draftOf(config: JsonObject, workflow: string, name: string): RuleDraft | null {
  const found = findRule(config, name);
  if (!found) return null;
  const { kind, rule: r } = found;
  const dataset = fieldsOf(config).dataset;
  const display = obj(r['display']);
  const outcomes = obj(display['outcomes']);
  const completed = obj(outcomes['completed']);
  const timeout = obj(outcomes['timeout']);
  const impact = obj(display['impact']);
  const alertCfg = obj(r['alert']);
  const alertSev = alertCfg['severity'];
  const d: RuleDraft = {
    ...newDraft(kind, workflow),
    name,
    question: str(display['question']),
    description: str(r['description']),
    caseOne: str(display['caseOne']),
    caseMany: str(display['caseMany']),
    completedLabel: str(completed['label']),
    completedTone: tone(completed['tone'], 'neutral'),
    layout: str(display['layout']),
    show: str(display['show']) || 'always',
    alertEnabled: alertCfg['enabled'] === true,
    alertSeverity:
      alertSev === 'critical' || alertSev === 'warning' || alertSev === 'info'
        ? alertSev
        : 'warning',
    alertForMinutes:
      typeof alertCfg['forDurationSec'] === 'number'
        ? String(Math.max(0, Math.round(alertCfg['forDurationSec'] / 60)))
        : '5',
    alertRecoveryMinutes:
      typeof alertCfg['recoverySec'] === 'number'
        ? String(Math.max(0, Math.round(alertCfg['recoverySec'] / 60)))
        : '2',
    alertAutoIncident: alertCfg['autoIncident'] === true,
  };
  if (kind === 'condition') {
    const start = obj(r['start']);
    const end = obj(r['end']);
    d.field = str(r['field']);
    d.agg = str(r['agg']) || 'avg';
    d.by = str(r['by']);
    d.bucket = str(r['bucket']) || 'day';
    d.op = start['op'] === 'above' ? 'above' : 'below';
    d.compareTo = base(start['compareTo']);
    d.value = typed(start['value'], scaled(d, d.compareTo, dataset));
    d.endCompareTo = r['end'] ? base(end['compareTo']) : d.compareTo;
    d.endValue = r['end'] ? typed(end['value'], scaled(d, d.endCompareTo, dataset)) : '';
    d.minBuckets = String(r['minBuckets'] ?? 1);
    d.where = Object.fromEntries(Object.entries(obj(r['where'])).map(([k, v]) => [k, str(v)]));
    d.impactField = str(impact['field']);
    return d;
  }
  const steps = list(r['steps']);
  const [start, finish] = [readStep(steps[0]), readStep(steps[1])];
  d.keepSteps = steps.length !== 2 || !start || !finish;
  if (!d.keepSteps) {
    d.start = start!;
    d.finish = finish!;
  }
  const by = list(r['by']).map(str);
  d.follow = by.length === 1 ? by[0].replace(/^attrs\./, '') : by.length ? KEPT : 'terminal';
  d.onRestart = str(r['onRestart']) || 'restart';
  const within = readSpan(r['within']);
  if (within) [d.within, d.withinUnit] = [within.n, within.unit];
  const min = readSpan(display['minLength']);
  if (min) [d.minLength, d.minLengthUnit] = [min.n, min.unit];
  d.splitBy = str(display['splitBy']);
  d.lateLabel = str(timeout['label']);
  d.lateTone = tone(timeout['tone'], 'neutral');
  if (impact['kind'] === 'change') {
    const to = list(r['capture'])
      .map(obj)
      .find((x) => (str(x['as']) || str(x['attr'])) === impact['field']);
    d.change = str(to?.['attr']);
  }
  return d;
}

/** Several keys at once, written by hand: the form leaves them as they are. */
export const KEPT = '*';

/** A rule from the question in the Look closer panel: the same value, per the same thing, with the same filters. */
export function draftFromLook(look: Look, dataset: Dataset | undefined): RuleDraft {
  const d = newDraft('condition', look.workflows[0] ?? '');
  const personal = dataset ? personalFields([dataset]) : new Set<string>();
  const usable = (f: string | undefined) =>
    !!f && f !== '@time' && !f.includes(':') && !personal.has(f);
  if (look.metric) d.field = look.metric;
  d.agg = !look.metric
    ? 'count'
    : ['avg', 'sum', 'min', 'max', 'count'].includes(look.agg ?? '')
      ? look.agg!
      : 'avg';
  d.by = [look.dim, look.dim2].find(usable) ?? '';
  for (const f of look.filters)
    if (f.op === 'eq' && f.value && !f.workflow && usable(f.field)) d.where[f.field] = f.value;
  return d;
}

// ---- to the config

/** The first thing that is missing, in words; null when the rule can be saved. */
export function missing(d: RuleDraft): string | null {
  if (!d.workflow) return 'Choose which data the rule is about.';
  if (d.kind === 'condition') {
    if (d.agg !== 'count' && !d.field) return 'Choose the value to watch.';
    const start = parsed(d.value);
    if (start === null) return 'Type the limit as a number.';
    if (d.compareTo !== 'fixed' && start <= 0) return 'The limit must be above 0%.';
    if (d.compareTo === 'usual' && d.bucket === 'month')
      return 'Months cannot be compared with the usual value. Use last year, or a fixed number.';
    if (d.endValue.trim()) {
      const end = parsed(d.endValue);
      if (end === null) return 'Type where it ends as a number.';
      if (d.endCompareTo === d.compareTo && (d.op === 'below' ? end < start : end > start))
        return d.op === 'below'
          ? 'It must end at a value above the one where it starts.'
          : 'It must end at a value below the one where it starts.';
    }
    const min = parsed(d.minBuckets);
    if (min === null || min < 1 || !Number.isInteger(min))
      return 'The shortest length must be a whole number, 1 or more.';
  } else {
    if (!d.keepSteps && !d.start.text.trim()) return 'Say what the line contains when it starts.';
    if (!d.keepSteps && !d.finish.text.trim()) return 'Say what the line contains when it ends.';
    for (const [text, what] of [
      [d.within, 'The time limit'],
      [d.minLength, 'The shortest length'],
    ])
      if (text.trim() && !(parsed(text)! > 0)) return `${what} must be a number above 0.`;
    if (d.layout === 'groups' && !d.splitBy) return 'Results by group need something to group by.';
    if (d.layout === 'change' && !d.change) return 'Before and after needs a number to compare.';
  }
  if (!d.question.trim()) return 'Write the question. It is the title on the dashboard.';
  return null;
}

/** A name for the config from the question. It never changes later, so past results stay with the rule. */
export function ruleName(question: string, taken: readonly string[]): string {
  const words = question
    .toLowerCase()
    .normalize('NFD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^[^a-z]+|-+$/g, '')
    .slice(0, 48)
    .replace(/-+$/, '');
  const stem = words || 'rule';
  let name = stem;
  for (let i = 2; taken.includes(name); i++) name = `${stem}-${i}`;
  return name;
}

/** Sets a value, or takes the key away when there is none. */
function put(o: Json, key: string, value: unknown): void {
  if (value === undefined || value === '' || value === null) delete o[key];
  else o[key] = value;
}

/** The rule as the config holds it. `stored` is the one being edited. */
export function ruleJson(d: RuleDraft, name: string, fields: RuleFields, stored?: Json): Json {
  const r: Json = structuredClone(stored ?? {});
  const display = obj(r['display']);
  const outcomes = obj(display['outcomes']);
  const word = (key: string, label: string, t: Tone) => {
    const next: Json = { ...obj(outcomes[key]), tone: t };
    put(next, 'label', label.trim());
    outcomes[key] = next;
  };
  r['name'] = name;
  put(r, 'description', d.description.trim());
  put(display, 'question', d.question.trim());
  put(display, 'caseOne', d.caseOne.trim());
  put(display, 'caseMany', d.caseMany.trim());
  put(display, 'layout', d.layout);
  put(display, 'show', d.show === 'always' ? undefined : d.show);
  word('completed', d.completedLabel, d.completedTone);

  if (d.kind === 'condition') {
    const percent = (to: string) => scaled(d, to, fields.dataset);
    const limit = (op: string, text: string, to: string) => {
      const v = parsed(text)!;
      return {
        op,
        value: percent(to) ? round(v / 100) : v,
        ...(to === 'fixed' ? {} : { compareTo: to }),
      };
    };
    put(r, 'field', d.agg === 'count' ? undefined : d.field);
    r['agg'] = d.agg;
    put(r, 'by', d.by);
    r['bucket'] = d.bucket;
    if (d.bucket === 'month') delete r['weekdays'];
    put(r, 'where', Object.keys(d.where).length ? { ...d.where } : undefined);
    r['start'] = limit(d.op, d.value, d.compareTo);
    put(
      r,
      'end',
      d.endValue.trim()
        ? limit(d.op === 'below' ? 'above' : 'below', d.endValue, d.endCompareTo)
        : undefined,
    );
    const min = parsed(d.minBuckets) ?? 1;
    put(r, 'minBuckets', min > 1 ? min : undefined);
    if (d.impactField !== str(obj(display['impact'])['field'])) {
      put(display, 'impact', d.impactField ? amount(d.impactField, fields) : undefined);
    }
  } else {
    r['kind'] ??= 'duration';
    const steps = list(r['steps']).map(obj);
    if (!d.keepSteps) {
      r['steps'] = [d.start, d.finish].map((s, i) => ({
        name: str(steps[i]?.['name']) || (i ? 'ended' : 'started'),
        filter: { ...(s.field ? { attribute: s.field } : {}), [s.op]: s.text.trim() },
      }));
    }
    if (d.follow !== KEPT) r['by'] = [d.follow === 'terminal' ? 'terminal' : `attrs.${d.follow}`];
    put(r, 'within', span(d.within, d.withinUnit));
    r['onRestart'] = d.onRestart;
    if (!stored) r['reportOpen'] = true;
    put(display, 'minLength', span(d.minLength, d.minLengthUnit));
    if (d.within.trim()) word('timeout', d.lateLabel, d.lateTone);

    const all = list(r['steps']).map(obj);
    const first = str(all[0]?.['name']);
    const last = str(all.at(-1)?.['name']);
    const capture = list(r['capture']).map(obj);
    const column = (c: Json) => str(c['as']) || str(c['attr']);
    const take = (step: string, attr: string, as: string) => {
      if (!capture.some((c) => column(c) === as)) capture.push({ step, attr, as });
    };
    if (d.splitBy && d.splitBy !== 'terminal') take(first, d.splitBy, d.splitBy);
    put(display, 'splitBy', d.splitBy);
    const impact = obj(display['impact']);
    const before = capture.find((c) => column(c) === impact['field']);
    if (d.change && str(before?.['attr']) !== d.change) {
      take(first, d.change, `first_${d.change}`);
      take(last, d.change, `next_${d.change}`);
      display['impact'] = {
        ...amount(d.change, fields),
        kind: 'change',
        field: `next_${d.change}`,
        from: `first_${d.change}`,
      };
    } else if (!d.change && impact['kind'] === 'change') delete display['impact'];
    put(r, 'capture', capture.length ? capture : undefined);
  }
  display['outcomes'] = outcomes;
  r['display'] = display;
  if (d.alertEnabled) {
    const forMin = Math.max(0, parsed(d.alertForMinutes) ?? 5);
    const recMin = Math.max(0, parsed(d.alertRecoveryMinutes) ?? 2);
    r['alert'] = {
      ...obj(r['alert']),
      enabled: true,
      severity: d.alertSeverity,
      forDurationSec: Math.round(forMin * 60),
      recoverySec: Math.round(recMin * 60),
      autoIncident: d.alertAutoIncident,
    };
  } else {
    delete r['alert'];
  }
  return r;
}

function amount(field: string, fields: RuleFields): Json {
  const meta = fields.dataset.fieldMeta[field];
  return {
    label: fieldWords(field, fields.dataset.fieldMeta),
    field,
    ...(meta?.format === 'currency' && meta.unit ? { unit: meta.unit } : {}),
  };
}

/** The config with the rule of a draft in it, and the rule's name. */
export function withRule(config: JsonObject, d: RuleDraft): { config: JsonObject; name: string } {
  const next = structuredClone(config) as unknown as Json;
  const rules = obj(next['rules']);
  const key = d.kind === 'condition' ? 'conditions' : 'entries';
  const taken = KINDS.flatMap(([, k]) => names(rules[k]));
  const name = d.name ?? ruleName(d.question, taken);
  const all = list(rules[key]).map(obj);
  const at = d.name ? all.findIndex((r) => r['name'] === d.name) : -1;
  if (d.name && at < 0) throw new Error('This rule was deleted meanwhile.');
  const rule = ruleJson(d, name, fieldsOf(config), at >= 0 ? all[at] : undefined);
  if (at >= 0) all[at] = rule;
  else all.push(rule);
  rules[key] = all;
  next['rules'] = rules;
  return { config: next as unknown as JsonObject, name };
}

export function withoutRule(config: JsonObject, name: string): JsonObject {
  const next = structuredClone(config) as unknown as Json;
  const rules = obj(next['rules']);
  for (const [, key] of KINDS) {
    if (!Array.isArray(rules[key])) continue;
    const left = list(rules[key]).filter((r) => obj(r)['name'] !== name);
    if (left.length) rules[key] = left;
    else delete rules[key];
  }
  if (KINDS.some(([, k]) => k in rules)) next['rules'] = rules;
  else delete next['rules'];
  return next as unknown as JsonObject;
}
