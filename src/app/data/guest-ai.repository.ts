// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { guestMessages, PORTAL_CONFIG } from '../core/config';
import { CrudApi } from '../crud-api/crud-api';
import { getReviewAi, saveReviewAi } from '../crud-api/generated/functions';
import { getMessageAi, saveMessageAi } from '../messages-api/generated/functions';
import { MessagesApi } from '../messages-api/messages-api';
import type { GuestAiChoice, GuestAiMode, GuestText } from './models/guest-ai';

/** The admins' choice of the AI for guests' reviews (fbmcp-crud) and for their messages (fbmcp-messages). */
@Injectable({ providedIn: 'root' })
export class GuestAiRepository {
  private readonly crud = inject(CrudApi);
  private readonly messages = inject(MessagesApi);

  /** What this installation has. */
  readonly kinds: readonly GuestText[] = guestMessages(inject(PORTAL_CONFIG))
    ? ['reviews', 'messages']
    : ['reviews'];

  read(kind: GuestText): Promise<GuestAiChoice> {
    return kind === 'reviews'
      ? this.crud.invoke(getReviewAi, {})
      : this.messages.invoke(getMessageAi, {});
  }

  save(kind: GuestText, mode: GuestAiMode): Promise<GuestAiChoice> {
    return kind === 'reviews'
      ? this.crud.invoke(saveReviewAi, { body: { mode } })
      : this.messages.invoke(saveMessageAi, { body: { mode } });
  }
}
