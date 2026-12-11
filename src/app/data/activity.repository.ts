// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { Api } from '../api/generated/api';
import { listActivity } from '../api/generated/functions';
import type { PortalActionPage } from './models/fleet';

/** Who did what, as fbmcp-c records it. */
@Injectable({ providedIn: 'root' })
export class ActivityRepository {
  private readonly api = inject(Api);

  page(page: number, pageSize: number, targetType?: string): Promise<PortalActionPage> {
    return this.api.invoke(listActivity, {
      TargetType: targetType,
      Page: page,
      PageSize: pageSize,
    });
  }
}
