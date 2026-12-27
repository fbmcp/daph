// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ALL_ROWS } from '../../data/pages';
import type { AnalyticsQuery, AnalyticsResult, QueryFilter } from '../../data/query';
import type { GridData } from '../../charts/grid-chart';
import { personalFields } from '../../core/dataset';
import type { FacetRow } from '../../ui/widgets/facet-panel';
import { KpiCardItem } from '../../ui/widgets/kpi-ribbon';
import {
  ResolvedField,
  resolveSemanticField,
  resolveSemanticFieldList,
} from '../shared/schema-introspect';
import { workflowByRole, WorkspaceDef, WorkspaceWorkflow } from '../shared/workspace-resolver';

export interface SchoolsRoles {
  directory?: WorkspaceWorkflow;
  assessments?: WorkspaceWorkflow;
  survey?: WorkspaceWorkflow;
  incidents?: WorkspaceWorkflow;
  subjectField: string;
  subjectLabel: string;
  primaryMeasure: ResolvedField | null;
  riskMeasure: ResolvedField | null;
  passThreshold: number;
  piiCount: number;
  /** Top-level org hierarchy dimensions (e.g. [site, group] or [campus, cohort]). */
  hierarchy: ResolvedField[];
  /** Assessment breakdown dimensions (e.g. [subject, period] or [course, term]). */
  assessmentDims: ResolvedField[];
  /** Cross-workflow or single-workflow 2D cohort axes. */
  cohortAxes: ResolvedField[];
  /** Wellbeing / survey indicator measures (only those present in schema). */
  surveyMeasures: ResolvedField[];
  /** Incident breakdown dimensions (only those present in schema). */
  incidentDims: ResolvedField[];
}

/** What the dashboard flags and how much it reads. */
export interface SchoolsConfig {
  /** An average risk measure above this warns. */
  riskWarn: number;
  /** An average survey answer below this warns. */
  surveyWarn: number;
  /** The pass mark; wins over the workflow's own `passThreshold` slot. */
  passThreshold?: number;
  /** A subject is flagged from this risk value, or from this many incidents. */
  riskFlag: number;
  incidentFlag: number;
  watchLimit: number;
  directoryLimit: number;
  hierarchyLimit: number;
  surveyLimit: number;
}

/** How many values a breakdown reads at first. */
const PANEL_ROWS = 50;

export const DEFAULT_SCHOOLS_CONFIG: SchoolsConfig = {
  riskWarn: 10,
  surveyWarn: 3,
  riskFlag: 15,
  incidentFlag: 3,
  watchLimit: 12,
  directoryLimit: 60,
  hierarchyLimit: 60,
  surveyLimit: 8,
};

/**
 * Resolves all Subjects dashboard semantics purely from `dataset.dashboard.slots` + `dataset.fields`.
 * Works identically whether data was ingested as 1 combined workbook/CSV or 4 linked workbooks.
 */
