// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import type { AuditChainDto, CredentialDto } from '../api/generated/models';
import {
  actionLabel,
  chainState,
  credentialState,
  pageCount,
  sortChains,
  validAgentId,
} from './admin-model';

const chain = (agentId: string, brokenAtSeq: number | null): AuditChainDto =>
  ({ agentId, brokenAtSeq, verifiedThroughSeq: 10 }) as AuditChainDto;

describe('actionLabel', () => {
  it('reads like words', () => {
    expect(actionLabel('dashboard.update')).toBe('Dashboard update');
    expect(actionLabel('work_create')).toBe('Work create');
  });
});

describe('chainState / sortChains', () => {
  it('tells broken from verified', () => {
    expect(chainState(chain('a', null)).tone).toBe('ok');
    expect(chainState(chain('a', 7))).toEqual({ label: 'Broken at entry 7', tone: 'bad' });
  });
  it('puts broken chains first', () => {
    const sorted = sortChains([chain('a', null), chain('c', 3), chain('b', null)]);
    expect(sorted.map((c) => c.agentId)).toEqual(['c', 'a', 'b']);
  });
});

describe('credentialState', () => {
  const base = { revokedAt: null, expiresAt: null } as CredentialDto;
  it('is active, revoked or expired', () => {
    expect(credentialState(base)).toBe('active');
    expect(credentialState({ ...base, revokedAt: '2026-01-01T00:00:00Z' })).toBe('revoked');
    expect(
      credentialState({ ...base, expiresAt: '2026-01-01T00:00:00Z' }, Date.parse('2026-02-01')),
    ).toBe('expired');
    expect(
      credentialState({ ...base, expiresAt: '2026-03-01T00:00:00Z' }, Date.parse('2026-02-01')),
    ).toBe('active');
  });
});

describe('pageCount / validAgentId', () => {
  it('counts pages', () => {
    expect(pageCount(0, 25)).toBe(1);
    expect(pageCount('51', '25')).toBe(3);
  });
  it('checks agent ids', () => {
    expect(validAgentId('agent-7')).toBe(true);
    expect(validAgentId('Agent 7')).toBe(false);
    expect(validAgentId('-x')).toBe(false);
  });
});
