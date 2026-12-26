// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import {
  buildAlertsCurl,
  buildMonitoringStatusCurl,
  buildQueryCurl,
} from './headless-snippets';

describe('headless-snippets', () => {
  it('builds alerts curl with active filters', () => {
    const cmd = buildAlertsCurl('https://api.example.com/', {
      workspace: 'payments',
      state: 'firing',
      severity: 'critical',
      q: 'timeout',
    });
    expect(cmd).toContain(
      'https://api.example.com/api/v1/alerts?workspace=payments&state=firing&severity=critical&q=timeout',
    );
    expect(cmd).toContain('Authorization: Bearer $ACCESS_TOKEN');
  });

  it('builds monitoring status curl for a workspace', () => {
    const cmd = buildMonitoringStatusCurl('https://api.example.com', 'payments ops');
    expect(cmd).toContain('https://api.example.com/api/v1/monitoring/payments%20ops/status');
  });

  it('builds query POST curl with JSON payload', () => {
    const cmd = buildQueryCurl('https://api.example.com', {
      workflows: ['pos-errors'],
      from: '2026-12-25T00:00:00Z',
      to: '2026-12-26T00:00:00Z',
    });
    expect(cmd).toContain('-X POST "https://api.example.com/api/v1/query"');
    expect(cmd).toContain('"workflows": [\n    "pos-errors"\n  ]');
  });
});
