// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { Api } from '../api/generated/api';
import { getUsage, recordUsage } from '../api/generated/functions';
import type { UsageEventInput } from '../data/models/fleet';
import type { UsageReport } from './models/fleet';

/** How the portal is used. */
@Injectable({ providedIn: 'root' })
export class UsageRepository {
  private readonly api = inject(Api);
  private readonly http = inject(HttpClient);

  /**
   * Reports what was gathered, best effort: a failed call loses the batch and nothing else. `leaving`: the page is
   * going away, so the call must outlive it, which the generated client cannot ask for.
   */
  record(sessionId: string, events: readonly UsageEventInput[], leaving: boolean): void {
    this.http
      .post(this.api.rootUrl + recordUsage.PATH, { sessionId, events }, { keepalive: leaving })
      .subscribe({ error: () => undefined });
  }

  usage(from: Date, to: Date, userId?: string): Promise<UsageReport> {
    return this.api.invoke(getUsage, {
      From: from.toISOString(),
      To: to.toISOString(),
      UserId: userId,
    });
  }
}
