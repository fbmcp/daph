// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { PORTAL_CONFIG, parseConfig } from '../core/config';
import { DataClock } from '../core/data-clock';
import { Me } from '../core/me';
import { IncidentsApi } from '../incidents-api/incidents-api';
import * as incFn from '../incidents-api/generated/functions';
import type {
  IncidentConfig,
  IncidentDetail,
  IncidentListItem,
  IncidentSummary,
} from '../data/models/incidents';
import { AnalyticsRepository } from '../data/analytics.repository';
import { IncidentsRepository } from '../data/incidents.repository';
import { RecordsRepository } from '../data/records.repository';
import { RulesRepository } from '../data/rules.repository';
import { UsersRepository } from '../data/users.repository';
import { LookCloser } from '../look/look-closer';
import { wordsOf } from '../core/words';
import { settingsGroups } from '../settings/settings-menu';
import type { WorkspaceDef } from '../workspaces/shared/workspace-resolver';
import { IncidentCreateDialog } from './incident-create-dialog';
import { IncidentDetail as IncidentDetailComponent } from './incident-detail';
import { IncidentsList } from './incidents-list';
import {
  buildDeepLinkQuery,
  buildScopeEvidence,
  defaultSeverityMap,
  defaultStatusMap,
  evidenceKey,
  formatDuration,
  parseDeepLinkQuery,
  relativeAge,
  resolveEvidenceScope,
  summaryKpis,
  validateIncidentDraft,
} from './incidents-model';

const WORKSPACE: WorkspaceDef = {
  slug: 'ops',
  title: 'Operations',
  preset: 'monitoring',
  inferred: false,
  defaultRange: '7d',
  entityLabel: 'Terminal',
  sourceLabel: 'File',
  workflows: [],
  ruleSets: [],
};

const SUMMARY: IncidentSummary = {
  openCount: 3,
  criticalCount: 1,
  highCount: 1,
  unassignedCount: 2,
  mttaMinutes: 14,
  mttrMinutes: 135,
  activeByEntity: [],
  urgent: [],
};

const CONFIG_BRIDGED: IncidentConfig = {
  enabled: true,
  mode: 'bridged',
  workspaceSlug: 'ops',
  defaultBridgeId: 'br-1',
  defaultBridgeName: 'Jira Cloud',
  defaultBridgeProvider: 'jira',
};

const LIST_ITEM: IncidentListItem = {
  id: 'inc-1',
  key: 'INC-42',
  workspaceSlug: 'ops',
  title: 'Spike on ATM-104',
  severity: 'critical',
  status: 'open',
  assigneeName: 'Alex',
  primaryEntity: 'ATM-104',
  tags: ['atm'],
  external: {
    bridgeId: 'br-1',
    provider: 'jira',
    externalId: '10042',
    externalKey: 'OPS-412',
    externalUrl: 'https://jira.example/browse/OPS-412',
    syncState: 'synced',
    lastSyncedAt: '2026-12-24T12:00:00Z',
  },
  createdAt: '2026-12-24T11:30:00Z',
  updatedAt: '2026-12-24T12:00:00Z',
};

const DETAIL: IncidentDetail = {
  id: 'inc-1',
  key: 'INC-42',
  workspaceSlug: 'ops',
  title: 'Spike on ATM-104',
  description: '4.8x usual events on ATM-104',
  severity: 'critical',
  status: 'investigating',
  assigneeUserId: 'u-1',
  assigneeName: 'Alex',
  reporterName: 'Ioannis',
  tags: ['atm'],
  version: 2,
  external: LIST_ITEM.external,
  evidence: [
    {
      id: 'ev-1',
      kind: 'terminal',
      entity: 'ATM-104',
      summary: '4.8x usual events on ATM-104',
      deepLinkQuery: '?entity=ATM-104&range=24h',
      createdAt: '2026-12-24T11:30:00Z',
    },
  ],
  timeline: [
    {
      id: 'tl-1',
      kind: 'comment',
      authorName: 'Jira User',
      source: 'jira',
      body: 'Investigating from Jira side.',
      createdAt: '2026-12-24T11:45:00Z',
    },
  ],
  createdAt: '2026-12-24T11:30:00Z',
  updatedAt: '2026-12-24T12:00:00Z',
};

