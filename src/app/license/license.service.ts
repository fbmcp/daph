// Copyright (c) 2026 Ioannis Brant-Ioannidis
// SPDX-License-Identifier: MIT

import { HttpErrorResponse } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { Api } from '../api/generated/api';
import { getDaphLicenseToken, listLicenses, putLicense } from '../api/generated/functions';
import { LicensesDto, ProductLicenseDto } from '../api/generated/models';
import { PRODUCTION_PUBLIC_KEYS } from './pubkeys.generated';
import { TEST_PUBLIC_KEYS } from './test-pubkeys.generated';
import { LicenseCheck, verifyLicense } from './verifier';

/** Replaced at build time: angular.json (development true, production false) or `--define` (the Docker build arg). */
declare const DAPH_TEST_LICENSE_KEYS: boolean;

/** daph's major version (package.json). A license covers versions up to its max_major. */
export const DAPH_MAJOR = 0;

export interface DaphLicense {
  check: LicenseCheck;
  /** `file`: daph.lic next to the portal. `server`: the one fbmcp-c holds. */
  source: 'file' | 'server' | 'none';
}

/** Why fbmcp-c refused a call with 402 (its problem document). */
export interface LicenseRefusal {
  product: string;
  state: string;
  detail: string;
}

/**
 * The portal's own license, checked in the browser, and fbmcp-c's view of every license.
 * fbmcp-c enforces daph's license too (402 on /api/v1); the check here lets the portal say why
 * before any call fails, and works when daph.lic is deployed with the portal.
 */
@Injectable({ providedIn: 'root' })
export class LicenseService {
  private readonly api = inject(Api);

  /** daph's license, once read. */
  readonly daph = signal<DaphLicense | null>(null);
  /** fbmcp-c's answer to GET /api/v1/licenses, once read. */
  readonly server = signal<LicensesDto | null>(null);
  /** The last 402 from fbmcp-c. */
  readonly refusal = signal<LicenseRefusal | null>(null);

  private loading: Promise<DaphLicense> | null = null;

  /**
   * Test keys sign fbmcp-l's vectors and the demo licenses. Only builds with DAPH_TEST_LICENSE_KEYS=true
   * (development, the demo Docker stack) accept them; production builds leave them out entirely.
   */
  private get keys(): Readonly<Record<string, string>> {
    return DAPH_TEST_LICENSE_KEYS
      ? { ...TEST_PUBLIC_KEYS, ...PRODUCTION_PUBLIC_KEYS }
      : PRODUCTION_PUBLIC_KEYS;
  }

  /** daph's license, read once per page load (or after reload()). */
  ensureDaph(): Promise<DaphLicense> {
    this.loading ??= this.readDaph().then((l) => {
      this.daph.set(l);
      return l;
    });
    return this.loading;
  }

  /** Reads every license again: after an upload, or when the user asks. */
  async reload(): Promise<void> {
    this.loading = null;
    this.refusal.set(null);
    await Promise.all([this.ensureDaph(), this.loadServer()]);
  }

  async loadServer(): Promise<LicensesDto | null> {
    try {
      const s = await this.api.invoke(listLicenses);
      this.server.set(s);
      return s;
    } catch {
      return null;
    }
  }

  /** Stores a license in fbmcp-c (admins only). Throws fbmcp-c's reason when it is refused. */
  async upload(product: 'fbmcp-c' | 'daph', token: string): Promise<ProductLicenseDto> {
    try {
      const dto = await this.api.invoke(putLicense, { product, body: { token: token.trim() } });
      await this.reload();
      return dto;
    } catch (e) {
      throw new Error(uploadError(e));
    }
  }

  noteRefusal(problem: unknown): void {
    const p = (problem ?? {}) as Record<string, unknown>;
    this.refusal.set({
      product: String(p['product'] ?? 'fbmcp-c'),
      state: String(p['state'] ?? 'Missing'),
      detail: String(p['detail'] ?? p['title'] ?? 'A license is not usable.'),
    });
  }

  private check(token: string | null): LicenseCheck {
    return verifyLicense(token, {
      product: 'daph',
      currentMajor: DAPH_MAJOR,
      keys: this.keys,
      nowUnix: Math.floor(Date.now() / 1000),
    });
  }

  /** daph.lic next to the portal, then fbmcp-c's copy: the usable one that runs longest, else the first found. */
  private async readDaph(): Promise<DaphLicense> {
    const found: DaphLicense[] = [];
    const file = await readFileToken();
    if (file) found.push({ check: this.check(file), source: 'file' });
    try {
      const { token } = await this.api.invoke(getDaphLicenseToken);
      if (token) found.push({ check: this.check(token), source: 'server' });
    } catch {
      // fbmcp-c unreachable: the file alone decides.
    }
    const usable = found.filter((l) => l.check.usable).sort((a, b) => end(b) - end(a));
    return usable[0] ?? found[0] ?? { check: this.check(null), source: 'none' };
  }
}

function end(l: DaphLicense): number {
  const p = l.check.payload;
  return !p || p.exp === 0 ? Number.MAX_SAFE_INTEGER : p.exp + p.grace_days * 86_400;
}

/** daph.lic from the portal's own origin. A missing file is normal; the dev server may answer index.html. */
async function readFileToken(): Promise<string | null> {
  try {
    const r = await fetch('daph.lic', { cache: 'no-cache' });
    if (!r.ok) return null;
    const text = (await r.text()).trim();
    return text.startsWith('FBM1.') ? text : null;
  } catch {
    return null;
  }
}

function uploadError(e: unknown): string {
  if (e instanceof HttpErrorResponse) {
    const body = e.error as { title?: string; errors?: Record<string, string[]> } | null;
    if (e.status === 403) return 'Only admins can upload licenses.';
    const reason = body?.errors?.['token']?.[0];
    if (reason) return reason;
    if (body?.title) return body.title;
    return `The license could not be stored (HTTP ${e.status}).`;
  }
  return 'The license could not be stored.';
}
