// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The portal's own fleet types. Repositories answer in these, so the compiler checks the backends' shapes against them
// there: a change shows up as a type error in data/ and not as a surprise in a view.

import type { JsonNode, JsonObject } from './workflows';

export interface Agent {
  createdAt: string;
  disabled: boolean;
  displayName: string | null;
  fbmcpVersion: string | null;
  host: string | null;
  id: string;
  lastSeenAt: string | null;
  licenses?: null | JsonObject;
  maxConcurrentRuns: number | string | null;
  native: null | JsonObject;
  online: boolean;
  registeredAt: string | null;
  workflows: Array<string>;
}

export interface AgentLicenseRow {
  agentId: string;
  disabled: boolean;
  displayName: string | null;
  licenses: null | AgentLicenses;
  online: boolean;
  registeredAt: string | null;
}

export interface AgentLicenses {
  fbmcpW?: null | ModuleLicense;
  fbmdr?: null | ModuleLicense;
  fbme?: null | ModuleLicense;
  fbmp?: null | ModuleLicense;
  /** For API sources only; null when the agent does not have the library. */
  fbma?: null | ModuleLicense;
  /** For database sources only; null when the agent does not have the library. */
  fbmq?: null | ModuleLicense;
}

export interface AuditChain {
  agentId: string;
  brokenAt: string | null;
  brokenAtSeq: number | string | null;
  brokenReason: string | null;
  lastHash: string;
  updatedAt: string;
  verifiedThroughSeq: number | string;
}

export interface AuditEntry {
  actor: string | null;
  agentId: string;
  entry: JsonObject;
  runId: string | null;
  seq: number | string;
  time: string;
  type: string;
}

export interface AuditEntryPage {
  items: Array<AuditEntry>;
  page: number | string;
  pageSize: number | string;
  total: number | string;
}

export interface ConfigChange {
  from: null | JsonNode;
  path: string;
  to: null | JsonNode;
}

export interface Credential {
  agentId: string;
  createdAt: string;
  createdBy: string;
  expiresAt: string | null;
  id: string;
  lastUsedAt: string | null;
  name: string;
  revokedAt: string | null;
  tokenPrefix: string;
}

export interface Licenses {
  agents: Array<AgentLicenseRow>;
  daph: ProductLicense;
  fbmcpC: ProductLicense;
}

export interface ModuleLicense {
  customer?: string | null;
  expiresAt?: number | string | null;
  expiringSoon?: boolean;
  inGrace?: boolean;
  licenseId?: string | null;
  product?: string | null;
  state?: string | null;
  usable?: boolean;
}

export interface PortalAction {
  action: string;
  data: null | JsonObject;
  id: number | string;
  targetId: string;
  targetType: string;
  time: string;
  userId: string;
  userName: string;
}

export interface PortalActionPage {
  items: Array<PortalAction>;
  page: number | string;
  pageSize: number | string;
  total: number | string;
}

export interface ProductLicense {
  customer: string | null;
  daysRemaining: number | string | null;
  expiresAt: string | null;
  expiringSoon: boolean;
  graceDaysRemaining: number | string | null;
  inGrace: boolean;
  licenseId: string | null;
  product: string;
  reason: string;
  source: string;
  state: string;
  usable: boolean;
}

export interface UsageActionStat {
  count: number | string;
  name: string;
  target: string;
  users: number | string;
}

export interface UsageDayStat {
  day: string;
  seconds: number | string;
  users: number | string;
}

export interface UsageEventInput {
  kind: string;
  name: string | null;
  page: string;
  seconds: number | string | null;
  section: string | null;
  target: string | null;
  time: string;
}

export interface UsagePageStat {
  page: string;
  seconds: number | string;
  section: string;
  users: number | string;
  views: number | string;
}

export interface UsageReport {
  actions: Array<UsageActionStat>;
  activeUsers: number | string;
  days: Array<UsageDayStat>;
  from: string;
  pages: Array<UsagePageStat>;
  recentSessions: Array<UsageSessionStat>;
  sessions: number | string;
  to: string;
  totalSeconds: number | string;
  users: Array<UsageUserStat>;
}

export interface UsageSessionStat {
  actions: number | string;
  end: string;
  pages: number | string;
  seconds: number | string;
  sessionId: string;
  start: string;
}

export interface UsageUserStat {
  actions: number | string;
  lastSeen: string;
  seconds: number | string;
  sessions: number | string;
  topPage: string | null;
  userId: string;
  userName: string;
}
