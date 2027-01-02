// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// What guests wrote about a user’s houses, and the replies.

/** 'keeps-coming-up': 3 complaints or more. 'goes-well': 3 or more praise it, and they are 8 in 10. */
export type ReviewLabel = 'none' | 'goes-well' | 'goes-wrong' | 'keeps-coming-up';

/** 'sent': the platform has it but does not show it yet. */
export type ReplyState = 'none' | 'ready' | 'sending' | 'sent' | 'posted' | 'discarded';

export interface ReviewTopic {
  topic: string;
  good: boolean;
  /** The guest's words; null when the owner added the subject. */
  quote: string | null;
}

export interface ReviewReply {
  state: ReplyState;
  /** While it is not posted. */
  text: string | null;
  /** Null while it is not translated, and when it is in English. */
  english: string | null;
  /** The owner wrote or changed it. */
  edited: boolean;
  /** The guest changed the review after that. */
  outdated: boolean;
  /** Why it could not be posted. */
  error: string | null;
  at: string | null;
  /** The platform still takes a reply. */
  canPost: boolean;
}

export interface Review {
  id: string;
  houseId: string;
  houseName: string;
  checkIn: string | null;
  checkOut: string | null;
  platform: string;
  guestName: string | null;
  /** Null when the guest gave only a score, or the review is hidden. */
  text: string | null;
  english: string | null;
  language: string | null;
  /** Out of 10. */
  score: number | null;
  /** Hidden until the owner has reviewed the guest too. */
  hidden: boolean;
  writtenAt: string;
  /** Its subjects were looked for. */
  sorted: boolean;
  urgent: boolean;
  topics: ReviewTopic[];
  reply: ReviewReply;
}

export interface ReviewTopicCount {
  /** Null: of all houses together, which has no label. */
  houseId: string | null;
  houseName: string | null;
  topic: string;
  praise: number;
  complaints: number;
  label: ReviewLabel;
  hasTask: boolean;
}

/** The last 12 months, without the hidden reviews. */
export interface ReviewSummary {
  /** This portal reads reviews. */
  available: boolean;
  count: number;
  /** With a text, but not sorted yet: the figures will still change. */
  unsorted: number;
  /** The month's AI limit is used up: nothing is sorted or suggested until the next. */
  limitReached: boolean;
  urgent: number;
  repliesReady: number;
  platforms: { platform: string; count: number; score: number | null }[];
  /** The most complaints first. */
  topics: ReviewTopicCount[];
  /** What keeps coming up, house by house. */
  problems: ReviewTopicCount[];
}

export interface ReviewFilter {
  houseId?: string;
  topic?: string;
  good?: boolean;
  urgent?: boolean;
  replyReady?: boolean;
}