describe('incidents-model', () => {
  it('formats durations and relative ages', () => {
    expect(formatDuration(null)).toBe('—');
    expect(formatDuration(45)).toBe('45m');
    expect(formatDuration(135)).toBe('2h 15m');
    expect(formatDuration(1500)).toBe('1d 1h');
    expect(relativeAge('2026-12-24T11:30:00Z', Date.parse('2026-12-24T12:00:00Z'))).toBe('30m ago');
  });

  it('builds KPI cards from summary', () => {
    const kpis = summaryKpis(SUMMARY);
    expect(kpis.map((k) => k.id)).toEqual(['open', 'urgent', 'unassigned', 'mtta', 'mttr']);
    expect(kpis[0].value).toBe('3');
    expect(kpis[1].tone).toBe('danger');
    expect(kpis[3].value).toBe('14m');
    expect(kpis[4].value).toBe('2h 15m');
  });

  it('parses monitoring deep link queries and validates drafts', () => {
    expect(parseDeepLinkQuery('?entity=ATM-104&range=24h')).toEqual({
      entity: 'ATM-104',
      range: '24h',
    });
    expect(validateIncidentDraft('   ')).not.toBeNull();
    expect(validateIncidentDraft('ATM-104 outage')).toBeNull();
  });

  it('provides sensible default Jira mappings', () => {
    expect(defaultStatusMap('jira')['open']).toBe('To Do');
    expect(defaultSeverityMap('jira')['critical']).toBe('Highest');
  });
});

describe('opt-in configuration and settings gating', () => {
  it('treats incidentsUrl as opt-in and strips trailing slashes', () => {
    expect(parseConfig({}).incidentsUrl).toBe('');
    expect(parseConfig({ incidentsUrl: 'https://crud.example/monitoring/' }).incidentsUrl).toBe(
      'https://crud.example/monitoring',
    );
  });

  it('shows Incident management in Settings only when incidents is configured and user is admin', () => {
    const hidden = settingsGroups(
      {
        sandbox: false,
        admin: true,
        ai: false,
        incidents: false,
        operator: true,
        ownHouses: false,
      },
      wordsOf(false),
    );
    expect(hidden.flatMap((g) => g.links).some((l) => l.path === 'incidents')).toBe(false);

    const nonAdmin = settingsGroups(
      {
        sandbox: false,
        admin: false,
        ai: false,
        incidents: true,
        operator: true,
        ownHouses: false,
      },
      wordsOf(false),
    );
    expect(nonAdmin.flatMap((g) => g.links).some((l) => l.path === 'incidents')).toBe(false);

    const shown = settingsGroups(
      { sandbox: false, admin: true, ai: false, incidents: true, operator: true, ownHouses: false },
      wordsOf(false),
    );
    expect(shown.flatMap((g) => g.links).some((l) => l.path === 'incidents')).toBe(true);
  });
});

