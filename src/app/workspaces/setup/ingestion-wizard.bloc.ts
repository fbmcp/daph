// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { computed, inject, Injectable, resource } from '@angular/core';
import { Bloc } from '../../core/bloc/bloc';
import type { DashboardPreset } from '../../core/dataset';
import { RequestCache } from '../../data/request-cache';
import { WorkflowsRepository } from '../../data/workflows.repository';
import { PRESET_META, slugifyWorkspace } from '../shared/workspace-resolver';
import { WorkspaceStore } from '../shared/workspace-store';
import {
  ApiPagingKind,
  buildWorkflowConfig,
  DbDriverKind,
  inferSlotsFromColumns,
  IngestionDraft,
  IngestionSourceKind,
  PRESET_ROLES,
} from './preset-blueprints';

export const STEPS = [
  'Dashboard type',
  'Workspace & role',
  'Columns & sample',
  'Preset slots',
  'Save & ingest',
];

type Draft = IngestionDraft;

/** The text and select fields of the form. */
export type WizardField =
  | 'workspaceTitle'
  | 'workflowId'
  | 'description'
  | 'dedupe'
  | 'key'
  | 'sourceLabel'
  | 'currency'
  | 'subjectField'
  | 'sourceKind'
  | 'sourceTerminal'
  | 'scheduleIntervalSec'
  | 'dbDriver'
  | 'dbConnection'
  | 'dbTable'
  | 'dbQuery'
  | 'dbTimeColumn'
  | 'dbCursorColumn'
  | 'apiUrl'
  | 'apiRecords'
  | 'apiAuthEnv'
  | 'apiPagingKind'
  | 'apiPagingParam'
  | 'apiPagingTokenPointer'
  | 'apiTimeField'
  | 'apiCursorField'
  | 'apiIdField'
  | 'extractKind'
  | 'parser'
  | 'linePattern'
  | 'decimal';

export type WizardList = 'measureColumns' | 'personalColumns';

export interface WizardState {
  step: number;
  preset: DashboardPreset;
  workspaceTitle: string;
  workflowId: string;
  description: string;
  role: string;
  shape: Draft['shape'];
  dedupe: boolean;
  /** The key fields as typed, comma-separated. */
  key: string;
  severity: Draft['severity'];
  currency: string;
  sourceLabel: string;
  subjectField: string;
  sourceKind: IngestionSourceKind;
  sourceTerminal: string;
  scheduleIntervalSec: string;
  dbDriver: DbDriverKind;
  dbConnection: string;
  dbTable: string;
  dbQuery: string;
  dbTimeColumn: string;
  dbCursorColumn: string;
  apiUrl: string;
  apiRecords: string;
  apiAuthEnv: string;
  apiPagingKind: ApiPagingKind;
  apiPagingParam: string;
  apiPagingTokenPointer: string;
  apiTimeField: string;
  apiCursorField: string;
  apiIdField: string;
  extractKind: Draft['extractKind'];
  parser: Draft['parser'];
  linePattern: string;
  decimal: Draft['decimal'];
  columnsRaw: string;
  columns: string[];
  measureColumns: string[];
  personalColumns: string[];
  slots: Record<string, string | string[]>;
  saving: boolean;
  saved: boolean;
  saveError: string | null;
}

export type WizardEvent =
  | { type: 'presetPicked'; preset: DashboardPreset }
  | { type: 'rolePicked'; role: string }
  | { type: 'fieldChanged'; field: WizardField; value: string }
  | { type: 'columnsTyped'; raw: string }
  | { type: 'autoMapPressed' }
  | { type: 'listToggled'; list: WizardList; column: string }
  | { type: 'slotsChanged'; slots: Record<string, string | string[]> }
  | { type: 'nextPressed' }
  | { type: 'backPressed' }
  | { type: 'stepPicked'; step: number }
  | { type: 'savePressed' }
  | { type: 'saveSucceeded' }
  | { type: 'saveFailed'; message: string }
  | { type: 'uploadCompleted' };

