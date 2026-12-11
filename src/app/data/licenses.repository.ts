// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { Api } from '../api/generated/api';
import { getDaphLicenseToken, listLicenses, putLicense } from '../api/generated/functions';
import type { Licenses, ProductLicense } from './models/fleet';

/** The licenses fbmcp-c holds. */
@Injectable({ providedIn: 'root' })
export class LicensesRepository {
  private readonly api = inject(Api);

  licenses(): Promise<Licenses> {
    return this.api.invoke(listLicenses);
  }

  /** daph's license as fbmcp-c stores it. */
  async daphToken(): Promise<string | null> {
    return (await this.api.invoke(getDaphLicenseToken)).token ?? null;
  }

  store(product: 'fbmcp-c' | 'daph', token: string): Promise<ProductLicense> {
    return this.api.invoke(putLicense, { product, body: { token } });
  }
}