describe('Incidents UI components', () => {
  function setupApiMock() {
    const invoke = vi.fn(async (fn: unknown) => {
      if (fn === incFn.getIncidentSummary) return SUMMARY;
      if (fn === incFn.getIncidentConfig) return CONFIG_BRIDGED;
      if (fn === incFn.listIncidents) return [LIST_ITEM];
      if (fn === incFn.getIncident) return DETAIL;
      return null;
    });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: PORTAL_CONFIG,
          useValue: parseConfig({ incidentsUrl: 'https://crud.example/monitoring' }),
        },
        { provide: IncidentsApi, useValue: { configured: true, invoke } },
        { provide: DataClock, useValue: { at: () => 1_798_286_400 } },
        { provide: UsersRepository, useValue: { search: vi.fn(async () => []) } },
        { provide: LookCloser, useValue: { open: vi.fn() } },
        {
          provide: Me,
          useValue: {
            isAdmin: () => true,
            canChangeWorkflows: () => true,
            known: () => true,
            userName: () => 'Ioannis',
          },
        },
      ],
    });
    return { invoke };
  }

  it('renders unified IncidentsList with Jira external key pill', async () => {
    setupApiMock();
    const repo = TestBed.inject(IncidentsRepository);
    expect(repo.available).toBe(true);

    const fixture = TestBed.createComponent(IncidentsList);
    fixture.componentRef.setInput('workspace', WORKSPACE);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('INC-42');
    expect(text).toContain('OPS-412');
    expect(text).toContain('Spike on ATM-104');
    expect(text).toContain('Bridged to Jira Cloud');
  });

  it('renders unified IncidentDetail with Monitoring evidence and inbound Jira comment', async () => {
    setupApiMock();
    const fixture = TestBed.createComponent(IncidentDetailComponent);
    fixture.componentRef.setInput('workspace', WORKSPACE);
    fixture.componentRef.setInput('incidentId', 'inc-1');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('INC-42');
    expect(text).toContain('OPS-412');
    expect(text).toContain('4.8x usual events on ATM-104');
    expect(text).toContain('Open in Analytics');
    expect(text).toContain('via Jira');
    expect(text).toContain('Investigating from Jira side.');
  });

  it('builds and resolves live event scopes for incident evidence', () => {
    const ev = buildScopeEvidence({
      workflowId: 'crashes',
      entity: 'ATM-104',
      range: '24h',
      fromIso: '2026-12-25T12:00:00.000Z',
      toIso: '2026-12-26T12:00:00.000Z',
      text: 'timeout',
      entityLabel: 'Terminal',
      matchCount: 342,
    });
    expect(ev.kind).toBe('terminal');
    expect(ev.entity).toBe('ATM-104');
    expect(ev.workflowId).toBe('crashes');
    expect(ev.summary).toContain('Terminal ATM-104');
    expect(ev.summary).toContain('342 events');
    expect(ev.deepLinkQuery).toContain('entity=ATM-104');
    expect(ev.deepLinkQuery).toContain('q=timeout');

    const scope = resolveEvidenceScope(ev, ['fallback'], 1_798_286_400);
    expect(scope.workflow).toBe('crashes');
    expect(scope.entity).toBe('ATM-104');
    expect(scope.text).toBe('timeout');
    expect(scope.fromSec).toBe(Math.floor(Date.parse('2026-12-25T12:00:00.000Z') / 1000));
    expect(scope.toSec).toBe(Math.ceil(Date.parse('2026-12-26T12:00:00.000Z') / 1000));
    expect(evidenceKey(ev)).toBe(evidenceKey({ ...ev }));
    expect(buildDeepLinkQuery({ entity: 'ATM-104', workflows: ['crashes'] })).toBe(
      '?wf=crashes&entity=ATM-104',
    );
  });

  it('auto-opens EventScopePicker in IncidentCreateDialog for empty drafts and warns on overlapping entity incidents', async () => {
    const summaryWithActive: IncidentSummary = {
      ...SUMMARY,
      activeByEntity: [
        {
          entity: 'ATM-104',
          incidentId: 'inc-1',
          key: 'INC-42',
          severity: 'critical',
          status: 'open',
        },
      ],
    };
    const invoke = vi.fn(async (fn: unknown) => {
      if (fn === incFn.getIncidentSummary) return summaryWithActive;
      if (fn === incFn.getIncidentConfig) return CONFIG_BRIDGED;
      return null;
    });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        {
          provide: PORTAL_CONFIG,
          useValue: parseConfig({ incidentsUrl: 'https://crud.example/monitoring' }),
        },
        { provide: IncidentsApi, useValue: { configured: true, invoke } },
        { provide: DataClock, useValue: { at: () => 1_798_286_400 } },
        { provide: UsersRepository, useValue: { search: vi.fn(async () => []) } },
        {
          provide: AnalyticsRepository,
          useValue: {
            totalsOf: vi.fn(async () => [{ terminal: 'ATM-104', matched: 342 }]),
          },
        },
        {
          provide: RecordsRepository,
          useValue: {
            rows: vi.fn(async () => ({ items: [], total: 342, page: 1, pageSize: 1 })),
          },
        },
        { provide: RulesRepository, useValue: { rules: vi.fn(async () => []) } },
      ],
    });

    const fixture = TestBed.createComponent(IncidentCreateDialog);
    fixture.componentRef.setInput('workspace', WORKSPACE);
    fixture.componentRef.setInput('draft', { workspaceSlug: 'ops' });
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent as string;
    expect(text).toContain('342 matching events');

    // Attach scope for ATM-104 and verify duplicate-incident warning appears.
    const dlg = fixture.componentInstance as unknown as {
      bloc: { add: (e: unknown) => void };
    };
    dlg.bloc.add({
      type: 'evidenceAdded',
      evidence: buildScopeEvidence({ entity: 'ATM-104', range: '24h', matchCount: 342 }),
    });
    fixture.detectChanges();

    const updated = fixture.nativeElement.textContent as string;
    expect(updated).toContain('INC-42');
    expect(updated).toContain('already tracks');
    expect(updated).toContain('ATM-104');
  });

  it('calls deleteIncidentEvidence when unlinking evidence in IncidentDetail', async () => {
    const { invoke } = setupApiMock();
    const fixture = TestBed.createComponent(IncidentDetailComponent);
    fixture.componentRef.setInput('workspace', WORKSPACE);
    fixture.componentRef.setInput('incidentId', 'inc-1');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const unlinkBtn = fixture.nativeElement.querySelector(
      'button[aria-label="Unlink evidence"]',
    ) as HTMLButtonElement | null;
    expect(unlinkBtn).toBeTruthy();
    unlinkBtn!.click();
    await fixture.whenStable();

    expect(invoke).toHaveBeenCalledWith(incFn.deleteIncidentEvidence, {
      id: 'inc-1',
      evidenceId: 'ev-1',
    });
  });
});
