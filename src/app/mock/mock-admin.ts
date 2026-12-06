// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type {
  AuditChainDto,
  AuditEntryDto,
  CreatedCredentialDto,
  CredentialDto,
  PortalActionDto,
} from '../api/generated/models';

/*
 * What the admin screens show in demo mode: who changed what, each agent's signed audit trail and
 * its credentials. Times are relative to "now", so the demo always looks recent.
 */

const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString();

const USERS = ['ops.maria', 'ops.nikos', 'admin.eleni'];
const ACTIONS: { action: string; targetType: string; targetId: () => string }[] = [
  { action: 'dashboard.update', targetType: 'dashboard', targetId: () => 'Operations' },
  { action: 'workflow.config', targetType: 'workflow', targetId: () => 'atm-errors' },
  { action: 'workflow.thresholds', targetType: 'workflow', targetId: () => 'printer-faults' },
  { action: 'agent.disable', targetType: 'agent', targetId: () => 'agent-6' },
  { action: 'work.create', targetType: 'work', targetId: () => 'atm-errors' },
  { action: 'credential.create', targetType: 'agent', targetId: () => 'agent-2' },
];

const activity: PortalActionDto[] = Array.from({ length: 64 }, (_, i) => {
  const a = ACTIONS[(i * 5) % ACTIONS.length];
  const user = USERS[i % USERS.length];
  return {
    id: `act-${String(64 - i).padStart(4, '0')}`,
    time: iso(Date.now() - (i + 1) * 47 * 60_000),
    userId: user,
    userName: user,
    action: a.action,
    targetType: a.targetType,
    targetId: a.targetId(),
    data: i % 3 === 0 ? { note: 'changed in the portal' } : null,
  };
});

export interface PageOf<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

export function paged<T>(all: T[], page = 1, pageSize = 25): PageOf<T> {
  const p = Math.max(1, page);
  const size = Math.min(200, Math.max(1, pageSize));
  return { items: all.slice((p - 1) * size, p * size), page: p, pageSize: size, total: all.length };
}

export function listActivity(
  targetType?: string,
  targetId?: string,
  page?: number,
  pageSize?: number,
): PageOf<PortalActionDto> {
  return paged(
    activity.filter(
      (a) => (!targetType || a.targetType === targetType) && (!targetId || a.targetId === targetId),
    ),
    page,
    pageSize,
  );
}

/** agent-4 (offline) has a broken chain, the demo's reason to open the page. */
const chains = new Map<string, AuditChainDto>(
  ['agent-1', 'agent-2', 'agent-3', 'agent-4', 'agent-5'].map((id, i) => [
    id,
    {
      agentId: id,
      lastHash: `sha256:${(0xa1b2c3 + i * 977).toString(16)}…`,
      updatedAt: iso(Date.now() - (i === 3 ? 7200_000 : 60_000 * (i + 1))),
      verifiedThroughSeq: i === 3 ? 38 : 120 + i,
      brokenAt: i === 3 ? iso(Date.now() - 3 * DAY) : null,
      brokenAtSeq: i === 3 ? 39 : null,
      brokenReason: i === 3 ? 'Hash does not match the previous entry' : null,
    } as AuditChainDto,
  ]),
);

export function listChains(): AuditChainDto[] {
  return [...chains.values()];
}

export function resolveChain(agentId: string): boolean {
  const c = chains.get(agentId);
  if (!c) return false;
  chains.set(agentId, {
    ...c,
    brokenAt: null,
    brokenAtSeq: null,
    brokenReason: null,
    verifiedThroughSeq: Number(c.verifiedThroughSeq) + 1,
  });
  return true;
}

const ENTRY_TYPES = ['run.started', 'file.parsed', 'config.changed', 'run.finished'];

export function listEntries(
  agentId: string,
  type?: string,
  page?: number,
  pageSize?: number,
): PageOf<AuditEntryDto> | null {
  const chain = chains.get(agentId);
  if (!chain) return null;
  const n = Number(chain.verifiedThroughSeq) + (chain.brokenAtSeq === null ? 0 : 5);
  const all: AuditEntryDto[] = Array.from({ length: n }, (_, i) => {
    const seq = n - i;
    const t = ENTRY_TYPES[seq % ENTRY_TYPES.length];
    return {
      agentId,
      seq,
      time: iso(Date.now() - i * 9 * 60_000),
      type: t,
      actor: t === 'config.changed' ? 'ops.maria' : 'agent',
      runId: t.startsWith('run.') || t === 'file.parsed' ? `run-${Math.floor(seq / 4)}` : null,
      entry: { seq, type: t, hash: `sha256:${(seq * 7919).toString(16)}…` },
    } as AuditEntryDto;
  }).filter((e) => !type || e.type === type);
  return paged(all, page, pageSize);
}

const credentials = new Map<string, CredentialDto[]>();
let credentialCounter = 0;

function seedCredentials(agentId: string): CredentialDto[] {
  let list = credentials.get(agentId);
  if (!list) {
    list = [
      {
        id: `cred-${agentId}-1`,
        agentId,
        name: 'Enrollment token',
        tokenPrefix: 'fbm_a1b2',
        createdAt: iso(Date.now() - 41 * DAY),
        createdBy: 'admin.eleni',
        lastUsedAt: iso(Date.now() - 60_000),
        expiresAt: null,
        revokedAt: null,
      } as CredentialDto,
    ];
    credentials.set(agentId, list);
  }
  return list;
}

export function listCredentials(agentId: string): CredentialDto[] {
  return seedCredentials(agentId);
}

export function createCredential(
  agentId: string,
  name: string,
  expiresAt: string | null,
): CreatedCredentialDto {
  const list = seedCredentials(agentId);
  credentialCounter++;
  const token = `fbm_${Math.random().toString(36).slice(2, 10)}${Math.random().toString(36).slice(2, 26)}`;
  const credential: CredentialDto = {
    id: `cred-${agentId}-${list.length + 1}-${credentialCounter}`,
    agentId,
    name,
    tokenPrefix: token.slice(0, 8),
    createdAt: iso(Date.now()),
    createdBy: 'ops.demo',
    lastUsedAt: null,
    expiresAt,
    revokedAt: null,
  } as CredentialDto;
  list.push(credential);
  return { credential, token } as CreatedCredentialDto;
}

export function revokeCredential(credentialId: string): boolean {
  for (const list of credentials.values()) {
    const c = list.find((x) => x.id === credentialId);
    if (c) {
      c.revokedAt = iso(Date.now());
      return true;
    }
  }
  // Credentials not yet listed (never opened) cannot be revoked in the demo.
  return false;
}
