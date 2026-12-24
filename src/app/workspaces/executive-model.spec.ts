// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import type { DashboardPreset } from '../core/dataset';
import type { Agent } from '../data/models/fleet';
import type { PortfolioSummary } from '../data/models/houses';
import type { ReportSummary } from '../data/models/reports';
import type { WorkItem } from '../data/models/runs';
import type { AttentionItem } from '../overview/attention';
import {
  buildExecutiveKpis,
  buildQuickAnswers,
  ExecutiveInput,
  executivePrompts,
  formatFreshness,
  latestAutomaticReport,
} from './executive-model';
import type { WorkspaceSummary } from './home-model';
import type { WorkspaceDef } from './shared/workspace-resolver';

const ws = (slug: string, title: string, preset: DashboardPreset): WorkspaceDef =>
  ({
    slug,
    title,
    preset,
    inferred: false,
    defaultRange: '30d',
    entityLabel: 'Entity',
    sourceLabel: 'Source',
    workflows: [{ dto: { id: `${slug}-wf` }, dataset: {} }],
    ruleSets: [],
  }) as unknown as WorkspaceDef;

const sum = (slug: string, overrides: Partial<WorkspaceSummary> = {}): WorkspaceSummary => ({
  slug,
  figure: 1000,
  figureLabel: 'records stored',
  change: null,
  spark: [],
  okLabel: 'Up to date',
  okTitle: 'Healthy',
  empty: false,
  issues: [],
  ...overrides,
});

const workItem = (status: string, resultStatus: string | null = 'succeeded'): WorkItem =>
  ({ status, resultStatus, cancelRequested: false }) as unknown as WorkItem;

const agent = (id: string, online: boolean, disabled = false): Agent =>
  ({ id, online, disabled }) as unknown as Agent;

const baseInput = (overrides: Partial<ExecutiveInput> = {}): ExecutiveInput => ({
  workspaces: [ws('hotels', 'Grand Hotels', 'hotels')],
  summaries: new Map([['hotels', sum('hotels', { figure: 12400, figureLabel: 'records · 2025' })]]),
  items: [],
  work: [workItem('finished', 'succeeded'), workItem('finished', 'succeeded')],
  agents: [agent('a1', true), agent('a2', true)],
  portfolio: null,
  realEstate: null,
  latestReport: null,
  clockAt: 1_700_000_000,
  now: 1_700_000_240,
  dataIsLagging: false,
  ...overrides,
});

describe('formatFreshness', () => {
  it('formats seconds, minutes, hours, and days', () => {
    const now = 1_000_000;
    expect(formatFreshness(0, now)).toBe('—');
    expect(formatFreshness(now - 40, now)).toBe('Just now');
    expect(formatFreshness(now - 300, now)).toBe('5 min ago');
    expect(formatFreshness(now - 7200, now)).toBe('2 h ago');
    expect(formatFreshness(now - 3 * 86400, now)).toBe('3 days ago');
  });
});

describe('latestAutomaticReport', () => {
  it('picks the newest non-empty automatic report', () => {
    const reports = [
      { id: 'manual', title: 'Manual', updatedAt: '2026-04-10', automatic: null },
      {
        id: 'empty',
        title: 'No data',
        to: '2026-04-09',
        updatedAt: '2026-04-09',
        automatic: { workspace: 'Hotels', cadence: 'daily', noData: true },
      },
      {
        id: 'older',
        title: 'March weekly',
        to: '2026-03-28',
        updatedAt: '2026-03-29',
        automatic: { workspace: 'Hotels', cadence: 'weekly', noData: false },
      },
      {
        id: 'newest',
        title: 'April daily',
        to: '2026-04-08',
        updatedAt: '2026-04-08',
        automatic: { workspace: 'Hotels', cadence: 'daily', noData: false },
      },
    ] as unknown as ReportSummary[];
    expect(latestAutomaticReport(reports)?.id).toBe('newest');
  });
});

