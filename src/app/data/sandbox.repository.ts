// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { Api } from '../api/generated/api';
import { getSandboxStatus, runSandbox } from '../api/generated/functions';
import type { SandboxRunForm } from '../api/generated/models';
import type { SandboxRunResponse, SandboxStatus } from './models/sandbox';

/** Test runs of a workflow config; nothing is stored. */
@Injectable({ providedIn: 'root' })
export class SandboxRepository {
  private readonly api = inject(Api);

  status(): Promise<SandboxStatus> {
    return this.api.invoke(getSandboxStatus);
  }

  run(input: SandboxRunForm): Promise<SandboxRunResponse> {
    return this.api.invoke(runSandbox, { body: input });
  }
}
