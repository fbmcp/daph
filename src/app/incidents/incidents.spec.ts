// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { describe, expect, it, vi } from 'vitest';
import { PORTAL_CONFIG, parseConfig } from '../core/config';
import { Me } from '../core/me';
import { IncidentsApi } from '../incidents-api/incidents-api';
import * as incFn from '../incidents-api/generated/functions';
import type {
  IncidentConfig,
  IncidentDetail,
  IncidentListItem,
  IncidentSummary,
} from '../data/models/incidents';
import { IncidentsRepository } from '../data/incidents.repository';
import { UsersRepository } from '../data/users.repository';
import { LookCloser } from '../look/look-closer';
import { wordsOf } from '../core/words';
import { settingsGroups } from '../settings/settings-menu';
import type { WorkspaceDef } from '../workspaces/shared/workspace-resolver';
import { IncidentDetail as IncidentDetailComponent } from './incident-detail';
import { IncidentsList } from './incidents-list';
import {
  defaultSeverityMap,
  defaultStatusMap,
  formatDuration,
  parseDeepLinkQuery,
  relativeAge,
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
});
