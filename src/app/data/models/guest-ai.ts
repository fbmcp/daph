// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The language models that work with what guests write, for the whole installation.

/** What the models read. */
export type GuestText = 'reviews' | 'messages';

export type GuestAiMode = 'off' | 'on';

export interface GuestAiChoice {
  mode: GuestAiMode;
  /** The installation has a model for it. */
  ready: boolean;
  /** The admin who changed it last; null: nobody did. */
  updatedBy: string | null;
  updatedAt: string | null;
}

/** What one owner decided about their own guests' texts. */
export interface GuestAiAgreement {
  /** An admin switched the AI on. Otherwise nothing is sent, and there is nothing to agree to. */
  offered: boolean;
  /** The servers that the texts go to. */
  hosts: string[];
  /** The user agreed to these servers. */
  agreed: boolean;
  /** It counts for all their houses, also those that they own with others. */
  everywhere: boolean;
  /** They agreed once, to other servers or another text, so it no longer counts. */
  outdated: boolean;
  /** Null: they never decided. */
  decidedAt: string | null;
}

/** The models that are asked. The key itself never comes back. */
export interface GuestAiModel {
  /** An admin entered them here. Otherwise they come from the installation's settings. */
  saved: boolean;
  /** Null: there is no model. */
  baseUrl: string | null;
  model: string | null;
  /** The model that writes replies, when it is another one. */
  replyModel: string | null;
  apiKeySet: boolean;
  apiKeyHint: string | null;
  parallel: number;
  thinkingTokens: number;
  limitName: string;
  options: string;
  /** The servers that the texts go to. */
  hosts: string[];
  /** All of them are a part of this installation. */
  ownServers: boolean;
}

/** What an admin enters. A field that is missing keeps its value. */
export interface GuestAiModelChange {
  baseUrl?: string;
  model?: string;
  replyModel?: string;
  apiKey?: string;
  parallel?: number;
  thinkingTokens?: number;
  limitName?: string;
  options?: string;
}
