// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { outputFromObservable } from '@angular/core/rxjs-interop';
import { portalName } from '../core/brand';
import { PORTAL_CONFIG } from '../core/config';
import { LicenseUploadBloc } from './license-upload.bloc';

/** Paste or pick a .lic file and store it in fbmcp-c. Shown to admins only; fbmcp-c checks the role too. */
@Component({
  selector: 'app-license-upload',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [LicenseUploadBloc],
  template: `
    <form class="upload" (submit)="$event.preventDefault(); save()">
      <div class="row">
        <label>
          <span class="muted">Product</span>
          <select class="input" [value]="product()" (change)="pickProduct($event)">
            <option value="fbmcp-c">fbmcp-c (server)</option>
            <option value="daph">{{ portal }} (portal)</option>
          </select>
        </label>
        <label class="file btn small">
          Choose .lic file
          <input type="file" accept=".lic,text/plain" (change)="pick($event)" />
        </label>
      </div>
      <textarea
        class="input mono"
        rows="4"
        spellcheck="false"
        placeholder="FBM1.…"
        aria-label="License token"
        [value]="token()"
        (input)="typeToken($event)"
      ></textarea>
      @if (error(); as e) {
        <div class="error-box">{{ e }}</div>
      }
      @if (done(); as d) {
        <div class="muted">{{ d }}</div>
      }
      <div>
        <button class="btn primary" type="submit" [disabled]="busy() || !token().trim()">
          {{ busy() ? 'Checking…' : 'Upload license' }}
        </button>
      </div>
    </form>
  `,
  styles: `
    .upload {
      display: flex;
      flex-direction: column;
      gap: 10px;
    }
    .row {
      display: flex;
      gap: 12px;
      align-items: end;
      flex-wrap: wrap;
    }
    label {
      display: flex;
      flex-direction: column;
      gap: 4px;
      font-size: var(--fs-sm);
    }
    .file {
      position: relative;
      flex-direction: row;
      cursor: pointer;
    }
    .file input {
      position: absolute;
      inset: 0;
      opacity: 0;
      cursor: pointer;
    }
    textarea {
      width: 100%;
      font-size: var(--fs-xs);
      word-break: break-all;
    }
  `,
})
export class LicenseUpload {
  protected readonly portal = portalName(inject(PORTAL_CONFIG).brand);
  private readonly bloc = inject(LicenseUploadBloc);

  readonly uploaded = outputFromObservable(this.bloc.uploaded);

  protected readonly product = computed(() => this.bloc.state().product);
  protected readonly token = computed(() => this.bloc.state().token);
  protected readonly busy = computed(() => this.bloc.state().busy);
  protected readonly error = computed(() => this.bloc.state().error);
  protected readonly done = computed(() => this.bloc.state().done);

  protected pickProduct(e: Event): void {
    const value = (e.target as HTMLSelectElement).value;
    this.bloc.add({ type: 'productPicked', product: value === 'daph' ? 'daph' : 'fbmcp-c' });
  }

  protected typeToken(e: Event): void {
    this.bloc.add({ type: 'tokenTyped', token: (e.target as HTMLTextAreaElement).value });
  }

  protected async pick(e: Event): Promise<void> {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    this.bloc.add({ type: 'fileRead', name: file.name, text: await file.text() });
    input.value = '';
  }

  protected save(): void {
    this.bloc.add({ type: 'savePressed' });
  }
}
