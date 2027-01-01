// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The installation's instructions for the assistant and the ratings of its answers, as fbmcp-c keeps them.

/** The verticals the assistant has a prompt for, in the order Administration > AI prompts lists them. */
export const ASSISTANT_PRESETS = [
  'monitoring',
  'schools',
  'hotels',
  'financial',
  'real-estate',
  'general',
] as const;
export type AssistantPreset = (typeof ASSISTANT_PRESETS)[number];

/** The tokens the assistant may use in a UTC month, all users together, and those used so far. */
export interface AssistantBudget {
  monthlyTokens: number;
  usedTokens: number;
  /** Set aside for answers that are being written. They count too. */
  reservedTokens: number;
  updatedBy: string;
}

/** Sub-domain within the unified real-estate vertical MCP (`fbmcp-mcp-real-estate`). */
export type RealEstateDomain = 'market';

/** One tool exposed by a vertical's dedicated MCP server. */
export interface VerticalToolInfo {
  name: string;
  description: string;
  readOnly: boolean;
  source: 'analytics' | 'crud';
}

/** Capability snapshot for one vertical's dedicated MCP assistant (from fbmcp-assist GET /v1/info). */
export interface VerticalAssistantInfo {
  preset: AssistantPreset;
  title: string;
  mcpConnected: boolean;
  crudEnabled: boolean;
  canWrite: boolean;
  tools: VerticalToolInfo[];
}

export type ActionProposalStatus = 'pending' | 'confirming' | 'applied' | 'cancelled' | 'failed';

/** A mutating CRUD tool call proposed by a vertical assistant, awaiting explicit user confirmation. */
export interface ActionProposal {
  actionId: string;
  vertical: string;
  tool: string;
  summary: string;
  target?: string;
  changes: Record<string, string>;
  destructive: boolean;
  status: ActionProposalStatus;
  result?: ActionResult;
}

/** Outcome returned by fbmcp-assist when confirming or cancelling a proposed CRUD action. */
export interface ActionResult {
  ok: boolean;
  summary: string;
  resourceUrl?: string;
  error?: string;
}

/** One vertical's added instructions. `starters` is null while the shipped starter questions apply. */
export interface AssistantPrompt {
  preset: AssistantPreset;
  instructions: string;
  starters: string[] | null;
  eTag: string;
  /** 0: never saved. */
  version: number;
  updatedBy: string;
  updatedAt: string | null;
}

export interface AssistantFeedback {
  rating: 'up' | 'down';
  preset?: string | null;
  model?: string | null;
  question: string;
  answer?: string;
  comment?: string | null;
}

export interface AssistantFeedbackEntry extends AssistantFeedback {
  id: string;
  createdAt: string;
  userName: string;
}

export interface AssistantFeedbackPage {
  items: AssistantFeedbackEntry[];
  total: number;
  up: number;
  down: number;
}
