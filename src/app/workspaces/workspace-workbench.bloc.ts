// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { computed, Injectable } from '@angular/core';
import { Bloc } from '../core/bloc/bloc';

export interface WorkbenchPageState {
  /** The workflow picked on this page; null: as the URL says. */
  workflow: string | null;
}

export type WorkbenchPageEvent = { type: 'workflowPicked'; workflow: string };

@Injectable()
export class WorkspaceWorkbenchBloc extends Bloc<WorkbenchPageEvent, WorkbenchPageState> {
  readonly pickedWorkflow = computed(() => this.state().workflow);

  constructor() {
    super({ workflow: null });
  }

  protected reduce(state: WorkbenchPageState, event: WorkbenchPageEvent): WorkbenchPageState {
    return event.workflow === state.workflow ? state : { workflow: event.workflow };
  }
}
