// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { Api } from '../api/generated/api';
import { getDetectionSettings, storeDetectionSettings } from '../api/generated/functions';
import type { DetectionSettingsDto } from '../api/generated/models';
import type { Detection } from '../overview/detection';

/** The portal-wide detection settings: what fbmcp-c stores, its defaults, and the ETag a save needs. */
export interface DetectionDoc {
  /** Only the values that differ from the defaults. */
  values: Partial<Detection>;
  defaults: Detection;
  eTag: string;
}

/** The portal-wide detection settings in fbmcp-c (`/settings/detection`). */
@Injectable({ providedIn: 'root' })
export class DetectionRepository {
  private readonly api = inject(Api);

  async settings(): Promise<DetectionDoc> {
    return docOf(await this.api.invoke(getDetectionSettings));
  }

  /** Replaces the overrides (none: all defaults), only on top of the version that has `eTag`. */
  async store(values: Partial<Detection>, eTag: string): Promise<DetectionDoc> {
    return docOf(
      await this.api.invoke(storeDetectionSettings, { 'If-Match': eTag, body: { values } }),
    );
  }
}

function docOf(dto: DetectionSettingsDto): DetectionDoc {
  return {
    values: dto.values as Partial<Detection>,
    defaults: dto.defaults as unknown as Detection,
    eTag: dto.eTag,
  };
}
