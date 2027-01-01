// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import {
  checkMessages,
  getConversation,
  getMessageFile,
  getMessagesSummary,
  listConversations,
  markConversationDone,
  openConversation,
  writeMessage,
} from '../messages-api/generated/functions';
import { MessagesApi } from '../messages-api/messages-api';
import type {
  Conversation,
  ConversationDetail,
  ConversationFilter,
  GuestMessage,
  MessagesSummary,
} from './models/messages';
import type { Page } from './pages';
import { httpStatus, problemText, tooMuch } from './problem';

/** The guests' conversations of the signed-in user (fbmcp-messages). */
@Injectable({ providedIn: 'root' })
export class MessagesRepository {
  private readonly api = inject(MessagesApi);

  /** Whether guests' messages arrive here. */
  get available(): boolean {
    return this.api.configured;
  }

  summary(): Promise<MessagesSummary> {
    return this.api.invoke(getMessagesSummary, {});
  }

  /** Those of the latest messages first. */
  list(filter: ConversationFilter, page: number, pageSize: number): Promise<Page<Conversation>> {
    return this.api.invoke(listConversations, { ...filter, page, pageSize });
  }

  /** One conversation with its newest messages. */
  read(id: string, count: number): Promise<ConversationDetail> {
    return this.api.invoke(getConversation, { id, count });
  }

  /** The user looks at it. The service also asks the platform whether anything is new in it. */
  opened(id: string): Promise<void> {
    return this.api.invoke(openConversation, { id });
  }

  /** The guest's last message needs no answer. */
  done(id: string): Promise<void> {
    return this.api.invoke(markConversationDone, { id });
  }

  /** Sends the text to the guest. The same `messageId` again sends nothing twice. */
  write(id: string, messageId: string, text: string): Promise<GuestMessage> {
    return this.api.invoke(writeMessage, { id, body: { id: messageId, text } });
  }

  /** Asks the platforms for anything new. It arrives a little later. */
  check(): Promise<void> {
    return this.api.invoke(checkMessages, {});
  }

  file(id: string, messageId: string, number: number): Promise<Blob> {
    return this.api.invoke(getMessageFile, { id, messageId, number });
  }
}

/** Why a call to fbmcp-messages failed, for the user. */
export function messagesProblem(e: unknown, fallback: string): string {
  const status = httpStatus(e);
  const body = (e as { error?: unknown } | null)?.error;
  const wait = tooMuch(e);
  if (wait) return wait;
  if (status === 409 && typeof body === 'string' && body) return body;
  if (status === 400) return problemText(e);
  if (status === 401) return 'Your session ended. Sign in again.';
  if (status === 404) return 'It is no longer here.';
  if (status === 0) return 'The messages service cannot be reached.';
  if (status === 503) return 'The booking platforms cannot be reached now. Try again in a minute.';
  return `${fallback} (HTTP ${status})`;
}
