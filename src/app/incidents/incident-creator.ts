// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { Injectable, signal } from '@angular/core';
import type { IncidentEvidenceInput, IncidentSeverity } from '../data/models/incidents';

/** Pre-filled context when opening the create-incident dialog from Monitoring or Incidents. */
export interface IncidentCreateDraft {
  workspaceSlug: string;
  title?: string;
  description?: string;
  severity?: IncidentSeverity;
  evidence?: IncidentEvidenceInput[];
}

/**
 * Root service that opens the unified create-incident dialog from any Monitoring view (verdict, fleet card,
 * rule section, row drawer, or the Incidents list). WorkspaceShell renders the dialog when `draft()` is set.
 */
@Injectable({ providedIn: 'root' })
export class IncidentCreator {
  readonly draft = signal<IncidentCreateDraft | null>(null);

  open(draft: IncidentCreateDraft): void {
    this.draft.set(draft);
  }

  close(): void {
    this.draft.set(null);
  }
}
