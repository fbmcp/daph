// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { LicenseService } from './license.service';
import { portalName } from '../core/brand';
import { PORTAL_CONFIG } from '../core/config';

/** Paste or pick a .lic file and store it in fbmcp-c. Shown to admins only; fbmcp-c checks the role too. */
@Component({
  selector: 'app-license-upload',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="upload" (submit)="$event.preventDefault(); save()">
      <div class="row">
        <label>
          <span class="muted">Product</span>
          <select class="input" [value]="product()" (change)="product.set(asProduct($event))">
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
        (input)="token.set(asText($event))"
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
      font-size: 13px;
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
      font-size: 12px;
      word-break: break-all;
    }
  `,
})
export class LicenseUpload {
  protected readonly portal = portalName(inject(PORTAL_CONFIG).brand);
  private readonly licenses = inject(LicenseService);

  readonly uploaded = output<string>();

  protected readonly product = signal<'fbmcp-c' | 'daph'>('fbmcp-c');
  protected readonly token = signal('');
  protected readonly busy = signal(false);
  protected readonly error = signal<string | null>(null);
  protected readonly done = signal<string | null>(null);

  protected asProduct(e: Event): 'fbmcp-c' | 'daph' {
    return (e.target as HTMLSelectElement).value === 'daph' ? 'daph' : 'fbmcp-c';
  }

  protected asText(e: Event): string {
    return (e.target as HTMLTextAreaElement).value;
  }

  protected async pick(e: Event): Promise<void> {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file) return;
    this.token.set((await file.text()).trim());
    // Guess the product from the file name (fbmcp-l issues <module>.lic or <customer>-<kid>.lic).
    if (/daph/i.test(file.name)) this.product.set('daph');
    else if (/fbmcp-c/i.test(file.name)) this.product.set('fbmcp-c');
    input.value = '';
  }

  protected async save(): Promise<void> {
    this.busy.set(true);
    this.error.set(null);
    this.done.set(null);
    try {
      const dto = await this.licenses.upload(this.product(), this.token());
      this.token.set('');
      this.done.set(`Stored. ${dto.product}: ${dto.reason}`);
      this.uploaded.emit(dto.product);
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : String(e));
    } finally {
      this.busy.set(false);
    }
  }
}