const INITIAL: WizardState = {
  step: 0,
  preset: 'monitoring',
  workspaceTitle: 'Monitoring',
  workflowId: 'monitoring-errors',
  description: '',
  role: 'errors',
  shape: 'events',
  dedupe: false,
  key: '',
  severity: 'high',
  currency: 'EUR',
  sourceLabel: 'Terminal',
  subjectField: '',
  sourceKind: 'files',
  sourceTerminal: '',
  scheduleIntervalSec: '',
  dbDriver: 'postgres',
  dbConnection: '',
  dbTable: '',
  dbQuery: '',
  dbTimeColumn: '',
  dbCursorColumn: '',
  apiUrl: '',
  apiRecords: '/data',
  apiAuthEnv: '',
  apiPagingKind: 'none',
  apiPagingParam: '',
  apiPagingTokenPointer: '',
  apiTimeField: '',
  apiCursorField: '',
  apiIdField: '',
  extractKind: 'file',
  parser: 'csv',
  linePattern: '',
  decimal: '.',
  columnsRaw: '',
  columns: [],
  measureColumns: [],
  personalColumns: [],
  slots: {},
  saving: false,
  saved: false,
  saveError: null,
};

/** What picking a dashboard type fills in. */
const DEFAULTS: Record<DashboardPreset, Partial<WizardState>> = {
  monitoring: {
    workspaceTitle: 'Monitoring',
    workflowId: 'monitoring-errors',
    extractKind: 'cabWithCab',
    parser: 'pattern',
  },
  schools: {
    workspaceTitle: 'Subjects',
    workflowId: 'school-students',
    subjectField: 'student_id',
    extractKind: 'xlsx',
    parser: 'csv',
  },
  hotels: {
    workspaceTitle: 'Entities',
    workflowId: 'hotel-pnl-monthly',
    subjectField: 'property_id',
    currency: 'EUR',
    extractKind: 'file',
    parser: 'csv',
  },
  'real-estate': {
    workspaceTitle: 'Transactions',
    workflowId: 'real-estate-uk-ppd',
    currency: 'GBP',
    extractKind: 'file',
    parser: 'csv',
  },
  financial: {
    workspaceTitle: 'Series',
    workflowId: 'financial-ohlcv',
    currency: 'USDT',
    extractKind: 'file',
    parser: 'csv',
  },
};

const canLeave = (state: WizardState, step: number) => {
  if (step === 1) return /^[a-z0-9][a-z0-9_-]{1,62}$/.test(state.workflowId.trim());
  // The suite refuses the pattern parser without a line pattern.
  if (step === 2 && state.sourceKind === 'files' && state.parser === 'pattern')
    return state.linePattern.trim().length > 0;
  return true;
};

/** Going back is always possible; going forward needs every step passed on the way to be complete. */
const canReach = (state: WizardState, target: number) => {
  for (let step = state.step; step < target; step++) if (!canLeave(state, step)) return false;
  return true;
};

export function draftOf(s: WizardState): IngestionDraft {
  return {
    workflowId: s.workflowId,
    description: s.description,
    workspaceTitle: s.workspaceTitle,
    preset: s.preset,
    role: s.role,
    shape: s.shape,
    dedupe: s.dedupe,
    key: s.dedupe
      ? s.key
          .split(/[,;]+/)
          .map((k) => k.trim())
          .filter(Boolean)
      : [],
    severity: s.preset === 'monitoring' ? s.severity : undefined,
    currency:
      s.preset === 'hotels' || s.preset === 'financial' || s.preset === 'real-estate'
        ? s.currency
        : undefined,
    sourceLabel: s.sourceLabel,
    subjectField: s.subjectField || undefined,
    subjectLabel: s.sourceLabel || undefined,
    sourceKind: s.sourceKind,
    sourceTerminal: s.sourceTerminal || undefined,
    scheduleIntervalSec: s.scheduleIntervalSec
      ? Number(s.scheduleIntervalSec) || undefined
      : undefined,
    dbDriver: s.dbDriver,
    dbConnection: s.dbConnection || undefined,
    dbTable: s.dbTable || undefined,
    dbQuery: s.dbQuery || undefined,
    dbTimeColumn: s.dbTimeColumn || undefined,
    dbCursorColumn: s.dbCursorColumn || undefined,
    apiUrl: s.apiUrl || undefined,
    apiRecords: s.apiRecords || undefined,
    apiAuthEnv: s.apiAuthEnv || undefined,
    apiPagingKind: s.apiPagingKind,
    apiPagingParam: s.apiPagingParam || undefined,
    apiPagingTokenPointer: s.apiPagingTokenPointer || undefined,
    apiTimeField: s.apiTimeField || undefined,
    apiCursorField: s.apiCursorField || undefined,
    apiIdField: s.apiIdField || undefined,
    extractKind: s.extractKind,
    parser: s.parser,
    linePattern: s.linePattern || undefined,
    decimal: s.parser === 'jsonl' ? '.' : s.decimal,
    columns: s.columns,
    personalColumns: s.personalColumns,
    measureColumns: s.measureColumns,
    slots: s.slots,
  };
}

