// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { TestBed } from '@angular/core/testing';
import type {
  MlAnomalyPointResult,
  MlAttributionDriver,
  MlEntityScoreResult,
  MlForecastStep,
} from '../../data/models/ml';
import { MlAttributionCard } from './ml-attribution-card';
import { MlRiskTable } from './ml-risk-table';
import { MlTimelineInsights } from './ml-timeline-insights';

describe('MlAttributionCard', () => {
  it('renders dimension pills, lift/new badges, and emits pick on click', async () => {
    const drivers: MlAttributionDriver[] = [
      {
        dimensions: { terminal: 'T-10', code: 'E42' },
        combination_size: 2,
        baseline_value: 20,
        current_value: 120,
        delta: 100,
        delta_share: 0.8,
        baseline_share: 0.1,
        current_share: 0.5,
        lift: 6.0,
        share_lift: 5.0,
        is_new: false,
        score: 2.1,
      },
      {
        dimensions: { channel: 'promo' },
        combination_size: 1,
        baseline_value: 0,
        current_value: 25,
        delta: 25,
        delta_share: 0.2,
        baseline_share: 0,
        current_share: 0.1,
        lift: null,
        share_lift: null,
        is_new: true,
        score: 0.4,
      },
    ];

    const fixture = TestBed.createComponent(MlAttributionCard);
    fixture.componentRef.setInput('drivers', drivers);
    const picked: MlAttributionDriver[] = [];
    fixture.componentInstance.pick.subscribe((d) => picked.push(d));
    await fixture.whenStable();

    const el = fixture.nativeElement as HTMLElement;
    const buttons = [...el.querySelectorAll<HTMLButtonElement>('.ml-row')];
    expect(buttons.length).toBe(2);
    expect(buttons[0].textContent).toContain('terminal=T-10');
    expect(buttons[0].textContent).toContain('6.0×');
    expect(buttons[0].textContent).toContain('80% of shift');
    expect(buttons[1].textContent).toContain('new');

    buttons[0].click();
    expect(picked).toEqual([drivers[0]]);
  });
});

describe('MlRiskTable', () => {
  it('sorts entities by score descending, renders reasons, and emits pick', async () => {
    const scores: MlEntityScoreResult[] = [
      {
        entity_id: 'entity-low',
        score: 0.12,
        risk_band: 'low',
        reasons: [{ feature: 'retry_rate', value: 0.01, impact: -0.25 }],
      },
      {
        entity_id: 'entity-high',
        score: 0.87,
        risk_band: 'high',
        reasons: [{ feature: 'retry_rate', value: 0.65, impact: 0.42 }],
      },
    ];

    const fixture = TestBed.createComponent(MlRiskTable);
    fixture.componentRef.setInput('scores', scores);
    const picked: MlEntityScoreResult[] = [];
    fixture.componentInstance.pick.subscribe((s) => picked.push(s));
    await fixture.whenStable();

    const el = fixture.nativeElement as HTMLElement;
    const rows = [...el.querySelectorAll<HTMLButtonElement>('.ml-row')];
    expect(rows.length).toBe(2);
    expect(rows[0].textContent).toContain('entity-high');
    expect(rows[0].textContent).toContain('87%');
    expect(rows[0].textContent).toContain('retry_rate (+42%)');
    expect(rows[1].textContent).toContain('entity-low');
    expect(rows[1].textContent).toContain('retry_rate (-25%)');

    rows[0].click();
    expect(picked).toEqual([scores[1]]);
  });
});

describe('MlTimelineInsights', () => {
  it('renders seasonal anomaly chips and 7-day forecast summary, emitting anomalyPick', async () => {
    const anomalies: MlAnomalyPointResult[] = [
      {
        ts: '2026-12-10T00:00:00Z',
        value: 50,
        expected: 48,
        lower: 30,
        upper: 66,
        seasonal: 2,
        trend: 46,
        score: 0.4,
        is_anomaly: false,
        direction: 'normal',
        top_features: [],
      },
      {
        ts: '2026-12-11T00:00:00Z',
        value: 420,
        expected: 50,
        lower: 30,
        upper: 70,
        seasonal: 2,
        trend: 48,
        score: 9.2,
        is_anomaly: true,
        direction: 'high',
        top_features: [],
      },
    ];
    const forecast: MlForecastStep[] = [
      { ts: '2026-12-12T00:00:00Z', p10: 40, p50: 50, p90: 60 },
      { ts: '2026-12-13T00:00:00Z', p10: 45, p50: 55, p90: 65 },
    ];

    const fixture = TestBed.createComponent(MlTimelineInsights);
    fixture.componentRef.setInput('anomalies', anomalies);
    fixture.componentRef.setInput('forecast', forecast);
    const picked: string[] = [];
    fixture.componentInstance.anomalyPick.subscribe((ts) => picked.push(ts));
    await fixture.whenStable();

    const el = fixture.nativeElement as HTMLElement;
    const chip = el.querySelector<HTMLButtonElement>('.ml-chip');
    expect(chip?.textContent).toContain('2026-12-11 ↑ 420');
    expect(el.textContent).toContain('Forecast (2026-12-12 – 2026-12-13)');
    expect(el.textContent).toContain('105 events');

    chip?.click();
    expect(picked).toEqual(['2026-12-11T00:00:00Z']);
  });
});
