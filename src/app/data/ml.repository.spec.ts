// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { parseConfig, PORTAL_CONFIG } from '../core/config';
import { MlRepository } from './ml.repository';

const testConfig = parseConfig({ apiUrl: 'https://fbmcp-c.test' });

describe('MlRepository', () => {
  let repo: MlRepository;
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: PORTAL_CONFIG, useValue: testConfig },
      ],
    });
    repo = TestBed.inject(MlRepository);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('caches /api/v1/ml/status and degrades cleanly when unreachable', async () => {
    const p1 = repo.status();
    const p2 = repo.status();
    const req = http.expectOne('https://fbmcp-c.test/api/v1/ml/status');
    expect(req.request.method).toBe('GET');
    req.flush({ configured: true, reachable: true, version: '0.1.0' });

    expect(await p1).toEqual({ configured: true, reachable: true, version: '0.1.0' });
    expect(await p2).toEqual({ configured: true, reachable: true, version: '0.1.0' });

    const pForce = repo.status(true);
    http.expectOne('https://fbmcp-c.test/api/v1/ml/status').error(new ProgressEvent('error'));
    expect(await pForce).toEqual({ configured: false, reachable: false, version: null });
  });

  it('posts attribution and scoring requests to fbmcp-c gateway', async () => {
    const attrP = repo.explainAttribution({
      baseline: [{ dimensions: { group: 'A' }, value: 10 }],
      current: [{ dimensions: { group: 'A' }, value: 50 }],
    });
    const attrReq = http.expectOne('https://fbmcp-c.test/api/v1/ml/attribution/explain');
    expect(attrReq.request.method).toBe('POST');
    attrReq.flush({
      status: 'ok',
      reason: null,
      baseline_total: 10,
      current_total: 50,
      total_delta: 40,
      relative_change: 4,
      drivers: [],
    });
    expect((await attrP).total_delta).toBe(40);

    const scoreP = repo.scoreModel(
      'hotels.booking-cancel',
      { rows: [{ entity_id: 'bk-1', features: { lead_days: 90 } }] },
      2,
    );
    const scoreReq = http.expectOne(
      'https://fbmcp-c.test/api/v1/ml/models/hotels.booking-cancel/score?version=2',
    );
    expect(scoreReq.request.method).toBe('POST');
    scoreReq.flush({
      status: 'ok',
      model_id: 'hotels.booking-cancel',
      version: 2,
      schema_warnings: [],
      scores: [],
    });
    expect((await scoreP).version).toBe(2);
  });
});