export function resolveSchoolsRoles(ws: WorkspaceDef): SchoolsRoles {
  const directory = workflowByRole(ws, 'directory') ?? ws.workflows[0];
  const assessments = workflowByRole(ws, 'assessments') ?? ws.workflows[0];
  const survey = workflowByRole(ws, 'survey');
  const incidents = workflowByRole(ws, 'incidents');
  const piiCount = personalFields(ws.workflows.map((w) => w.dataset)).size;

  const subjectField = ws.subjectField ?? directory?.dataset.key[0] ?? 'student_id';
  const subjectLabel =
    ws.workflows.find((w) => w.dataset.subject?.label)?.dataset.subject?.label ?? 'Subject';

  const primaryMeasure = resolveSemanticField(ws, {
    slotKey: 'primaryMeasure',
    preferredRole: 'assessments',
    candidates: ['grade', 'score', 'gpa', 'mark', 'result'],
    roleFilter: 'measure',
    fallbackToAny: true,
  });

  const riskMeasure = resolveSemanticField(ws, {
    slotKey: 'riskMeasure',
    preferredRole: 'assessments',
    candidates: ['absences', 'past_failures', 'missed_days', 'tardies'],
    roleFilter: 'measure',
    exclude: primaryMeasure ? [primaryMeasure.field] : [],
  });

  const rawPass = assessments?.dataset.dashboard?.slots?.['passThreshold'];
  const passThreshold = typeof rawPass === 'number' && Number.isFinite(rawPass) ? rawPass : 10;

  const hierarchy = resolveSemanticFieldList(ws, {
    slotKey: 'hierarchy',
    preferredRole: 'directory',
    candidates: ['school', 'campus', 'classroom', 'homeroom', 'grade_level', 'year_group'],
    roleFilter: 'dimension',
    exclude: [subjectField],
    includeRemaining: false,
    max: 4,
  });

  const assessmentDims = resolveSemanticFieldList(ws, {
    slotKey: 'assessmentDimensions',
    preferredRole: 'assessments',
    candidates: ['subject', 'period', 'course', 'term', 'semester'],
    roleFilter: 'dimension',
    exclude: [subjectField, ...hierarchy.map((h) => h.field)],
    includeRemaining: true,
    max: 4,
  });

  const cohortAxes = resolveSemanticFieldList(ws, {
    slotKey: 'cohortFactors',
    preferredRole: 'assessments',
    candidates: ['study_time', 'mother_education', 'father_education', 'extra_curricular', 'sex'],
    roleFilter: 'dimension',
    exclude: [subjectField],
    includeRemaining: true,
    max: 4,
  });

  const surveyMeasures = resolveSemanticFieldList(ws, {
    slotKey: 'surveyMeasures',
    preferredRole: 'survey',
    candidates: [
      'health',
      'family_relationship',
      'free_time',
      'going_out',
      'workday_alcohol',
      'weekend_alcohol',
    ],
    roleFilter: 'measure',
    exclude: [
      ...(primaryMeasure ? [primaryMeasure.field] : []),
      ...(riskMeasure ? [riskMeasure.field] : []),
    ],
    includeRemaining: !!survey,
    max: 8,
  });

  const incidentDims = incidents
    ? resolveSemanticFieldList(ws, {
        slotKey: 'incidentDimensions',
        preferredRole: 'incidents',
        candidates: ['incident_group', 'severity', 'category', 'location'],
        roleFilter: 'dimension',
        exclude: [subjectField],
        includeRemaining: true,
        max: 4,
      })
    : [];

  return {
    directory,
    assessments,
    survey,
    incidents,
    subjectField,
    subjectLabel,
    primaryMeasure,
    riskMeasure,
    passThreshold,
    piiCount,
    hierarchy,
    assessmentDims,
    cohortAxes,
    surveyMeasures,
    incidentDims,
  };
}

const INT = new Intl.NumberFormat();

/** Builds the Subjects KPI cards dynamically from whatever roles/measures exist. */
export function buildSchoolsKpis(opts: {
  roles: SchoolsRoles;
  entityCount: number | null;
  avgPrimary: number | null;
  avgRisk: number | null;
  avgSurvey: number | null;
  incidentCount: number | null;
  config?: SchoolsConfig;
}): KpiCardItem[] {
  const { roles, config = DEFAULT_SCHOOLS_CONFIG } = opts;
  const items: KpiCardItem[] = [
    {
      id: 'entities',
      label: `${roles.subjectLabel}s`,
      value: opts.entityCount !== null ? INT.format(opts.entityCount) : '—',
      sub: roles.piiCount ? `${roles.piiCount} PII fields masked for viewers` : 'Active roster',
      tone: 'neutral',
      clickable: false,
    },
  ];
  if (roles.primaryMeasure) {
    items.push({
      id: 'primary',
      label: `Avg ${roles.primaryMeasure.label}`,
      value: opts.avgPrimary !== null ? opts.avgPrimary.toFixed(2) : '—',
      sub: `Pass threshold ≥ ${roles.passThreshold}`,
      tone:
        opts.avgPrimary !== null
          ? opts.avgPrimary >= roles.passThreshold
            ? 'ok'
            : 'danger'
          : 'neutral',
      clickable: false,
    });
  }
  if (roles.riskMeasure && opts.avgRisk !== null) {
    items.push({
      id: 'risk',
      label: `Avg ${roles.riskMeasure.label}`,
      value: opts.avgRisk.toFixed(1),
      sub: 'Across records in slice',
      tone: opts.avgRisk > config.riskWarn ? 'warn' : 'neutral',
      clickable: false,
    });
  }
  if (roles.surveyMeasures.length && opts.avgSurvey !== null) {
    items.push({
      id: 'wellbeing',
      label: `Avg ${roles.surveyMeasures[0]!.label}`,
      value: `${opts.avgSurvey.toFixed(2)}`,
      sub: 'Survey indicator',
      tone: opts.avgSurvey < config.surveyWarn ? 'warn' : 'ok',
      clickable: false,
    });
  }
  if (roles.incidents) {
    items.push({
      id: 'incidents',
      label: 'Incidents',
      value: opts.incidentCount !== null ? INT.format(opts.incidentCount) : '—',
      sub: 'Logged safety & welfare events',
      tone: 'neutral',
      clickable: false,
    });
  }
  return items;
}

