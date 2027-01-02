// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { CrudApi } from '../crud-api/crud-api';
import {
  getReviewAgreement,
  getReviewAi,
  getReviewModel,
  listReviewModels,
  removeReviewModel,
  saveReviewAgreement,
  saveReviewAi,
  saveReviewModel,
  testReviewModel,
} from '../crud-api/generated/functions';
import {
  getMessageAgreement,
  getMessageAi,
  getMessageModel,
  listMessageModels,
  removeMessageModel,
  saveMessageAgreement,
  saveMessageAi,
  saveMessageModel,
  testMessageModel,
} from '../messages-api/generated/functions';
import { MessagesApi } from '../messages-api/messages-api';
import type {
  GuestAiAgreement,
  GuestAiChoice,
  GuestAiMode,
  GuestAiModel,
  GuestAiModelChange,
  GuestText,
} from './models/guest-ai';

/** The AI for guests' reviews (fbmcp-crud) and for their messages (fbmcp-messages): the admins' settings, and what each owner agreed to. */
@Injectable({ providedIn: 'root' })
export class GuestAiRepository {
  private readonly crud = inject(CrudApi);
  private readonly messages = inject(MessagesApi);

  choice(kind: GuestText): Promise<GuestAiChoice> {
    return kind === 'reviews'
      ? this.crud.invoke(getReviewAi, {})
      : this.messages.invoke(getMessageAi, {});
  }

  /** @param hosts The servers that the admin saw. The service refuses to switch it on for others. */
  switchTo(kind: GuestText, mode: GuestAiMode, hosts: string[]): Promise<GuestAiChoice> {
    return kind === 'reviews'
      ? this.crud.invoke(saveReviewAi, { body: { mode, hosts } })
      : this.messages.invoke(saveMessageAi, { body: { mode, hosts } });
  }

  /** What the signed-in owner decided. */
  agreement(kind: GuestText): Promise<GuestAiAgreement> {
    return kind === 'reviews'
      ? this.crud.invoke(getReviewAgreement, {})
      : this.messages.invoke(getMessageAgreement, {});
  }

  /** @param hosts The servers that the owner saw. */
  agree(kind: GuestText, agreed: boolean, hosts: string[]): Promise<GuestAiAgreement> {
    return kind === 'reviews'
      ? this.crud.invoke(saveReviewAgreement, { body: { agreed, hosts } })
      : this.messages.invoke(saveMessageAgreement, { body: { agreed, hosts } });
  }

  model(kind: GuestText): Promise<GuestAiModel> {
    return kind === 'reviews'
      ? this.crud.invoke(getReviewModel, {})
      : this.messages.invoke(getMessageModel, {});
  }

  /** When the texts would go to another server than before, the service switches the work off first. */
  saveModel(kind: GuestText, body: GuestAiModelChange): Promise<GuestAiModel> {
    return kind === 'reviews'
      ? this.crud.invoke(saveReviewModel, { body })
      : this.messages.invoke(saveMessageModel, { body });
  }

  /** Switches the work off and forgets what an admin entered, with the key. */
  removeModel(kind: GuestText): Promise<GuestAiModel> {
    return kind === 'reviews'
      ? this.crud.invoke(removeReviewModel, {})
      : this.messages.invoke(removeMessageModel, {});
  }

  /** Asks a made-up question, with settings that are not saved. */
  tryModel(
    kind: GuestText,
    body: GuestAiModelChange,
  ): Promise<{ ok: boolean; message: string | null }> {
    return kind === 'reviews'
      ? this.crud.invoke(testReviewModel, { body })
      : this.messages.invoke(testMessageModel, { body });
  }

  /** The models that a server offers; empty when it does not say. */
  async names(kind: GuestText, body: GuestAiModelChange): Promise<string[]> {
    return (
      await (kind === 'reviews'
        ? this.crud.invoke(listReviewModels, { body })
        : this.messages.invoke(listMessageModels, { body }))
    ).models;
  }
}
