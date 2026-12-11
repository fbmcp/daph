// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// The installation's instructions for the assistant and the ratings of its answers, as fbmcp-c keeps them.

/** The verticals the assistant has a prompt for, in the order Settings > AI prompts lists them. */
export const ASSISTANT_PRESETS = [
  'monitoring',
  'schools',
  'hotels',
  'financial',
  'real-estate',
  'general',
] as const;
export type AssistantPreset = (typeof ASSISTANT_PRESETS)[number];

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