/** Shapes a 2D query answer into `GridData` for `GridChart`, honoring custom `dataset.order`. */
export function buildCohortGrid(
  res: AnalyticsResult | null | undefined,
  metricKey: string,
  rowLabel: string,
  colLabel: string,
  rowOrder: readonly string[] = [],
  colOrder: readonly string[] = [],
): GridData | null {
  if (!res?.rows.length) return null;

  const rowSet = new Set<string>();
  const colSet = new Set<string>();
  const cellMap = new Map<string, { v: number | null; n: number }>();

  for (const r of res.rows) {
    const rk = r.keys[0] ?? '(empty)';
    const ck = r.keys[1] ?? '(empty)';
    rowSet.add(rk);
    colSet.add(ck);
    const val = r.values[metricKey];
    cellMap.set(`${rk}\0${ck}`, {
      v: val !== null && val !== undefined && Number.isFinite(Number(val)) ? Number(val) : null,
      n: Number(r.count ?? 0),
    });
  }

  const orderBy = (items: string[], custom: readonly string[]) => {
    if (!custom.length) return items.sort((a, b) => a.localeCompare(b));
    const rank = new Map(custom.map((v, i) => [v, i]));
    return items.sort((a, b) => {
      const ra = rank.get(a) ?? 999;
      const rb = rank.get(b) ?? 999;
      return ra !== rb ? ra - rb : a.localeCompare(b);
    });
  };

  const allRows = orderBy([...rowSet], rowOrder);
  const allCols = orderBy([...colSet], colOrder);
  const rows = allRows.slice(0, 14);
  const cols = allCols.slice(0, 10);
  const values: (number | null)[][] = rows.map((r) =>
    cols.map((c) => cellMap.get(`${r}\0${c}`)?.v ?? null),
  );
  const n: (number | null)[][] = rows.map((r) =>
    cols.map((c) => cellMap.get(`${r}\0${c}`)?.n ?? null),
  );
  const overallRaw = res.overall?.[metricKey];
  const overall =
    overallRaw !== null && overallRaw !== undefined && Number.isFinite(Number(overallRaw))
      ? Number(overallRaw)
      : null;

  return {
    rowLabel,
    colLabel,
    rows,
    cols,
    values,
    n,
    overall,
    leftOut: allRows.length - rows.length + allCols.length - cols.length,
  };
}

/** The range and the conditions every read shares. */
export interface SchoolsScope {
  from?: string;
  to?: string;
  filters: QueryFilter[];
}

export type WatchMode = 'primary' | 'risk' | 'incidents';

const NUM = new Intl.NumberFormat();

/** The URL's filters, with its entity as a condition on the top hierarchy level. */
export function activeFilters(
  roles: SchoolsRoles,
  url: { entity?: string; filters: readonly QueryFilter[] },
): QueryFilter[] {
  const base = [...url.filters];
  const top = roles.hierarchy[0];
  if (url.entity && top) {
    base.unshift({
      field: top.field,
      op: 'eq',
      value: url.entity,
      workflow: top.workflow.dto.id,
    });
  }
  return base;
}

