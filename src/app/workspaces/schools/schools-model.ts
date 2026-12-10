// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { QueryResponseDto } from '../../api/generated/models';
import type { GridData } from '../../charts/grid-chart';
import { personalFields } from '../../core/dataset';
import { KpiCardItem } from '../shared/kpi-ribbon';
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

  const subjectField = ws.subjectField ?? directory?.dataset.key ?? 'student_id';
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
}): KpiCardItem[] {
  const { roles } = opts;
  const items: KpiCardItem[] = [
    {
      id: 'entities',
      label: `${roles.subjectLabel}s`,
      value: opts.entityCount !== null ? INT.format(opts.entityCount) : '—',
      sub: roles.piiCount
        ? `${roles.piiCount} PII fields masked for viewers`
        : 'Active roster',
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
      tone: opts.avgRisk > 10 ? 'warn' : 'neutral',
      clickable: false,
    });
  }
  if (roles.surveyMeasures.length && opts.avgSurvey !== null) {
    items.push({
      id: 'wellbeing',
      label: `Avg ${roles.surveyMeasures[0]!.label}`,
      value: `${opts.avgSurvey.toFixed(2)}`,
      sub: 'Survey indicator',
      tone: opts.avgSurvey < 3 ? 'warn' : 'ok',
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

/** Shapes a 2D `QueryResponseDto` into `GridData` for `GridChart`, honoring custom `dataset.order`. */
export function buildCohortGrid(
  res: QueryResponseDto | null | undefined,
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

  const rows = orderBy([...rowSet], rowOrder).slice(0, 14);
  const cols = orderBy([...colSet], colOrder).slice(0, 10);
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

  return { rowLabel, colLabel, rows, cols, values, n, overall };
}
