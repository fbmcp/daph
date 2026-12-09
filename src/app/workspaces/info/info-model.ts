// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { QueryResponseDto } from '../../api/generated/models';
import type { GridData } from '../../charts/grid-chart';
import { personalFields } from '../../core/dataset';
import { KpiCardItem } from '../shared/kpi-ribbon';
import {
  listSlot,
  stringSlot,
  workflowByRole,
  WorkspaceDef,
  WorkspaceWorkflow,
} from '../shared/workspace-resolver';

export interface InfoRoles {
  directory?: WorkspaceWorkflow;
  assessments?: WorkspaceWorkflow;
  survey?: WorkspaceWorkflow;
  incidents?: WorkspaceWorkflow;
  subjectField: string;
  subjectLabel: string;
  primaryMeasure: string;
  passThreshold: number;
  piiCount: number;
  hierarchy: string[];
  surveyMeasures: string[];
}

export function resolveInfoRoles(ws: WorkspaceDef): InfoRoles {
  const directory = workflowByRole(ws, 'directory') ?? ws.workflows[0];
  const assessments = workflowByRole(ws, 'assessments');
  const survey = workflowByRole(ws, 'survey');
  const incidents = workflowByRole(ws, 'incidents');
  const piiCount = personalFields(ws.workflows.map((w) => w.dataset)).size;

  const subjectField = ws.subjectField ?? directory?.dataset.key ?? 'student_id';
  const subjectLabel = ws.entityLabel || 'Subject';
  const primaryMeasure = stringSlot(assessments, 'primaryMeasure', 'grade') ?? 'grade';
  const rawPass = assessments?.dataset.dashboard?.slots?.['passThreshold'];
  const passThreshold = typeof rawPass === 'number' && Number.isFinite(rawPass) ? rawPass : 10;
  const hierarchy = listSlot(directory, 'hierarchy', ['school', 'classroom']);
  const surveyMeasures = listSlot(survey, 'surveyMeasures', [
    'health',
    'family_relationship',
    'free_time',
    'going_out',
    'workday_alcohol',
    'weekend_alcohol',
  ]);

  return {
    directory,
    assessments,
    survey,
    incidents,
    subjectField,
    subjectLabel,
    primaryMeasure,
    passThreshold,
    piiCount,
    hierarchy,
    surveyMeasures,
  };
}

const INT = new Intl.NumberFormat();

/** Builds the 5 Info Hub KPI cards from aggregate query responses. */
export function buildInfoKpis(opts: {
  roles: InfoRoles;
  entityCount: number | null;
  avgPrimary: number | null;
  avgAbsences: number | null;
  avgHealth: number | null;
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
        : 'Directory roster',
      tone: 'neutral',
      clickable: false,
    },
  ];
  if (roles.assessments) {
    items.push({
      id: 'primary',
      label: `Avg ${roles.primaryMeasure}`,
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
    if (opts.avgAbsences !== null) {
      items.push({
        id: 'absences',
        label: 'Avg absences',
        value: opts.avgAbsences.toFixed(1),
        sub: 'Per assessed record',
        tone: opts.avgAbsences > 10 ? 'warn' : 'neutral',
        clickable: false,
      });
    }
  }
  if (roles.survey) {
    items.push({
      id: 'wellbeing',
      label: 'Avg health score',
      value: opts.avgHealth !== null ? `${opts.avgHealth.toFixed(2)} / 5` : '—',
      sub: 'Self-reported wellbeing',
      tone: opts.avgHealth !== null && opts.avgHealth < 3 ? 'warn' : 'ok',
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