describe('buildExecutiveKpis', () => {
  it('builds 4 healthy KPIs for a non-monitoring workspace without monitoring copy', () => {
    const kpis = buildExecutiveKpis(baseInput());
    expect(kpis).toHaveLength(4);
    expect(kpis[0]).toMatchObject({ id: 'health', value: 'Healthy', tone: 'ok' });
    expect(kpis[1]).toMatchObject({ id: 'activity', label: 'Records tracked', value: '12.4k' });
    expect(kpis[2]).toMatchObject({
      id: 'ops',
      value: '100%',
      sub: '2/2 runs ok · 2/2 agents online',
      tone: 'ok',
    });
    expect(kpis[3]).toMatchObject({ id: 'freshness', value: '4 min ago', tone: 'ok' });
  });

  it('aggregates 24h events and sparkline for monitoring workspaces', () => {
    const mon = ws('atm', 'ATM Fleet', 'monitoring');
    const kpis = buildExecutiveKpis(
      baseInput({
        workspaces: [mon],
        summaries: new Map([
          [
            'atm',
            sum('atm', {
              figure: 500,
              spark: [100, 100, 100, 100, 500],
              change: { label: '5.0×', tone: 'up', title: '+400% · usually 100' },
            }),
          ],
        ]),
      }),
    );
    expect(kpis[1]).toMatchObject({
      id: 'activity',
      label: '24h activity',
      value: '500',
      tone: 'warn',
    });
    expect(kpis[1]!.spark).toEqual([100, 100, 100, 100, 500]);
  });

  it('flags failed runs and offline agents in Operations', () => {
    const kpis = buildExecutiveKpis(
      baseInput({
        work: [workItem('finished', 'succeeded'), workItem('finished', 'failed')],
        agents: [agent('a1', true), agent('a2', false)],
      }),
    );
    expect(kpis[2]).toMatchObject({
      id: 'ops',
      value: '50%',
      sub: '1/2 runs ok · 1/2 agents online',
      tone: 'danger',
      link: { path: ['/settings/runs'] },
    });
  });

  it('shows portfolio monthly income when user has houses', () => {
    const re = { ...ws('sales', 'Sales', 'real-estate'), currency: 'EUR' };
    const portfolio = {
      asOf: '2026-04-01',
      houseCount: 2,
      checkInsWeek: 3,
      overdueTasks: 0,
      dueSoonTasks: 1,
      incomeMonth: 4500,
      upcoming: [],
    } as unknown as PortfolioSummary;
    const kpis = buildExecutiveKpis(
      baseInput({
        workspaces: [re],
        summaries: new Map([['sales', sum('sales')]]),
        realEstate: re,
        portfolio,
      }),
    );
    expect(kpis[3]).toMatchObject({
      id: 'portfolio',
      label: 'Monthly income',
      tone: 'ok',
      link: { path: ['/w', 'sales', 'houses'] },
    });
  });
});

describe('buildQuickAnswers', () => {
  it('surfaces top anomaly, biggest mover, pipeline health, and latest briefing', () => {
    const alert: AttentionItem = {
      kind: 'events',
      score: 5,
      short: '5× usual',
      text: 'atm-errors spiked to 500',
      why: '5.0× usual day',
      link: { path: ['/w', 'atm'] },
    };
    const report = {
      id: 'rep-1',
      title: 'Weekly ATM Summary',
      from: '2026-03-23',
      to: '2026-03-29',
      updatedAt: '2026-03-30',
      automatic: { workspace: 'ATM Fleet', cadence: 'weekly', noData: false },
    } as unknown as ReportSummary;

    const answers = buildQuickAnswers(
      baseInput({
        workspaces: [ws('atm', 'ATM Fleet', 'monitoring')],
        summaries: new Map([
          [
            'atm',
            sum('atm', {
              figure: 500,
              change: { label: '5.0×', tone: 'up', title: '+400% · usually 100' },
              issues: [alert],
            }),
          ],
        ]),
        items: [alert],
        latestReport: report,
      }),
    );

    expect(answers.map((a) => a.id)).toEqual(['attention', 'mover', 'pipelines', 'briefing']);
    expect(answers[0]).toMatchObject({
      answer: 'atm-errors spiked to 500',
      tone: 'danger',
      link: { path: ['/w', 'atm'] },
    });
    expect(answers[3]).toMatchObject({
      question: 'Latest briefing',
      answer: 'Weekly ATM Summary',
      link: { path: ['/reports', 'rep-1'] },
    });
  });
});

describe('executivePrompts', () => {
  it('creates preset-aware prompts and appends saved questions without duplicates', () => {
    const prompts = executivePrompts(
      [ws('atm', 'ATM', 'monitoring'), ws('hotels', 'Hotels', 'hotels')],
      ['How did weekend revenue compare?', 'Summarize occupancy, revenue highlights, and standout properties.'],
    );
    expect(prompts[0]).toContain('across all workspaces');
    expect(prompts).toContain('Summarize the last 24 hours of activity and any anomalies.');
    expect(prompts).toContain('How did weekend revenue compare?');
    expect(new Set(prompts).size).toBe(prompts.length);
  });
});
