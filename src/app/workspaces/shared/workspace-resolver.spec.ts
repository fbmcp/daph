// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import type { WorkflowDto } from '../../api/generated/models';
import {
  resolveWorkspaces,
  ruleWorkflowIds,
  slugifyWorkspace,
  stringSlot,
  workflowByRole,
} from './workspace-resolver';

function wf(id: string, dataset: Record<string, unknown>): WorkflowDto {
  return {
    id,
    description: null,
    latestRevision: 1,
    updatedAt: '2026-12-01T00:00:00Z',
    dataset,
  } as unknown as WorkflowDto;
}

describe('workspace-resolver', () => {
  it('slugifies workspace names cleanly', () => {
    expect(slugifyWorkspace('Monitoring')).toBe('monitoring');
    expect(slugifyWorkspace('Subjects')).toBe('subjects');
    expect(slugifyWorkspace('  Entity Management  ')).toBe('entity-management');
  });

  it('groups workflows by dashboard.title and preserves explicit presets', () => {
    const list = resolveWorkspaces([
      wf('monitoring-warnings', {
        group: 'Monitoring',
        shape: 'events',
        mode: 'append',
        source: { label: 'Terminal' },
        dashboard: {
          preset: 'monitoring',
          title: 'Monitoring',
          role: 'warnings',
          severity: 'low',
        },
      }),
      wf('monitoring-crashes', {
        group: 'Monitoring',
        shape: 'events',
        mode: 'append',
        source: { label: 'Terminal' },
        dashboard: {
          preset: 'monitoring',
          title: 'Monitoring',
          role: 'crashes',
          severity: 'critical',
        },
      }),
      wf('entity-monthly', {
        group: 'Entities',
        shape: 'measurements',
        mode: 'snapshot',
        subject: { field: 'entity_id', label: 'Entity' },
        dashboard: {
          preset: 'hotels',
          title: 'Entities',
          role: 'pnl',
          currency: 'EUR',
          slots: { entity: 'entity_id' },
        },
      }),
      wf('entity-records', {
        group: 'Entities',
        shape: 'events',
        mode: 'snapshot',
        subject: { field: 'entity_id', label: 'Entity' },
        dashboard: {
          preset: 'hotels',
          title: 'Entities',
          role: 'transactions',
          currency: 'EUR',
        },
      }),
      wf('series-klines', {
        group: 'Series',
        shape: 'measurements',
        mode: 'snapshot',
        source: { label: 'Symbol' },
        dashboard: {
          preset: 'financial',
          title: 'Series',
          role: 'ohlcv',
          currency: 'USDT',
        },
      }),
      wf('real-estate-uk-ppd', {
        group: 'Transactions',
        shape: 'events',
        mode: 'snapshot',
        dashboard: {
          preset: 'real-estate',
          title: 'Transactions',
          role: 'sales',
          currency: 'GBP',
        },
      }),
      wf('subject-directory', {
        group: 'Subjects',
        shape: 'records',
        mode: 'snapshot',
        subject: { field: 'subject_id', label: 'Subject' },
        dashboard: { preset: 'schools', title: 'Subjects', role: 'directory' },
      }),
    ]);

    expect(list.map((w) => w.preset)).toEqual([
      'monitoring',
      'hotels',
      'financial',
      'real-estate',
      'schools',
    ]);

    const monitoring = list[0]!;
    expect(monitoring.slug).toBe('monitoring');
    expect(monitoring.inferred).toBe(false);
    // Critical crashes sorted ahead of low warnings
    expect(monitoring.workflows.map((w) => w.dto.id)).toEqual([
      'monitoring-crashes',
      'monitoring-warnings',
    ]);

    const entity = list[1]!;
    expect(entity.currency).toBe('EUR');
    expect(entity.entityLabel).toBe('Entity');
    expect(workflowByRole(entity, 'pnl')?.dto.id).toBe('entity-monthly');
    expect(stringSlot(workflowByRole(entity, 'pnl'), 'entity')).toBe('entity_id');
  });

  it('names the source after the file when a subject field is the entity', () => {
    const list = resolveWorkspaces([
      wf('grades', {
        source: { label: 'Workbook' },
        subject: { field: 'student_id', label: 'Student' },
        dashboard: { preset: 'schools', title: 'School' },
      }),
      wf('klines', {
        source: { label: 'Symbol' },
        dashboard: { preset: 'financial', title: 'Finance' },
      }),
    ]);
    const bySubject = list.find((w) => w.title === 'School');
    const bySource = list.find((w) => w.title === 'Finance');
    expect(bySubject).toMatchObject({
      title: 'School',
      entityLabel: 'Student',
      sourceLabel: 'Workbook',
    });
    expect(bySource).toMatchObject({
      title: 'Finance',
      entityLabel: 'Symbol',
      sourceLabel: 'Symbol',
    });
  });

  it('keeps workflows with the same dashboard.title together whatever their dataset.group', () => {
    const list = resolveWorkspaces([
      wf('group-one', {
        group: 'One',
        shape: 'events',
        dashboard: { preset: 'monitoring', title: 'Terminal Operations', role: 'errors' },
      }),
      wf('group-two', {
        group: 'Two',
        shape: 'events',
        dashboard: { preset: 'monitoring', title: 'Terminal Operations', role: 'warnings' },
      }),
      wf('no-title', {
        group: 'Two',
        shape: 'events',
      }),
    ]);

    expect(list.map((w) => w.title)).toEqual(['no-title', 'Terminal Operations']);
    const ops = list.find((w) => w.title === 'Terminal Operations')!;
    expect(ops.workflows.map((w) => w.dto.id)).toEqual(['group-one', 'group-two']);
  });

  it('infers sensible fallback presets for legacy workflows without dataset.dashboard', () => {
    const list = resolveWorkspaces([
      wf('legacy-klines', {
        shape: 'measurements',
        fields: { open: 'measure', high: 'measure', low: 'measure', close: 'measure' },
      }),
      wf('legacy-subject', {
        shape: 'records',
        subject: { field: 'subject_id', label: 'Subject' },
      }),
    ]);

    expect(list.find((w) => w.workflows[0]!.dto.id === 'legacy-klines')?.preset).toBe('financial');
    expect(list.find((w) => w.workflows[0]!.dto.id === 'legacy-klines')?.inferred).toBe(true);
    expect(list.find((w) => w.workflows[0]!.dto.id === 'legacy-subject')?.preset).toBe('schools');
  });

  it('keeps a rules-only workflow out of the workflows and lists it as a rule set', () => {
    const list = resolveWorkspaces([
      wf('reboots', {
        shape: 'events',
        mode: 'append',
        dashboard: { preset: 'monitoring', title: 'Terminal Overview', role: 'reboots' },
      }),
      wf('terminal-modes', {
        shape: 'events',
        mode: 'append',
        dashboard: { preset: 'monitoring', title: 'Terminal Overview', role: 'rules' },
      }),
    ]);
    expect(list).toHaveLength(1);
    expect(list[0]!.workflows.map((w) => w.dto.id)).toEqual(['reboots']);
    expect(list[0]!.ruleSets.map((w) => w.dto.id)).toEqual(['terminal-modes']);
    expect(ruleWorkflowIds(list[0]!)).toEqual(['reboots', 'terminal-modes']);
  });

  it('makes no workspace out of rules-only workflows alone', () => {
    const list = resolveWorkspaces([
      wf('terminal-modes', {
        dashboard: { preset: 'monitoring', title: 'Lonely', role: 'rules' },
      }),
    ]);
    expect(list).toEqual([]);
  });
});
