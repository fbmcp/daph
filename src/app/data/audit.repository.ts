// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { Api } from '../api/generated/api';
import { listAuditChains, listAuditEntries, resolveAuditChain } from '../api/generated/functions';
import type { AuditChain, AuditEntryPage } from './models/fleet';

/** The agents' audit chains. */
@Injectable({ providedIn: 'root' })
export class AuditRepository {
  private readonly api = inject(Api);

  chains(): Promise<AuditChain[]> {
    return this.api.invoke(listAuditChains);
  }

  entries(agentId: string, page: number, pageSize: number, type?: string): Promise<AuditEntryPage> {
    return this.api.invoke(listAuditEntries, {
      agentId,
      Type: type,
      Page: page,
      PageSize: pageSize,
    });
  }

  async resolve(agentId: string): Promise<void> {
    await this.api.invoke(resolveAuditChain, { agentId });
  }
}
