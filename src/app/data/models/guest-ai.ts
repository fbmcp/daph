// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// Whether language models work with what guests write, for the whole installation.

/** What the models read. */
export type GuestText = 'reviews' | 'messages';

export type GuestAiMode = 'off' | 'local';

export interface GuestAiChoice {
  mode: GuestAiMode;
  /** The installation has a model for it. */
  ready: boolean;
  /** The admin who changed it last; null: nobody did. */
  updatedBy: string | null;
  updatedAt: string | null;
}