@Injectable()
export class IngestionWizardBloc extends Bloc<WizardEvent, WizardState> {
  private readonly repo = inject(WorkflowsRepository);
  private readonly cache = inject(RequestCache);
  private readonly shared = inject(WorkspaceStore);

  readonly uploadStatus = resource({ loader: () => this.repo.portalUploadStatus() });
  readonly allWorkflows = this.shared.list;

  readonly roles = computed(() => PRESET_ROLES[this.state().preset]);
  readonly presetMeta = computed(() => PRESET_META[this.state().preset]);
  readonly workspaceSlug = computed(() =>
    slugifyWorkspace(this.state().workspaceTitle || this.state().workflowId),
  );
  readonly previewJson = computed(() =>
    JSON.stringify(buildWorkflowConfig(draftOf(this.state())), null, 2),
  );

  constructor() {
    super(INITIAL);
    this.shared.refresh();
  }

  protected reduce(state: WizardState, event: WizardEvent): WizardState {
    switch (event.type) {
      case 'presetPicked': {
        const first = PRESET_ROLES[event.preset][0]!;
        return {
          ...state,
          preset: event.preset,
          role: first.id,
          shape: first.defaultShape,
          dedupe: first.defaultDedupe,
          key: '',
          severity: first.defaultSeverity,
          sourceLabel: PRESET_META[event.preset].defaultEntityLabel,
          ...DEFAULTS[event.preset],
        };
      }
      case 'rolePicked': {
        const role = PRESET_ROLES[state.preset].find((r) => r.id === event.role);
        return {
          ...state,
          role: event.role,
          ...(role
            ? {
                shape: role.defaultShape,
                dedupe: role.defaultDedupe,
                severity: role.defaultSeverity,
              }
            : {}),
        };
      }
      case 'fieldChanged':
        return event.field === 'dedupe'
          ? { ...state, dedupe: event.value === 'true' }
          : { ...state, [event.field]: event.value };
      case 'columnsTyped': {
        const columns = event.raw
          .split(/[,\n\t;]+/)
          .map((s) => s.trim())
          .filter(Boolean);
        return {
          ...state,
          columnsRaw: event.raw,
          columns,
          slots: inferSlotsFromColumns(state.preset, columns),
        };
      }
      case 'autoMapPressed':
        return { ...state, slots: inferSlotsFromColumns(state.preset, state.columns) };
      case 'listToggled': {
        const list = state[event.list];
        const next = list.includes(event.column)
          ? list.filter((c) => c !== event.column)
          : [...list, event.column];
        return { ...state, [event.list]: next };
      }
      case 'slotsChanged':
        return { ...state, slots: event.slots };
      case 'nextPressed': {
        const map = state.step === 2 && !Object.keys(state.slots).length && state.columns.length;
        return {
          ...state,
          slots: map ? inferSlotsFromColumns(state.preset, state.columns) : state.slots,
          step: Math.min(STEPS.length - 1, state.step + 1),
        };
      }
      case 'backPressed':
        return { ...state, step: Math.max(0, state.step - 1) };
      case 'stepPicked':
        return canReach(state, event.step) ? { ...state, step: event.step } : state;
      case 'savePressed':
        return { ...state, saving: true, saveError: null };
      case 'saveSucceeded':
        return { ...state, saving: false, saved: true };
      case 'saveFailed':
        return { ...state, saving: false, saveError: event.message };
      case 'uploadCompleted':
        return state;
    }
  }

  canReach(step: number): boolean {
    return canReach(this.state(), step);
  }

  canAdvanceFrom(step: number): boolean {
    return canLeave(this.state(), step);
  }

  protected override handle(event: WizardEvent, state: WizardState): void {
    if (event.type === 'savePressed') void this.save(state);
    else if (event.type === 'uploadCompleted') this.cache.invalidate();
  }

  private async save(state: WizardState): Promise<void> {
    try {
      const config = buildWorkflowConfig(draftOf(state));
      await this.repo.storeConfig(state.workflowId.trim(), config, null);
      this.add({ type: 'saveSucceeded' });
      this.cache.invalidate();
    } catch (e) {
      const message =
        e instanceof HttpErrorResponse
          ? (e.error?.detail ?? e.error?.title ?? e.message)
          : String(e);
      this.add({
        type: 'saveFailed',
        message: message || 'Could not save workflow configuration.',
      });
    }
  }
}