export function hierarchyValuesQuery(dim: ResolvedField | undefined): AnalyticsQuery | null {
  if (!dim) return null;
  return {
    workflow: dim.workflow.dto.id,
    groupBy: [{ field: dim.field }],
    metrics: [{ agg: 'count', alias: 'n' }],
    pageSize: ALL_ROWS,
  };
}

/** The number of rows of one workflow in the scope. */
export function countQuery(
  workflow: string | undefined,
  scope: SchoolsScope,
): AnalyticsQuery | null {
  return workflow ? { workflow, ...scope, metrics: [{ agg: 'count', alias: 'n' }] } : null;
}

export function assessmentQuery(roles: SchoolsRoles, scope: SchoolsScope): AnalyticsQuery | null {
  const { primaryMeasure: pm, riskMeasure: rm } = roles;
  const workflow = pm?.workflow.dto.id ?? rm?.workflow.dto.id;
  if (!workflow) return null;
  const metrics: AnalyticsQuery['metrics'] = [];
  if (pm?.workflow.dto.id === workflow) {
    metrics.push({ agg: 'avg', field: pm.field, alias: 'avg_pm' });
  }
  if (rm?.workflow.dto.id === workflow) {
    metrics.push({ agg: 'avg', field: rm.field, alias: 'avg_rm' });
  }
  return metrics.length ? { workflow, ...scope, metrics } : null;
}

export function surveyQuery(
  roles: SchoolsRoles,
  scope: SchoolsScope,
  config: SchoolsConfig,
): AnalyticsQuery | null {
  const first = roles.surveyMeasures[0];
  if (!first) return null;
  const workflow = first.workflow.dto.id;
  return {
    workflow,
    ...scope,
    metrics: roles.surveyMeasures
      .filter((m) => m.workflow.dto.id === workflow)
      .slice(0, config.surveyLimit)
      .map((m) => ({ agg: 'avg', field: m.field, alias: m.field })),
  };
}

/** A grouped field, naming its workflow when it is not the queried one. */
function group(dim: ResolvedField, workflow: string) {
  const own = dim.workflow.dto.id;
  return { field: dim.field, ...(own === workflow ? {} : { workflow: own }) };
}

/** The average primary measure (else the row count) by an assessment dimension. */
export function assessmentDimQuery(
  roles: SchoolsRoles,
  scope: SchoolsScope,
  dim: ResolvedField | undefined,
  order: 'byValue' | 'byName',
): AnalyticsQuery | null {
  if (!dim) return null;
  const pm = roles.primaryMeasure;
  const workflow = pm?.workflow.dto.id ?? dim.workflow.dto.id;
  return {
    workflow,
    ...scope,
    groupBy: [group(dim, workflow)],
    metrics: [pm ? { agg: 'avg', field: pm.field, alias: 'v' } : { agg: 'count', alias: 'v' }],
    ...(order === 'byValue' ? { sortBy: 'v', desc: true } : { sortBy: 'group0', desc: false }),
    pageSize: PANEL_ROWS,
  };
}

export function cohortQuery(roles: SchoolsRoles, scope: SchoolsScope): AnalyticsQuery | null {
  const [a1, a2] = roles.cohortAxes;
  if (!a1 || !a2) return null;
  const pm = roles.primaryMeasure;
  const workflow = pm?.workflow.dto.id ?? a1.workflow.dto.id;
  return {
    workflow,
    ...scope,
    groupBy: [group(a1, workflow), group(a2, workflow)],
    metrics: [pm ? { agg: 'avg', field: pm.field, alias: 'v' } : { agg: 'count', alias: 'v' }],
    pageSize: ALL_ROWS,
  };
}

/** Row counts by a dimension of its own workflow, most first or by name. */
export function dimCountQuery(
  scope: SchoolsScope,
  dim: ResolvedField | undefined,
  order: 'byValue' | 'byName',
  limit = PANEL_ROWS,
): AnalyticsQuery | null {
  if (!dim) return null;
  return {
    workflow: dim.workflow.dto.id,
    ...scope,
    groupBy: [{ field: dim.field }],
    metrics: [{ agg: 'count', alias: 'n' }],
    ...(order === 'byValue' ? { sortBy: 'n', desc: true } : { sortBy: 'group0', desc: false }),
    pageSize: limit,
  };
}

