// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import type { AuditChainDto, CredentialDto } from '../api/generated/models';

/** "dashboard.update" as people read it: "Dashboard update". */
export function actionLabel(action: string): string {
  const text = action.replace(/[._-]+/g, ' ').trim();
  return text ? text[0].toUpperCase() + text.slice(1) : action;
}

/** A signed audit chain is intact, or broken at an entry that needs a person's decision. */
export function chainState(c: AuditChainDto): { label: string; tone: 'ok' | 'bad' } {
  return c.brokenAtSeq !== null && c.brokenAtSeq !== undefined
    ? { label: `Broken at entry ${c.brokenAtSeq}`, tone: 'bad' }
    : { label: `Verified to entry ${c.verifiedThroughSeq}`, tone: 'ok' };
}

/** Broken chains first, then by agent, so what needs a look is on top. */
export function sortChains(chains: readonly AuditChainDto[]): AuditChainDto[] {
  const broken = (c: AuditChainDto) =>
    c.brokenAtSeq !== null && c.brokenAtSeq !== undefined ? 0 : 1;
  return [...chains].sort((a, b) => broken(a) - broken(b) || a.agentId.localeCompare(b.agentId));
}

export type CredentialState = 'active' | 'revoked' | 'expired';

export function credentialState(c: CredentialDto, now = Date.now()): CredentialState {
  if (c.revokedAt) return 'revoked';
  if (c.expiresAt && Date.parse(c.expiresAt) <= now) return 'expired';
  return 'active';
}

/** Number of pages for `total` items, at least 1. */
export function pageCount(total: number | string, pageSize: number | string): number {
  const size = Number(pageSize) || 1;
  return Math.max(1, Math.ceil(Number(total) / size));
}

/** An agent id fbmcp-c accepts: lowercase letters, digits and dashes, starting with a letter or digit. */
export function validAgentId(id: string): boolean {
  return /^[a-z0-9][a-z0-9-]{1,40}$/.test(id);
}
