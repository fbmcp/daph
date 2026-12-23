// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { describe, expect, it } from 'vitest';
import { LicensesDto, ProductLicenseDto } from '../api/generated/models';
import { expiryText, licenseState, licenseWarnings, needsWarning, warningText } from './status';

describe('licenseState', () => {
  it('colors usable, warning and refused states', () => {
    expect(licenseState('Valid')).toEqual({ label: 'Valid', tone: 'ok' });
    expect(licenseState('GracePeriod').tone).toBe('warn');
    expect(licenseState('ExpiringSoon').label).toBe('Expiring soon');
    expect(licenseState('InvalidSignature')).toEqual({ label: 'Bad signature', tone: 'bad' });
    expect(licenseState(null)).toEqual({ label: 'Not reported', tone: 'idle' });
  });

  it('warns only while the product still runs', () => {
    expect(needsWarning('ExpiringSoon')).toBe(true);
    expect(needsWarning('GracePeriod')).toBe(true);
    expect(needsWarning('Expired')).toBe(false);
    expect(needsWarning('Valid')).toBe(false);
  });
});

describe('expiryText', () => {
  it('reads ISO times and UTC seconds, and shows perpetual licenses as Never', () => {
    expect(expiryText('2027-05-03T00:00:00+00:00')).toBe('2027-05-03');
    expect(expiryText(1_777_776_000)).toBe('2026-05-03');
    expect(expiryText('1777776000')).toBe('2026-05-03');
    expect(expiryText(null)).toBe('Never');
    expect(expiryText(0)).toBe('Never');
  });
});

describe('warningText', () => {
  it('says how long is left', () => {
    expect(warningText('fbmcp-c', 'ExpiringSoon', 1)).toBe('The fbmcp-c license expires in 1 day.');
    expect(warningText('daph', 'GracePeriod', '5')).toContain('5 more days');
  });
});

describe('licenseWarnings', () => {
  const product = (state: string, days = 10): ProductLicenseDto => ({
    product: 'fbmcp-c',
    state,
    usable: true,
    inGrace: state === 'GracePeriod',
    expiringSoon: state === 'ExpiringSoon',
    expiresAt: null,
    customer: null,
    licenseId: null,
    reason: '',
    source: 'file',
    daysRemaining: days,
    graceDaysRemaining: 3,
  });
  const server = (state: string, agentStates: (string | null)[]): LicensesDto => ({
    fbmcpC: product(state),
    daph: product('Valid'),
    agents: agentStates.map((s, i) => ({
      agentId: `a${i}`,
      displayName: null,
      online: true,
      disabled: false,
      registeredAt: null,
      licenses: s ? { fbmcpW: { state: 'Valid' }, fbmp: { state: s } } : null,
    })),
  });

  it('is empty when everything is valid or unreported', () => {
    expect(licenseWarnings({ state: 'Valid' }, server('Valid', ['Valid', null]))).toEqual([]);
  });

  it('names expiring products and counts agents that need attention', () => {
    expect(
      licenseWarnings(
        { state: 'GracePeriod', graceDaysRemaining: 3 },
        server('ExpiringSoon', ['GracePeriod', 'Valid', 'Expired']),
      ),
    ).toEqual([
      'The daph license has expired. It keeps working for 3 more days (grace period).',
      'The fbmcp-c license expires in 10 days.',
      '2 agents have a license that needs attention.',
    ]);
  });

  it('counts an agent whose fbmdr license needs attention', () => {
    const s = server('Valid', []);
    s.agents = [
      {
        agentId: 'a0',
        displayName: null,
        online: true,
        disabled: false,
        registeredAt: null,
        licenses: { fbmcpW: { state: 'Valid' }, fbmdr: { state: 'Expired' } },
      },
    ];
    expect(licenseWarnings({ state: 'Valid' }, s)).toEqual([
      '1 agent has a license that needs attention.',
    ]);
  });

  it('does not warn when an agent has no license for the source libraries', () => {
    const agent = (agentId: string, fbma: string) => ({
      agentId,
      displayName: null,
      online: true,
      disabled: false,
      registeredAt: null,
      licenses: { fbmcpW: { state: 'Valid' }, fbma: { state: fbma } },
    });
    const s = server('Valid', []);
    s.agents = [agent('a0', 'Missing')];
    expect(licenseWarnings({ state: 'Valid' }, s)).toEqual([]);
    s.agents = [agent('a0', 'Expired')];
    expect(licenseWarnings({ state: 'Valid' }, s)).toEqual([
      '1 agent has a license that needs attention.',
    ]);
  });

  it('names the portal by its brand name', () => {
    expect(licenseWarnings({ state: 'ExpiringSoon', daysRemaining: 5 }, null, 'Acme Ops')).toEqual([
      'The Acme Ops license expires in 5 days.',
    ]);
  });
});