export function watchlistQuery(
  roles: SchoolsRoles,
  scope: SchoolsScope,
  mode: WatchMode,
  config: SchoolsConfig,
): AnalyticsQuery | null {
  const base = {
    ...scope,
    groupBy: [{ field: roles.subjectField }],
    sortBy: 'm',
    pageSize: config.watchLimit,
  };
  if (mode === 'incidents' && roles.incidents) {
    const metrics: AnalyticsQuery['metrics'] = [{ agg: 'count', alias: 'm' }];
    return { ...base, workflow: roles.incidents.dto.id, metrics, desc: true };
  }
  if (mode === 'risk' && roles.riskMeasure) {
    const { workflow, field } = roles.riskMeasure;
    const metrics: AnalyticsQuery['metrics'] = [{ agg: 'max', field, alias: 'm' }];
    return { ...base, workflow: workflow.dto.id, metrics, desc: true };
  }
  if (!roles.primaryMeasure) return null;
  const { workflow, field } = roles.primaryMeasure;
  const metrics: AnalyticsQuery['metrics'] = [{ agg: 'avg', field, alias: 'm' }];
  return { ...base, workflow: workflow.dto.id, metrics, desc: false };
}

export function directoryQuery(
  roles: SchoolsRoles,
  scope: SchoolsScope,
  config: SchoolsConfig,
): AnalyticsQuery | null {
  const pm = roles.primaryMeasure;
  const workflow = pm?.workflow.dto.id ?? roles.directory?.dto.id;
  if (!workflow) return null;
  return {
    workflow,
    ...scope,
    groupBy: [{ field: roles.subjectField }],
    metrics: [pm ? { agg: 'avg', field: pm.field, alias: 'avg' } : { agg: 'count', alias: 'n' }],
    sortBy: 'group0',
    desc: false,
    pageSize: config.directoryLimit,
  };
}

export function facetRows(
  res: AnalyticsResult | null | undefined,
  metricKey: string,
  field: string | undefined,
  filters: readonly QueryFilter[],
  fixed = false,
): FacetRow[] {
  if (!field) return [];
  const active = new Set(filters.filter((f) => f.field === field).map((f) => f.value ?? ''));
  const severity = field.toLowerCase().includes('sev');
  return (res?.rows ?? [])
    .filter((r) => !!r.keys[0]?.trim())
    .map((r) => {
      const key = r.keys[0]!;
      const v = r.values[metricKey] ?? r.count ?? 0;
      return {
        key,
        value: v,
        formatted: fixed ? v.toFixed(2) : NUM.format(v),
        active: active.has(key),
        badgeTone:
          severity && key === 'High' ? 'danger' : severity && key === 'Medium' ? 'warn' : 'neutral',
      };
    });
}

export function watchlistRows(
  res: AnalyticsResult | null | undefined,
  mode: WatchMode,
  passThreshold: number,
  config: SchoolsConfig,
) {
  return (res?.rows ?? [])
    .filter((r) => !!r.keys[0])
    .map((r) => {
      const val = r.values['m'] ?? r.count ?? 0;
      return {
        id: r.keys[0]!,
        metricText: mode === 'primary' ? val.toFixed(1) : NUM.format(Math.round(val)),
        flagged:
          (mode === 'primary' && val < passThreshold) ||
          (mode === 'risk' && val >= config.riskFlag) ||
          (mode === 'incidents' && val >= config.incidentFlag),
        count: r.count ?? 0,
      };
    });
}

export function directoryRows(res: AnalyticsResult | null | undefined, search: string) {
  const q = search.trim().toLowerCase();
  return (res?.rows ?? [])
    .filter((r) => !!r.keys[0] && (!q || r.keys[0].toLowerCase().includes(q)))
    .map((r) => ({
      id: r.keys[0]!,
      avgPrimary: r.values['avg'] ?? null,
      count: r.count ?? 0,
    }));
}
