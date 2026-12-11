// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { inject, Injectable } from '@angular/core';
import { Subject } from 'rxjs';
import { Bloc } from '../core/bloc/bloc';
import { LicenseService } from './license.service';

export type LicensedProduct = 'fbmcp-c' | 'daph';

export interface UploadFormState {
  product: LicensedProduct;
  token: string;
  busy: boolean;
  error: string | null;
  done: string | null;
  /** Counts the accepted saves, so one is sent once. */
  attempt: number;
}

export type UploadFormEvent =
  | { type: 'productPicked'; product: LicensedProduct }
  | { type: 'tokenTyped'; token: string }
  | { type: 'fileRead'; name: string; text: string }
  | { type: 'savePressed' }
  | { type: 'stored'; message: string }
  | { type: 'refused'; message: string };

@Injectable()
export class LicenseUploadBloc extends Bloc<UploadFormEvent, UploadFormState> {
  private readonly licenses = inject(LicenseService);

  /** The product of each license that was stored. */
  readonly uploaded = new Subject<string>();
  private sent = 0;

  constructor() {
    super({ product: 'fbmcp-c', token: '', busy: false, error: null, done: null, attempt: 0 });
  }

  protected reduce(state: UploadFormState, event: UploadFormEvent): UploadFormState {
    switch (event.type) {
      case 'productPicked':
        return { ...state, product: event.product };
      case 'tokenTyped':
        return { ...state, token: event.token };
      case 'fileRead': {
        // Guess the product from the name (fbmcp-l issues <module>.lic or <customer>-<kid>.lic).
        const product = /daph/i.test(event.name)
          ? 'daph'
          : /fbmcp-c/i.test(event.name)
            ? 'fbmcp-c'
            : state.product;
        return { ...state, token: event.text.trim(), product };
      }
      case 'savePressed':
        return state.busy
          ? state
          : { ...state, busy: true, error: null, done: null, attempt: state.attempt + 1 };
      case 'stored':
        return { ...state, busy: false, token: '', done: event.message };
      case 'refused':
        return { ...state, busy: false, error: event.message };
    }
  }

  protected override handle(event: UploadFormEvent, state: UploadFormState): void {
    if (event.type === 'savePressed' && state.attempt !== this.sent) void this.upload(state);
  }

  private async upload(state: UploadFormState): Promise<void> {
    this.sent = state.attempt;
    try {
      const dto = await this.licenses.upload(state.product, state.token);
      this.add({ type: 'stored', message: `Stored. ${dto.product}: ${dto.reason}` });
      this.uploaded.next(dto.product);
    } catch (e) {
      this.add({ type: 'refused', message: e instanceof Error ? e.message : String(e) });
    }
  }
}
