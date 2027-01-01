// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

// What guests write on the booking platforms, as fbmcp-messages gives it. The rest of the app knows only these names.

export type {
  ConversationBooking,
  ConversationDetail,
  ConversationDto as Conversation,
  DraftDto as Draft,
  DraftWarning,
  MessageDto as GuestMessage,
  MessageInquiry,
  MessagesSummary,
} from '../../messages-api/generated/models';

/** Which conversations are listed. */
export interface ConversationFilter {
  /** Only those that wait for the owner's answer. */
  waiting?: boolean;
  /** Only those about one stay. */
  bookingId?: string;
}
